import {
  type ActionType, type Card, type GameEvent, type HandValue, type LegalActions, type WinnerView,
  BIG_BLIND, SMALL_BLIND, evaluate,
} from '@poker/shared';
import { type Pot, buildPots, splitPot } from './pots';

export class RuleError extends Error {}

export interface HandPlayer {
  seat: number;
  chips: number;
  /** Chips in front of the player on this street. */
  bet: number;
  /** Chips put in over the whole hand. */
  total: number;
  startChips: number;
  folded: boolean;
  allIn: boolean;
  hole: Card[];
  acted: boolean;
  /** Highest bet at the time this player last acted. Decides whether raising was reopened. */
  actedAt: number;
}

export type Street = 'preflop' | 'flop' | 'turn' | 'river';
const NEXT: Record<Street, Street | null> = { preflop: 'flop', flop: 'turn', turn: 'river', river: null };

/**
 * One hand of no-limit hold'em. Pure state: no clock, sockets or randomness.
 *
 * After `act` returns, look at `toAct`. When it is null the betting round is over and the caller
 * decides when to call `advance`, which closes the street and moves to the next one or finishes.
 */
export class Hand {
  readonly players: HandPlayer[];
  readonly sbSeat: number;
  readonly bbSeat: number;
  street: Street = 'preflop';
  board: Card[] = [];
  currentBet = BIG_BLIND;
  /** Size of the last full bet or raise. */
  minRaise = BIG_BLIND;
  toAct: number | null = null;
  finished = false;
  showdown = false;
  pots: Pot[] = [];
  winners: WinnerView[] = [];
  readonly values = new Map<number, HandValue>();
  private events: GameEvent[] = [];
  private readonly deck: Card[];

  constructor(seats: { seat: number; chips: number }[], readonly dealerSeat: number, deck: readonly Card[]) {
    if (seats.length < 2) throw new RuleError('A hand needs at least two players');
    this.deck = [...deck];
    this.players = [...seats].sort((a, b) => a.seat - b.seat).map(({ seat, chips }) => ({
      seat, chips, startChips: chips, bet: 0, total: 0, folded: false, allIn: false, hole: [], acted: false, actedAt: 0,
    }));
    const fromDealer = this.orderAfter(dealerSeat);
    // Heads-up the dealer posts the small blind.
    const sb = this.players.length === 2 ? this.player(dealerSeat) : fromDealer[0]!;
    const bb = this.orderAfter(sb.seat)[0]!;
    this.sbSeat = sb.seat;
    this.bbSeat = bb.seat;

    this.events.push({ t: 'handStart' });
    this.post(sb, SMALL_BLIND);
    this.post(bb, BIG_BLIND);
    for (let round = 0; round < 2; round++) for (const p of fromDealer) p.hole.push(this.deck.shift()!);
    this.events.push({ t: 'deal', seats: fromDealer.map((p) => p.seat) });
    this.toAct = this.nextToAct(bb.seat);
  }

  player(seat: number): HandPlayer {
    const p = this.players.find((x) => x.seat === seat);
    if (!p) throw new RuleError('That seat is not in this hand');
    return p;
  }

  get potTotal(): number {
    return this.finished ? 0 : this.players.reduce((s, p) => s + p.total, 0);
  }

  takeEvents(): GameEvent[] {
    return this.events.splice(0);
  }

  /** Players clockwise from the seat after `seat`; `seat` itself comes last. */
  private orderAfter(seat: number): HandPlayer[] {
    return [...this.players.filter((p) => p.seat > seat), ...this.players.filter((p) => p.seat <= seat)];
  }
  private get live() { return this.players.filter((p) => !p.folded); }
  private get active() { return this.players.filter((p) => !p.folded && !p.allIn); }

  private commit(p: HandPlayer, amount: number): number {
    const paid = Math.min(amount, p.chips);
    p.chips -= paid; p.bet += paid; p.total += paid;
    if (p.chips === 0) p.allIn = true;
    return paid;
  }
  private post(p: HandPlayer, blind: number) {
    this.events.push({ t: 'blind', seat: p.seat, amount: this.commit(p, blind) });
  }

  /** The bet this player has to match. Against all-in opponents only, that is what they really put in. */
  private target(p: HandPlayer): number {
    if (this.active.some((o) => o !== p)) return this.currentBet;
    return Math.max(...this.live.filter((o) => o !== p).map((o) => o.bet), 0);
  }

  private nextToAct(after: number): number | null {
    if (this.live.length < 2) return null;
    for (const p of this.orderAfter(after)) {
      if (p.folded || p.allIn) continue;
      const owes = p.bet < this.target(p);
      const contested = this.active.length > 1;
      if (owes || (contested && !p.acted)) return p.seat;
    }
    return null;
  }

  legal(seat: number): LegalActions {
    const p = this.player(seat);
    const toCall = Math.max(0, this.target(p) - p.bet);
    const max = p.bet + p.chips;
    const reopened = !p.acted || this.currentBet - p.actedAt >= this.minRaise;
    const canRaise = p.chips > toCall && reopened && this.active.some((o) => o !== p);
    return {
      canCheck: toCall === 0,
      callAmount: Math.min(toCall, p.chips),
      minRaiseTo: canRaise ? Math.min(this.currentBet + this.minRaise, max) : null,
      maxRaiseTo: canRaise ? max : null,
      canAllIn: canRaise || p.chips <= toCall,
    };
  }

  act(seat: number, type: ActionType, amount?: number, auto = false): void {
    if (this.finished || this.toAct !== seat) throw new RuleError('It is not your turn');
    const p = this.player(seat);
    const legal = this.legal(seat);

    if (type === 'fold') p.folded = true;
    else if (type === 'check') {
      if (!legal.canCheck) throw new RuleError('You cannot check, there is a bet to call');
    } else if (type === 'call') {
      if (legal.canCheck) throw new RuleError('There is nothing to call');
      this.commit(p, legal.callAmount);
    } else if (type === 'allin' && p.chips <= legal.callAmount) {
      this.commit(p, p.chips);
    } else {
      if (legal.minRaiseTo === null || legal.maxRaiseTo === null) throw new RuleError('You cannot raise now');
      const to = type === 'allin' ? legal.maxRaiseTo : amount;
      if (to === undefined || !Number.isInteger(to)) throw new RuleError('Raise needs a whole number of chips');
      if (to < legal.minRaiseTo) throw new RuleError(`The minimum is ${legal.minRaiseTo}`);
      if (to > legal.maxRaiseTo) throw new RuleError('You do not have that many chips');
      const raiseBy = to - this.currentBet;
      this.commit(p, to - p.bet);
      if (raiseBy >= this.minRaise) this.minRaise = raiseBy;
      this.currentBet = to;
    }
    p.acted = true;
    p.actedAt = this.currentBet;
    this.events.push({ t: 'action', seat, action: type, amount: p.bet, allIn: p.allIn, auto });
    this.toAct = this.nextToAct(seat);
  }

  /** Closes the finished betting round, then deals the next street or ends the hand. */
  advance(): void {
    if (this.finished || this.toAct !== null) throw new RuleError('The betting round is not over');
    this.collectBets();
    if (this.live.length === 1) return this.finish();
    const next = NEXT[this.street];
    if (!next) {
      this.showdown = true;
      this.events.push({ t: 'reveal', seats: this.live.map((p) => p.seat) });
      return this.finish();
    }
    this.street = next;
    this.deck.shift(); // burn
    const cards = this.deck.splice(0, next === 'flop' ? 3 : 1);
    this.board.push(...cards);
    this.events.push({ t: 'board', cards });
    this.currentBet = 0;
    this.minRaise = BIG_BLIND;
    for (const p of this.players) { p.acted = false; p.actedAt = 0; }
    this.toAct = this.nextToAct(this.dealerSeat);
  }

  private collectBets(): void {
    const [top, second] = [...this.players].sort((a, b) => b.bet - a.bet);
    const excess = top!.bet - second!.bet;
    if (excess > 0) {
      top!.chips += excess; top!.bet -= excess; top!.total -= excess;
      top!.allIn = top!.chips === 0;
      this.events.push({ t: 'refund', seat: top!.seat, amount: excess });
    }
    if (this.players.some((p) => p.bet > 0)) this.events.push({ t: 'collect' });
    for (const p of this.players) p.bet = 0;
    this.pots = buildPots(this.players.map((p) => ({ seat: p.seat, amount: p.total, folded: p.folded })));
  }

  private finish(): void {
    if (this.showdown) for (const p of this.live) this.values.set(p.seat, evaluate([...p.hole, ...this.board]));
    const won = new Map<number, number>();
    const order = this.orderAfter(this.dealerSeat).map((p) => p.seat);
    for (const pot of this.pots) {
      const best = Math.max(...pot.eligible.map((s) => this.values.get(s)?.score ?? 0));
      const winners = order.filter((s) => pot.eligible.includes(s) && (this.values.get(s)?.score ?? 0) === best);
      for (const [seat, share] of splitPot(pot.amount, winners)) won.set(seat, (won.get(seat) ?? 0) + share);
    }
    this.winners = order.filter((s) => won.has(s)).map((seat) => {
      this.player(seat).chips += won.get(seat)!;
      const v = this.values.get(seat);
      return { seat, amount: won.get(seat)!, handName: v?.description ?? null, cards: v?.cards ?? [] };
    });
    this.finished = true;
    this.events.push({ t: 'win', winners: this.winners });
  }
}

/** Picks the next dealer among the seats being dealt in. */
export function nextDealer(seats: number[], prevDealer: number | null, prevBb: number | null, prevCount: number): number {
  const sorted = [...seats].sort((a, b) => a - b);
  if (prevDealer === null) return sorted[0]!;
  const dealer = sorted.find((s) => s > prevDealer) ?? sorted[0]!;
  // Table just became heads-up: nobody should post the big blind twice in a row.
  if (sorted.length === 2 && prevCount > 2) {
    const bb = sorted.find((s) => s !== dealer)!;
    if (bb === prevBb) return bb;
  }
  return dealer;
}
