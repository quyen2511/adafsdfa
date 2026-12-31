import {
  type ActionType, type Avatar, type Card, type ChatMessage, type GameEvent, type Phase, type PlayerStatus,
  type RoomUpdate, type RoomView, type SeatView,
  MAX_SEATS, STARTING_STACK, TURN_MS,
} from '@poker/shared';
import type { HandRecord } from './db/store';
import { shuffledDeck } from './engine/deck';
import { Hand, RuleError, nextDealer } from './engine/hand';

export const TIMING = {
  turn: TURN_MS,
  dealBase: 900, dealPerCard: 130,
  /** Pause after the last bet of a street, so everyone sees it before chips move. */
  streetEnd: 800,
  boardCard: 1100, allInBoard: 2000,
  leaverFold: 500,
  resultFold: 4000, resultShowdown: 8000,
  /** Extra time after a showdown that leaves someone with no chips, for the penalty scene. */
  bust: 6500,
  seatHold: 5 * 60_000,
};
export type Timing = typeof TIMING;

interface Seat {
  playerId: string;
  nickname: string;
  avatar: Avatar;
  chips: number;
  connected: boolean;
  /** Pressed Leave while holding cards. The seat is freed when the hand ends. */
  leaving: boolean;
  lastAction: string | null;
  release: NodeJS.Timeout | null;
}

export interface RoomHooks {
  update(playerId: string, update: RoomUpdate): void;
  handOver(record: HandRecord): void;
  empty(): void;
}

const LABEL: Record<ActionType, string> = { fold: 'Fold', check: 'Check', call: 'Call', raise: 'Raise', allin: 'All-in' };

/** A private table: seats, host, clock and the loop that plays one hand after another. */
export class Room {
  readonly seats: (Seat | null)[] = Array(MAX_SEATS).fill(null);
  readonly chat: ChatMessage[] = [];
  private hostId: string | null = null;
  private started = false;
  private hand: Hand | null = null;
  private handNo = 0;
  private prev: { dealer: number | null; bb: number | null; count: number } = { dealer: null, bb: null, count: 0 };
  private turn: { id: number; seat: number; deadline: number } | null = null;
  private turnId = 0;
  private timer: NodeJS.Timeout | null = null;
  private pending: GameEvent[] = [];
  /** Stacks of players who left, so leaving and coming back does not reset a stack. */
  private readonly oldStacks = new Map<string, number>();
  private closed = false;

  constructor(
    readonly code: string,
    private readonly hooks: RoomHooks,
    private readonly timing: Timing = TIMING,
    private readonly makeDeck: () => Card[] = shuffledDeck,
  ) {}

  // ---- membership -----------------------------------------------------------

  seatOf(playerId: string): number {
    return this.seats.findIndex((s) => s?.playerId === playerId);
  }

  join(player: { id: string; nickname: string; avatar: Avatar }): void {
    const existing = this.seatOf(player.id);
    if (existing >= 0) return this.connect(player.id);
    const seat = this.pickSeat();
    if (seat === null) throw new RuleError('This room is full');
    this.seats[seat] = {
      playerId: player.id, nickname: player.nickname, avatar: player.avatar,
      chips: this.oldStacks.get(player.id) || STARTING_STACK,
      connected: true, leaving: false, lastAction: null, release: null,
    };
    this.pending.push({ t: 'join', seat, nickname: player.nickname });
    this.ensureHost();
    this.afterMembershipChange();
  }

  /** Spread people around the table instead of packing them side by side. */
  private pickSeat(): number | null {
    return [0, 3, 1, 4, 2, 5].find((i) => !this.seats[i]) ?? null;
  }

  connect(playerId: string): void {
    const i = this.seatOf(playerId);
    const s = this.seats[i];
    if (!s) return;
    if (s.release) clearTimeout(s.release);
    s.release = null;
    const wasAway = !s.connected;
    s.connected = true;
    s.leaving = false;
    if (wasAway) this.pending.push({ t: 'reconnect', seat: i, nickname: s.nickname });
    this.ensureHost();
    this.afterMembershipChange();
  }

  disconnect(playerId: string): void {
    const i = this.seatOf(playerId);
    const s = this.seats[i];
    if (!s || !s.connected) return;
    s.connected = false;
    this.pending.push({ t: 'disconnect', seat: i, nickname: s.nickname });
    s.release = setTimeout(() => this.leave(playerId), this.timing.seatHold);
    this.ensureHost();
    this.afterMembershipChange();
  }

  leave(playerId: string): void {
    const i = this.seatOf(playerId);
    const s = this.seats[i];
    if (!s || s.leaving) return;
    if (s.release) clearTimeout(s.release);
    s.release = null;
    s.connected = false;
    this.pending.push({ t: 'leave', seat: i, nickname: s.nickname });
    if (this.hand && this.hand.players.some((p) => p.seat === i)) {
      s.leaving = true;
      if (this.turn?.seat === i) { this.perform(i, 'fold', undefined, true); return this.ensureHostAndSend(); }
    } else {
      this.freeSeat(i);
    }
    this.ensureHost();
    this.afterMembershipChange();
  }

  updateProfile(playerId: string, nickname: string, avatar: Avatar): void {
    const s = this.seats[this.seatOf(playerId)];
    if (!s) return;
    s.nickname = nickname;
    s.avatar = avatar;
    this.broadcast();
  }

  private freeSeat(i: number): void {
    const s = this.seats[i];
    if (!s) return;
    this.oldStacks.set(s.playerId, s.chips);
    this.seats[i] = null;
  }

  private ensureHost(): void {
    const present = (s: Seat | null) => !!s && s.connected && !s.leaving;
    const current = this.seats.findIndex((s) => s?.playerId === this.hostId);
    if (present(this.seats[current] ?? null)) return;
    for (let d = 1; d <= MAX_SEATS; d++) {
      const i = (Math.max(current, 0) + d) % MAX_SEATS;
      const s = this.seats[i] ?? null;
      if (!present(s)) continue;
      const first = this.hostId === null;
      this.hostId = s!.playerId;
      if (!first) this.pending.push({ t: 'host', seat: i, nickname: s!.nickname });
      return;
    }
  }
  private ensureHostAndSend(): void { this.ensureHost(); this.broadcast(); }

  private afterMembershipChange(): void {
    if (!this.hand && this.seats.every((s) => !s)) return this.close();
    if (!this.hand && this.started && this.ready().length >= 2) return this.startHand();
    this.broadcast();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    for (const s of this.seats) if (s?.release) clearTimeout(s.release);
    this.hooks.empty();
  }

  // ---- game loop --------------------------------------------------------------

  private ready(): number[] {
    return this.seats.flatMap((s, i) => (s && s.connected && !s.leaving && s.chips > 0 ? [i] : []));
  }

  start(playerId: string): void {
    if (playerId !== this.hostId) throw new RuleError('Only the host can start the game');
    if (this.started) throw new RuleError('The game has already started');
    if (this.ready().length < 2) throw new RuleError('At least two connected players are needed');
    this.started = true;
    this.startHand();
  }

  private after(ms: number, fn: () => void): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      try { fn(); } catch (e) { console.error(`[room ${this.code}]`, e); }
    }, ms);
  }

  private startHand(): void {
    const seats = this.ready();
    const dealer = nextDealer(seats, this.prev.dealer, this.prev.bb, this.prev.count);
    this.hand = new Hand(seats.map((seat) => ({ seat, chips: this.seats[seat]!.chips })), dealer, this.makeDeck());
    this.prev = { dealer, bb: this.hand.bbSeat, count: seats.length };
    this.handNo++;
    this.turn = null;
    for (const s of this.seats) if (s) s.lastAction = null;
    this.broadcast();
    this.after(this.timing.dealBase + seats.length * 2 * this.timing.dealPerCard, () => this.next());
  }

  /** Gives the turn to the next player, or closes the street when nobody has to act. */
  private next(): void {
    const hand = this.hand!;
    this.turn = null;
    if (hand.toAct === null) {
      this.broadcast();
      return this.after(this.timing.streetEnd, () => this.advance());
    }
    const seat = hand.toAct;
    if (this.seats[seat]!.leaving) {
      this.broadcast();
      return this.after(this.timing.leaverFold, () => this.perform(seat, 'fold', undefined, true));
    }
    this.turn = { id: ++this.turnId, seat, deadline: Date.now() + this.timing.turn };
    this.broadcast();
    this.after(this.timing.turn, () => this.perform(seat, hand.legal(seat).canCheck ? 'check' : 'fold', undefined, true));
  }

  act(playerId: string, turnId: number, type: ActionType, amount?: number): void {
    const seat = this.seatOf(playerId);
    if (!this.turn || this.turn.seat !== seat) throw new RuleError('It is not your turn');
    if (this.turn.id !== turnId) throw new RuleError('That turn is already over');
    this.perform(seat, type, amount, false);
  }

  private perform(seat: number, type: ActionType, amount: number | undefined, auto: boolean): void {
    const hand = this.hand!;
    hand.act(seat, type, amount, auto); // throws before changing anything if illegal
    const p = hand.player(seat);
    this.seats[seat]!.lastAction = p.allIn ? 'All-in' : LABEL[type];
    this.next();
  }

  private advance(): void {
    const hand = this.hand!;
    hand.advance();
    for (const s of this.seats) if (s && s.lastAction !== 'Fold' && s.lastAction !== 'All-in') s.lastAction = null;
    this.broadcast();
    if (hand.finished) {
      this.record(hand);
      const bust = hand.players.some((p) => p.chips === 0) ? this.timing.bust : 0;
      return this.after((hand.showdown ? this.timing.resultShowdown : this.timing.resultFold) + bust, () => this.endHand());
    }
    this.after(hand.toAct === null ? this.timing.allInBoard : this.timing.boardCard, () =>
      hand.toAct === null ? this.advance() : this.next());
  }

  private record(hand: Hand): void {
    this.hooks.handOver({
      roomCode: this.code, handNo: this.handNo, board: hand.board.join(' '),
      potTotal: hand.players.reduce((s, p) => s + p.total, 0), showdown: hand.showdown,
      players: hand.players.map((p) => ({
        playerId: this.seats[p.seat]!.playerId, seat: p.seat, net: p.chips - p.startChips, folded: p.folded,
        won: hand.winners.find((w) => w.seat === p.seat)?.amount ?? 0, allIn: p.allIn, rebuy: p.chips === 0,
        handName: hand.values.get(p.seat)?.name ?? null,
      })),
    });
  }

  private endHand(): void {
    const rebuys: number[] = [];
    for (const p of this.hand!.players) {
      const s = this.seats[p.seat]!;
      s.chips = p.chips;
      if (s.chips === 0) { s.chips = STARTING_STACK; if (!s.leaving) rebuys.push(p.seat); }
      s.lastAction = null;
    }
    this.hand = null;
    this.turn = null;
    this.seats.forEach((s, i) => { if (s?.leaving) this.freeSeat(i); });
    if (rebuys.length) this.pending.push({ t: 'rebuy', seats: rebuys });
    this.afterMembershipChange();
  }

  // ---- views ------------------------------------------------------------------

  private status(s: Seat, seat: number): PlayerStatus {
    if (!s.connected) return 'disconnected';
    const p = this.hand?.players.find((x) => x.seat === seat);
    if (!p) return 'waiting';
    if (this.hand!.finished && p.chips === 0) return 'spectating';
    if (p.folded) return 'folded';
    return p.allIn ? 'allin' : 'playing';
  }

  viewFor(playerId: string): RoomView {
    const hand = this.hand;
    const mySeat = this.seatOf(playerId);
    const phase: Phase = !hand ? 'waiting' : !hand.finished ? hand.street : hand.showdown ? 'showdown' : 'result';
    return {
      code: this.code, phase, started: this.started, handNo: this.handNo, mySeat,
      seats: this.seats.map((s, i): SeatView | null => {
        if (!s) return null;
        const p = hand?.players.find((x) => x.seat === i);
        const revealed = !!hand?.showdown && !!p && !p.folded;
        return {
          seat: i, playerId: s.playerId, nickname: s.nickname, avatar: s.avatar,
          chips: p?.chips ?? s.chips, bet: p?.bet ?? 0,
          status: this.status(s, i), connected: s.connected, isHost: s.playerId === this.hostId,
          inHand: !!p && !p.folded, dealt: !!p,
          // The only place where hole cards enter a message.
          cards: p && (i === mySeat || revealed) ? p.hole : null,
          handName: revealed ? hand!.values.get(i)?.description ?? null : null,
          lastAction: s.lastAction,
        };
      }),
      board: hand?.board ?? [],
      pots: hand?.finished ? [] : hand?.pots.map((p) => p.amount) ?? [],
      potTotal: hand?.potTotal ?? 0,
      dealerSeat: hand?.dealerSeat ?? null, sbSeat: hand?.sbSeat ?? null, bbSeat: hand?.bbSeat ?? null,
      turn: this.turn && hand ? {
        turnId: this.turn.id, seat: this.turn.seat, remainingMs: Math.max(0, this.turn.deadline - Date.now()),
        legal: this.turn.seat === mySeat ? hand.legal(mySeat) : null,
      } : null,
      winners: hand?.finished ? hand.winners : null,
      canStart: !this.started && playerId === this.hostId && this.ready().length >= 2,
    };
  }

  private broadcast(): void {
    const events = [...this.pending.splice(0), ...(this.hand?.takeEvents() ?? [])];
    for (const s of this.seats) {
      if (s?.connected) this.hooks.update(s.playerId, { view: this.viewFor(s.playerId), events });
    }
  }
}
