import type { RoomView } from '@poker/shared';
import { type P2, current } from './layout';
import { now } from './fx';

export const DENOMS = [1000, 500, 100, 25, 5, 1] as const;
export const CHIP_R = 0.185, CHIP_H = 0.048;

/** Breaks an amount into chips. `loose` keeps small chips around, as a real stack would. */
export function breakdown(amount: number, loose: boolean): number[] {
  const out: number[] = [];
  let rest = amount;
  if (loose) {
    for (const [d, keep] of [[5, 12], [25, 10], [100, 14]] as const) {
      for (let i = 0; i < keep && rest - d >= 0 && (d === 5 || rest >= d * 2); i++) { out.push(d); rest -= d; }
    }
  }
  for (const d of DENOMS) while (rest >= d && out.length < 90) { out.push(d); rest -= d; }
  return out.sort((a, b) => b - a);
}

type Spot = 'stack' | 'bet' | 'pot';
interface Pile { spot: Spot; seat: number; amount: number; chips: number[]; /** Shown until `visibleAt`, while chips are still in the air. */ before: number[]; visibleAt: number }
interface Flight { chips: number[]; from: () => P2; to: () => P2; start: number; duration: number; arc: number }
export type Place = (denom: number, x: number, y: number, z: number, spin: number) => void;

const at = (spot: Spot, seat: number): P2 => (spot === 'pot' ? current.layout.pot : current.layout.seats[seat]![spot]);
// Column offsets, in chip diameters.
const COLUMNS: P2[] = [[0, 0], [1.04, 0], [0.52, 0.9], [-0.52, 0.9], [-1.04, 0], [0.52, -0.9], [-0.52, -0.9], [1.56, 0.9]];
const jitter = (i: number, k: number) => Math.sin(i * 127.1 + k * 311.7) * 0.5;

/**
 * Every chip on the table. Piles rest in place; flights carry chips between them.
 * Amounts come from the server view; `settle` corrects any drift after each update.
 */
class ChipField {
  private piles = new Map<string, Pile>();
  private flights: Flight[] = [];
  private pot = 0;
  dirty = true;

  private set(spot: Spot, seat: number, amount: number, delay = 0) {
    const key = spot + seat;
    const old = this.piles.get(key);
    if (old?.amount === amount) return;
    this.dirty = true;
    if (!amount) { this.piles.delete(key); return; }
    const t = now();
    const before = old ? (old.visibleAt > t ? old.before : old.chips) : [];
    this.piles.set(key, { spot, seat, amount, chips: breakdown(amount, spot === 'stack'), before, visibleAt: t + delay });
  }
  private fly(amount: number, from: [Spot, number], to: [Spot, number], duration: number, arc: number, delay = 0) {
    if (amount <= 0) return;
    this.flights.push({ chips: breakdown(amount, false).slice(0, 24), from: () => at(...from), to: () => at(...to), start: now() + delay, duration, arc });
  }
  private amount(spot: Spot, seat: number) { return this.piles.get(spot + seat)?.amount ?? 0; }

  bet(seat: number, total: number) {
    const added = total - this.amount('bet', seat);
    this.fly(added, ['stack', seat], ['bet', seat], 0.42, 0.5);
    this.set('stack', seat, Math.max(0, this.amount('stack', seat) - added));
    this.set('bet', seat, total, 0.4);
  }
  refund(seat: number, amount: number) {
    this.fly(amount, ['bet', seat], ['stack', seat], 0.45, 0.4);
    this.set('bet', seat, this.amount('bet', seat) - amount);
    this.set('stack', seat, this.amount('stack', seat) + amount, 0.42);
  }
  collect() {
    for (let seat = 0; seat < 6; seat++) {
      const a = this.amount('bet', seat);
      this.fly(a, ['bet', seat], ['pot', 0], 0.55, 0.25, seat * 0.04);
      this.set('bet', seat, 0);
      this.pot += a;
    }
    this.set('pot', 0, this.pot, this.piles.has('pot0') ? 0.5 : 0.55);
  }
  potTo(winners: [seat: number, amount: number][], delay: number) {
    for (const [seat, amount] of winners) {
      this.fly(amount, ['pot', 0], ['stack', seat], 0.8, 0.9, delay);
      this.set('stack', seat, this.amount('stack', seat) + amount, delay + 0.78);
    }
    this.pot = 0;
    this.set('pot', 0, 0);
  }
  /** Makes the resting piles match the server's numbers. */
  settle(view: RoomView) {
    let bets = 0;
    for (let rel = 0; rel < 6; rel++) {
      const s = view.seats[(rel + view.mySeat) % 6];
      this.set('stack', rel, s?.chips ?? 0);
      this.set('bet', rel, s?.bet ?? 0);
      bets += s?.bet ?? 0;
    }
    this.pot = Math.max(0, view.potTotal - bets);
    this.set('pot', 0, this.pot);
  }
  sync(view: RoomView) { this.clear(); this.settle(view); }
  clear() { this.piles.clear(); this.flights = []; this.pot = 0; this.dirty = true; }
  get moving() { const t = now(); return this.flights.length > 0 || [...this.piles.values()].some((p) => p.visibleAt > t); }

  /** Calls `place` for each chip as it is right now. */
  draw(place: Place) {
    const t = now();
    for (const p of this.piles.values()) {
      const [x, z] = at(p.spot, p.seat);
      const limit = p.spot === 'stack' ? 9 : 7;
      let col = -1, height = limit, last = 0;
      (p.visibleAt > t ? p.before : p.chips).forEach((d, i) => {
        if (height >= limit || (p.spot === 'stack' && d !== last)) { col++; height = 0; last = d; }
        const [cx, cz] = COLUMNS[col % COLUMNS.length]!;
        // Later columns grow towards the middle of the table's edge, mirrored on the right side.
        const sx = x > 0 ? -1 : 1;
        place(d, x + sx * cx * CHIP_R * 2 + jitter(i, 1) * 0.016, height * CHIP_H, z + cz * CHIP_R * 2 + jitter(i, 2) * 0.016, jitter(i, 3) * 6);
        height++;
      });
    }
    this.flights = this.flights.filter((f) => t < f.start + f.duration + 0.02);
    for (const f of this.flights) {
      const [x0, z0] = f.from(), [x1, z1] = f.to();
      f.chips.forEach((d, i) => {
        const lag = (i / f.chips.length) * 0.35;
        const k = Math.min(1, Math.max(0, ((t - f.start) / f.duration - lag) / (1 - 0.35)));
        const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
        const spread = Math.sin(Math.PI * k) * 0.12;
        place(d, x0 + (x1 - x0) * e + jitter(i, 4) * spread, (i % 8) * CHIP_H + Math.sin(Math.PI * k) * f.arc, z0 + (z1 - z0) * e + jitter(i, 5) * spread, jitter(i, 6) * 6 + k * 3);
      });
    }
  }
}
export const chips = new ChipField();
