export interface Contribution { seat: number; amount: number; folded: boolean }
export interface Pot { amount: number; eligible: number[] }

/** Splits everything the players put in into a main pot and side pots. */
export function buildPots(contributions: Contribution[]): Pot[] {
  const live = contributions.filter((c) => !c.folded && c.amount > 0);
  const levels = [...new Set(live.map((c) => c.amount))].sort((a, b) => a - b);
  const pots: Pot[] = [];
  let prev = 0;
  levels.forEach((level, i) => {
    // Folded chips above the last live level belong to the last pot.
    const cap = i === levels.length - 1 ? Infinity : level;
    const amount = contributions.reduce((sum, c) => sum + Math.max(0, Math.min(c.amount, cap) - prev), 0);
    pots.push({ amount, eligible: live.filter((c) => c.amount >= level).map((c) => c.seat) });
    prev = level;
  });
  return pots;
}

/** Splits a pot. Odd chips go one each to the winners listed first. */
export function splitPot(amount: number, winners: number[]): Map<number, number> {
  const share = Math.floor(amount / winners.length);
  const odd = amount % winners.length;
  return new Map(winners.map((seat, i) => [seat, share + (i < odd ? 1 : 0)]));
}
