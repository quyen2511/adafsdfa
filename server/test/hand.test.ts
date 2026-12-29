import { randomInt } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { FULL_DECK, evaluate } from '@poker/shared';
import { shuffledDeck } from '../src/engine/deck';
import { Hand, nextDealer } from '../src/engine/hand';
import { buildPots, splitPot } from '../src/engine/pots';

/** Deck that deals the given hole cards (by seat) and board. */
function rig(dealer: number, holes: Record<number, string>, board: string): string[] {
  const seats = Object.keys(holes).map(Number).sort((a, b) => a - b);
  const order = [...seats.filter((s) => s > dealer), ...seats.filter((s) => s <= dealer)];
  const b = board.split(' ');
  const used = new Set([...Object.values(holes).flatMap((h) => h.split(' ')), ...b]);
  const rest = FULL_DECK.filter((c) => !used.has(c));
  return [
    ...order.map((s) => holes[s]!.split(' ')[0]!), ...order.map((s) => holes[s]!.split(' ')[1]!),
    rest.pop()!, ...b.slice(0, 3), rest.pop()!, b[3]!, rest.pop()!, b[4]!, ...rest,
  ];
}
const make = (chips: number[], dealer = 0, deck = shuffledDeck()) => new Hand(chips.map((c, seat) => ({ seat, chips: c })), dealer, deck);
const finish = (h: Hand) => {
  while (!h.finished) {
    if (h.toAct === null) h.advance();
    else h.act(h.toAct, h.legal(h.toAct).canCheck ? 'check' : 'call');
  }
};
const chips = (h: Hand) => h.players.map((p) => p.chips);

describe('blinds and order', () => {
  it('three-handed: small blind left of dealer, dealer opens, small blind first after the flop', () => {
    const h = make([1000, 1000, 1000]);
    expect([h.sbSeat, h.bbSeat, h.toAct]).toEqual([1, 2, 0]);
    h.act(0, 'call'); h.act(1, 'call');
    expect(h.toAct).toBe(2); // big blind keeps the option
    expect(h.legal(2)).toMatchObject({ canCheck: true, minRaiseTo: 20 });
    h.act(2, 'check');
    expect(h.toAct).toBeNull();
    h.advance();
    expect(h.board).toHaveLength(3);
    expect(h.toAct).toBe(1);
  });
  it('heads-up: dealer posts small blind, acts first before and last after the flop', () => {
    const h = make([1000, 1000]);
    expect([h.sbSeat, h.bbSeat, h.toAct]).toEqual([0, 1, 0]);
    h.act(0, 'call'); h.act(1, 'check'); h.advance();
    expect(h.toAct).toBe(1);
  });
  it('handles empty seats', () => {
    const h = new Hand([{ seat: 1, chips: 100 }, { seat: 4, chips: 100 }, { seat: 5, chips: 100 }], 4, shuffledDeck());
    expect([h.sbSeat, h.bbSeat, h.toAct]).toEqual([5, 1, 4]);
  });
  it('six-handed: first to act is left of the big blind', () => expect(make(Array(6).fill(1000), 3).toAct).toBe(0));
  it('rotates the button and never repeats the big blind when going heads-up', () => {
    expect(nextDealer([0, 2, 5], 2, null, 3)).toBe(5);
    expect(nextDealer([0, 2, 5], 5, null, 3)).toBe(0);
    // Dealer 0, SB 1, BB 2. Seat 1 leaves: seat 2 becomes dealer/SB, seat 0 BB.
    expect(nextDealer([0, 2], 0, 2, 3)).toBe(2);
    // Seat 0 (dealer) leaves: button would go to 1 and seat 2 would post again, so 2 gets the button.
    expect(nextDealer([1, 2], 0, 2, 3)).toBe(2);
    expect(nextDealer([1, 2], 2, 1, 2)).toBe(1);
  });
});

describe('raising rules', () => {
  it('needs at least the last full raise', () => {
    const h = make([1000, 1000, 1000]);
    expect(() => h.act(0, 'raise', 19)).toThrow(/minimum is 20/);
    h.act(0, 'raise', 50); // raise by 40
    expect(h.legal(1).minRaiseTo).toBe(90);
    h.act(1, 'raise', 90);
    expect(h.legal(2).minRaiseTo).toBe(130);
  });
  it('a short all-in does not reopen the betting', () => {
    const h = make([1000, 1000, 130]);
    h.act(0, 'raise', 100); h.act(1, 'call'); h.act(2, 'allin'); // 130, only 30 more
    expect(h.legal(0)).toMatchObject({ callAmount: 30, minRaiseTo: null, canAllIn: false });
    expect(() => h.act(0, 'raise', 300)).toThrow();
    expect(() => h.act(0, 'allin')).toThrow();
    h.act(0, 'call');
    expect(h.legal(1).minRaiseTo).toBeNull();
  });
  it('a player who has not acted may raise over a short all-in, by a full raise', () => {
    const h = make([130, 1000, 1000, 1000]); // dealer 0, sb 1, bb 2, first 3
    h.act(3, 'raise', 100); h.act(0, 'allin');
    expect(h.legal(1).minRaiseTo).toBe(220); // 130 + 90
  });
  it('short all-ins that add up to a full raise do reopen it', () => {
    const h = make([150, 210, 1000, 1000]);
    h.act(3, 'raise', 100); // full raise is 90
    h.act(0, 'allin'); h.act(1, 'allin'); h.act(2, 'call');
    expect(h.legal(3)).toMatchObject({ callAmount: 110, minRaiseTo: 300 });
  });
  it('a full all-in raise reopens the betting', () => {
    const h = make([1000, 1000, 300]);
    h.act(0, 'raise', 100); h.act(1, 'call'); h.act(2, 'allin');
    expect(h.legal(0).minRaiseTo).toBe(500);
  });
  it('offers no raise when everyone else is all-in', () => {
    const h = make([1000, 50]);
    h.act(0, 'call'); h.act(1, 'allin');
    expect(h.legal(0)).toMatchObject({ callAmount: 40, minRaiseTo: null, canAllIn: false });
  });
  it('rejects illegal moves without changing anything', () => {
    const h = make([1000, 1000, 1000]);
    const before = JSON.stringify(h.players);
    expect(() => h.act(0, 'check')).toThrow();
    expect(() => h.act(1, 'call')).toThrow(/not your turn/);
    expect(() => h.act(0, 'raise', 1001)).toThrow();
    expect(() => h.act(0, 'raise')).toThrow();
    expect(() => h.act(0, 'raise', 25.5)).toThrow();
    expect(JSON.stringify(h.players)).toBe(before);
  });
});

describe('pots', () => {
  it('main and side pots go to the right players', () => {
    const deck = rig(0, { 0: 'As Ah', 1: 'Ks Kh', 2: 'Qs Qh', 3: '7c 2d' }, 'Jd 9c 4s 3h 8d');
    const h = make([100, 300, 1000, 1000], 0, deck);
    h.act(3, 'fold'); h.act(0, 'allin'); h.act(1, 'allin'); h.act(2, 'call');
    finish(h);
    // main 300 to aces, side 400 to kings, queens keep 700
    expect(chips(h)).toEqual([300, 400, 700, 1000]);
  });
  it('folded chips stay in the pots', () => {
    expect(buildPots([
      { seat: 0, amount: 50, folded: false }, { seat: 1, amount: 200, folded: true },
      { seat: 2, amount: 200, folded: false }, { seat: 3, amount: 20, folded: true },
    ])).toEqual([{ amount: 170, eligible: [0, 2] }, { amount: 300, eligible: [2] }]);
    expect(buildPots([{ seat: 0, amount: 50, folded: false }, { seat: 1, amount: 80, folded: true }]))
      .toEqual([{ amount: 130, eligible: [0] }]);
  });
  it('splits ties and gives the odd chip to the first winner left of the button', () => {
    expect([...splitPot(101, [2, 0])]).toEqual([[2, 51], [0, 50]]);
    const deck = rig(0, { 0: '2c 3d', 1: '2d 3c', 2: '4c 5d' }, 'As Ks Qs Js Ts');
    const h = make([1000, 1000, 1000], 0, deck);
    h.act(0, 'raise', 25); h.act(1, 'call'); h.act(2, 'fold');
    finish(h); // 60 in the pot
    expect(chips(h)).toEqual([1005, 1005, 990]);
  });
  it('returns the unmatched part of a bet', () => {
    const h = make([1000, 200], 0, rig(0, { 0: '2c 7d', 1: 'As Ah' }, 'Kd 9c 4s 3h 8d'));
    h.act(0, 'allin'); h.act(1, 'call');
    finish(h);
    expect(chips(h)).toEqual([800, 400]);
  });
  it('everyone folds: big blind wins without showing', () => {
    const h = make([1000, 1000, 1000]);
    h.act(0, 'fold'); h.act(1, 'fold');
    expect(h.toAct).toBeNull();
    h.advance();
    expect(h).toMatchObject({ finished: true, showdown: false });
    expect(h.winners[0]).toMatchObject({ seat: 2, handName: null, cards: [] });
    expect(chips(h)).toEqual([1000, 995, 1005]);
  });
  it('copes with stacks smaller than the blinds', () => {
    const h = make([1000, 3, 7], 0, rig(0, { 0: '2c 7d', 1: 'As Ah', 2: 'Ks Kh' }, 'Qd 9c 4s 3h 8d'));
    expect(h.legal(0).callAmount).toBe(7); // nobody left can win more than 7 from the dealer
    h.act(0, 'call');
    finish(h);
    expect(chips(h)).toEqual([993, 9, 8]); // main 9 to aces, side 8 to kings, 3 returned
    const hu = make([3, 1000]);
    expect(hu.toAct).toBeNull(); // big blind already covers it
  });
});

it('10,000 random hands keep every chip and pay the right player', () => {
  for (let n = 0; n < 10_000; n++) {
    const count = 2 + randomInt(5);
    const start = Array.from({ length: count }, () => 1 + randomInt(randomInt(2) ? 60 : 1500));
    const h = make(start, randomInt(count));
    let steps = 0;
    while (!h.finished) {
      expect(++steps).toBeLessThan(300);
      if (h.toAct === null) { h.advance(); continue; }
      const seat = h.toAct, l = h.legal(seat), roll = randomInt(100);
      if (l.minRaiseTo !== null && roll < 25) h.act(seat, 'raise', l.minRaiseTo + randomInt(l.maxRaiseTo! - l.minRaiseTo + 1));
      else if (l.canAllIn && roll < 32) h.act(seat, 'allin');
      else if (!l.canCheck && roll < 50) h.act(seat, 'fold');
      else h.act(seat, l.canCheck ? 'check' : 'call');
      expect(h.players.every((p) => p.chips >= 0)).toBe(true);
    }
    expect(chips(h).reduce((a, b) => a + b)).toBe(start.reduce((a, b) => a + b));
    // Independent payout: peel the pot one chip-layer at a time.
    if (!h.showdown) continue;
    const owed = h.players.map(() => 0);
    const left = h.players.map((p) => p.total);
    const score = h.players.map((p) => (p.folded ? -1 : evaluate([...p.hole, ...h.board]).score));
    let carry = 0;
    while (left.some((x) => x > 0)) {
      const inLayer = left.map((x, i) => (x > 0 ? i : -1)).filter((i) => i >= 0);
      const live = inLayer.filter((i) => score[i]! >= 0);
      carry += inLayer.length;
      inLayer.forEach((i) => left[i]!--);
      if (!live.length) continue;
      const best = Math.max(...live.map((i) => score[i]!));
      const w = live.filter((i) => score[i] === best);
      w.forEach((i) => { owed[i]! += carry / w.length; });
      carry = 0;
    }
    h.players.forEach((p, i) => {
      const got = h.winners.find((w) => w.seat === p.seat)?.amount ?? 0;
      if (carry === 0) expect(Math.abs(got - owed[i]!)).toBeLessThan(6); // odd chips, at most one per pot
    });
  }
}, 60_000);
