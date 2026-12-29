import { type Card, rankOf } from './cards';

export const HAND_NAMES = [
  'High Card', 'One Pair', 'Two Pair', 'Three of a Kind', 'Straight',
  'Flush', 'Full House', 'Four of a Kind', 'Straight Flush', 'Royal Flush',
] as const;
export type HandName = (typeof HAND_NAMES)[number];

export interface HandValue {
  /** Comparable: a higher score wins, an equal score ties. */
  score: number;
  category: number;
  name: HandName;
  /** e.g. "Full House, Kings over Tens" */
  description: string;
  /** The best five cards. */
  cards: Card[];
}

const ONE = ['', '', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King', 'Ace'];
const many = (r: number) => (r === 6 ? 'Sixes' : `${ONE[r]}s`);

function straightHigh(ranks: number[]): number {
  const set = new Set(ranks);
  if (set.has(14)) set.add(1);
  for (let high = 14; high >= 5; high--) {
    if ([0, 1, 2, 3, 4].every((d) => set.has(high - d))) return high;
  }
  return 0;
}

/** Best five-card hand out of 1 to 7 cards. */
export function evaluate(input: readonly Card[]): HandValue {
  const cards = [...input].sort((a, b) => rankOf(b) - rankOf(a));
  const byRank = new Map<number, Card[]>();
  const bySuit = new Map<string, Card[]>();
  for (const c of cards) {
    byRank.set(rankOf(c), [...(byRank.get(rankOf(c)) ?? []), c]);
    bySuit.set(c[1]!, [...(bySuit.get(c[1]!) ?? []), c]);
  }
  // Largest group first, then highest rank.
  const groups = [...byRank.entries()].sort((a, b) => b[1].length - a[1].length || b[0] - a[0]);

  const result = (category: number, tiebreak: number[], best: Card[], description: string): HandValue => {
    let score = category;
    for (let i = 0; i < 5; i++) score = score * 15 + (tiebreak[i] ?? 0);
    return { score, category, name: HAND_NAMES[category]!, description, cards: best };
  };
  const pickStraight = (pool: Card[], high: number) =>
    [0, 1, 2, 3, 4].map((d) => pool.find((c) => rankOf(c) === (high - d === 1 ? 14 : high - d))!);
  const kickers = (n: number, ...used: number[]) => cards.filter((c) => !used.includes(rankOf(c))).slice(0, n);

  const flush = [...bySuit.values()].find((s) => s.length >= 5);
  if (flush) {
    const high = straightHigh(flush.map(rankOf));
    if (high === 14) return result(9, [14], pickStraight(flush, 14), 'Royal Flush');
    if (high) return result(8, [high], pickStraight(flush, high), `Straight Flush, ${ONE[high]} high`);
  }

  const [g1, g2] = groups;
  const r1 = g1![0];
  if (g1![1].length === 4) {
    const k = kickers(1, r1);
    return result(7, [r1, ...k.map(rankOf)], [...g1![1], ...k], `Four of a Kind, ${many(r1)}`);
  }
  if (g1![1].length === 3 && g2 && g2[1].length >= 2) {
    return result(6, [r1, g2[0]], [...g1![1], ...g2[1].slice(0, 2)], `Full House, ${many(r1)} over ${many(g2[0])}`);
  }
  if (flush) {
    const best = flush.slice(0, 5);
    return result(5, best.map(rankOf), best, `Flush, ${ONE[rankOf(best[0]!)]} high`);
  }
  const high = straightHigh(cards.map(rankOf));
  if (high) return result(4, [high], pickStraight(cards, high), `Straight, ${ONE[high]} high`);
  if (g1![1].length === 3) {
    const k = kickers(2, r1);
    return result(3, [r1, ...k.map(rankOf)], [...g1![1], ...k], `Three of a Kind, ${many(r1)}`);
  }
  if (g1![1].length === 2 && g2 && g2[1].length === 2) {
    const k = kickers(1, r1, g2[0]);
    return result(2, [r1, g2[0], ...k.map(rankOf)], [...g1![1], ...g2[1], ...k], `Two Pair, ${many(r1)} and ${many(g2[0])}`);
  }
  if (g1![1].length === 2) {
    const k = kickers(3, r1);
    return result(1, [r1, ...k.map(rankOf)], [...g1![1], ...k], `Pair of ${many(r1)}`);
  }
  const best = cards.slice(0, 5);
  return result(0, best.map(rankOf), best, `${ONE[r1]} high`);
}
