import { describe, expect, it } from 'vitest';
import { FULL_DECK, evaluate, rankOf } from '@poker/shared';
import { shuffledDeck } from '../src/engine/deck';

const ev = (s: string) => evaluate(s.split(' '));

/** Independent reference: scores exactly five cards by rank counts, written differently on purpose. */
function reference5(cards: string[]): number[] {
  const r = cards.map(rankOf).sort((a, b) => b - a);
  const flush = new Set(cards.map((c) => c[1])).size === 1;
  const uniq = new Set(r).size === 5;
  const wheel = r.join() === '14,5,4,3,2';
  const straight = uniq && (r[0]! - r[4]! === 4 || wheel);
  const top = wheel ? 5 : r[0]!;
  const count = (x: number) => r.filter((y) => y === x).length;
  const ordered = [...r].sort((a, b) => count(b) - count(a) || b - a);
  const shape = [...new Set(ordered)].map(count).join('');
  if (straight && flush) return [top === 14 ? 9 : 8, top];
  if (shape === '41') return [7, ...ordered];
  if (shape === '32') return [6, ...ordered];
  if (flush) return [5, ...r];
  if (straight) return [4, top];
  return [{ '311': 3, '221': 2, '2111': 1, '11111': 0 }[shape]!, ...ordered];
}
const cmp = (a: number[], b: number[]) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! - (b[i] ?? 0); return 0; };
function best7(cards: string[]): number[] {
  let best: number[] = [-1];
  for (let i = 0; i < 7; i++) for (let j = i + 1; j < 7; j++) {
    const s = reference5(cards.filter((_, k) => k !== i && k !== j));
    if (cmp(s, best) > 0) best = s;
  }
  return best;
}

describe('hand ranking', () => {
  it.each([
    ['As Ks Qs Js Ts 2d 3c', 'Royal Flush', 'Royal Flush'],
    ['5h 4h 3h 2h Ah Kd Kc', 'Straight Flush', 'Straight Flush, Five high'],
    ['9s 9d 9h 9c 2d 2c 2h', 'Four of a Kind', 'Four of a Kind, Nines'],
    ['Ks Kd Kh Tc Td Th 2c', 'Full House', 'Full House, Kings over Tens'],
    ['As Js 9s 4s 2s Kd Qd', 'Flush', 'Flush, Ace high'],
    ['Ad 2c 3s 4h 5d Kc Ks', 'Straight', 'Straight, Five high'],
    ['6d 6c 6s Ah Td 3c 2s', 'Three of a Kind', 'Three of a Kind, Sixes'],
    ['Ad Ac Kd Kc Qs Qh 2d', 'Two Pair', 'Two Pair, Aces and Kings'],
    ['Jd Jc 9s 7h 5d 3c 2s', 'One Pair', 'Pair of Jacks'],
    ['Ad Qc 9s 7h 5d 3c 2s', 'High Card', 'Ace high'],
  ])('%s is %s', (cards, name, description) => {
    expect(ev(cards)).toMatchObject({ name, description });
    expect(new Set(ev(cards).cards).size).toBe(5);
  });

  it('does not wrap straights around the ace', () => expect(ev('Qd Kc As 2h 3d 9c 9s').name).toBe('One Pair'));
  it('uses kickers, then ties', () => {
    expect(ev('As Ad Kc 9h 5d 3c 2s').score).toBeGreaterThan(ev('Ah Ac Qc 9h 5d 3c 2s').score);
    expect(ev('2c 3d Ts Js Qs Ks As').score).toBe(ev('4c 5d Ts Js Qs Ks As').score);
    expect(ev('Ah Kd 2c 2d 7s 7h 9c').score).toBe(ev('Ac 3d 2c 2d 7s 7h 9c').score);
  });

  it('agrees with an independent evaluator on 20,000 random matchups', () => {
    for (let i = 0; i < 20_000; i++) {
      const d = shuffledDeck();
      const a = d.slice(0, 7), b = [...d.slice(7, 9), ...d.slice(2, 7)];
      const ra = best7(a);
      expect(evaluate(a).category).toBe(ra[0]);
      expect(Math.sign(evaluate(a).score - evaluate(b).score)).toBe(Math.sign(cmp(ra, best7(b))));
    }
  });
});

describe('deck', () => {
  it('always holds 52 different cards', () => {
    expect(new Set(FULL_DECK).size).toBe(52);
    for (let i = 0; i < 100; i++) expect(new Set(shuffledDeck()).size).toBe(52);
  });
  it('puts every card first about equally often', () => {
    const n = 52_000, seen = new Map<string, number>();
    for (let i = 0; i < n; i++) { const c = shuffledDeck()[0]!; seen.set(c, (seen.get(c) ?? 0) + 1); }
    const chi2 = [...FULL_DECK].reduce((s, c) => s + ((seen.get(c) ?? 0) - 1000) ** 2 / 1000, 0);
    expect(chi2).toBeLessThan(110); // 51 degrees of freedom, p < 0.00001
  });
});
