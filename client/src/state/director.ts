import type { ChatMessage, GameEvent, RoomView } from '@poker/shared';
import { audio } from '../audio/engine';
import { chips } from '../scene/chipField';
import { fx } from '../scene/fx';
import { useGame } from './store';

/** Card reveal happens before winners are announced. */
export const REVEAL_STEP = 0.45;
const REVEAL_BASE = 1.3;

/**
 * Turns server events into sound, chip flights and overlays. The view is always the truth;
 * everything here is presentation and can be skipped without breaking the game state.
 */
class Director {
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private bannerId = 0;

  private later(seconds: number, fn: () => void) {
    const t = setTimeout(() => { this.timers.delete(t); fn(); }, seconds * 1000);
    this.timers.add(t);
  }
  reset() {
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    chips.clear();
    fx.clear();
  }

  play(prev: RoomView | null, view: RoomView, events: GameEvent[]) {
    const rel = (seat: number) => (seat - view.mySeat + 6) % 6;
    const has = (t: GameEvent['t']) => events.some((e) => e.t === t);
    const newHand = has('handStart');
    if (newHand) {
      this.timers.forEach(clearTimeout);
      this.timers.clear();
      fx.clear();
      useGame.setState({ resultShown: false, banner: null });
    }
    // First view after joining or reconnecting: no replay, just show the table as it is.
    if (!prev || prev.code !== view.code) {
      chips.sync(view);
      useGame.setState({ resultShown: !!view.winners });
      return;
    }
    if (!view.winners && prev.winners) { useGame.setState({ resultShown: false, banner: null }); chips.potTo([], 0); }

    let winDelay = 0;
    for (const e of events) {
      switch (e.t) {
        case 'deal': {
          const count = e.seats.length * 2;
          for (let i = 0; i < count; i++) this.later(0.35 + i * 0.13, () => audio.card());
          break;
        }
        case 'blind': chips.bet(rel(e.seat), e.amount); audio.chip(2); break;
        case 'action': {
          const seat = view.seats[e.seat];
          if (e.action === 'fold') audio.fold();
          else if (e.action === 'check') audio.check();
          else { chips.bet(rel(e.seat), e.amount); audio.chip(e.allIn ? 10 : e.action === 'raise' ? 5 : 3); }
          if (e.allIn && e.action !== 'fold' && e.action !== 'check') {
            fx.allIn(rel(e.seat));
            audio.allIn();
            this.banner('allin', 'All-in', `${seat?.nickname ?? ''} · ${e.amount.toLocaleString()}`, 2.2);
          }
          break;
        }
        case 'refund': chips.refund(rel(e.seat), e.amount); break;
        case 'collect': chips.collect(); this.later(0.1, () => audio.pot()); break;
        case 'board': e.cards.forEach((_, i) => { this.later(0.1 + i * 0.22, () => audio.card()); this.later(0.42 + i * 0.22, () => audio.flip()); }); break;
        case 'reveal':
          e.seats.forEach((_, i) => this.later(0.35 + i * REVEAL_STEP, () => audio.flip()));
          winDelay = REVEAL_BASE + e.seats.length * REVEAL_STEP;
          break;
        case 'win': {
          this.later(winDelay || 0.5, () => {
            useGame.setState({ resultShown: true });
            chips.potTo(e.winners.map((w) => [rel(w.seat), w.amount]), 0);
            audio.pot();
            const mine = e.winners.some((w) => w.seat === view.mySeat);
            const names = e.winners.map((w) => view.seats[w.seat]?.nickname).join(' & ');
            // The largest share may be a side pot, so name the strongest hand first.
            const top = e.winners.find((w) => w.handName);
            if (view.phase === 'showdown') { fx.win(e.winners.map((w) => rel(w.seat))); audio.win(mine); }
            else if (mine) audio.win(false);
            const total = e.winners.reduce((s, w) => s + w.amount, 0).toLocaleString();
            this.banner('win', mine && e.winners.length === 1 ? 'You win' : `${names} ${e.winners.length > 1 ? 'win' : 'wins'}`,
              top && e.winners.length === 1 ? `${total} · ${top.handName}` : `${total} chips`, view.phase === 'showdown' ? 4.5 : 2.6);
          });
          break;
        }
        case 'rebuy':
          audio.chip(8);
          if (e.seats.includes(view.mySeat)) useGame.getState().toast('New stack: 1,000 chips. You are back in.');
          break;
        case 'join': if (e.seat !== view.mySeat) { useGame.getState().toast(`${e.nickname} joined`); audio.notify(); } break;
        case 'leave': useGame.getState().toast(`${e.nickname} left`); break;
        case 'disconnect': useGame.getState().toast(`${e.nickname} lost connection`); break;
        case 'reconnect': if (e.seat !== view.mySeat) useGame.getState().toast(`${e.nickname} is back`); break;
        case 'host': useGame.getState().toast(e.seat === view.mySeat ? 'You are the host now' : `${e.nickname} is the host now`); break;
      }
    }
    if (!has('win') && !view.winners) chips.settle(view);
    if (view.turn && view.turn.seat === view.mySeat && view.turn.turnId !== prev.turn?.turnId) audio.turn();
  }

  private banner(kind: 'allin' | 'win', title: string, subtitle: string, seconds: number) {
    const id = ++this.bannerId;
    useGame.setState({ banner: { id, kind, title, subtitle } });
    this.later(seconds, () => { if (useGame.getState().banner?.id === id) useGame.setState({ banner: null }); });
  }
  message(m: ChatMessage) { if (m.playerId !== this.me()) audio.notify(); }
  reaction() { audio.pop(); }
  private me() { const v = useGame.getState().view; return v?.seats[v.mySeat]?.playerId; }
}
export const director = new Director();
