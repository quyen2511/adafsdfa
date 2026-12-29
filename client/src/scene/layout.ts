/**
 * Where things sit on the table, in world units, seen from above. The viewer is always seat 0 at
 * the bottom; the others follow clockwise. x is right, z is towards the viewer.
 */
export type P2 = readonly [x: number, z: number];
export interface SeatSpot { plate: P2; cards: P2; stack: P2; bet: P2; button: P2 }
export interface Layout {
  portrait: boolean;
  /** Half length of the straight side, and corner radius, of the felt. */
  straight: number; radius: number;
  seats: SeatSpot[];
  board: P2; boardScale: number; boardGap: number;
  myScale: number; cardScale: number;
  pot: P2; deck: P2;
  /** Camera angle away from straight down, in radians. */
  tilt: number;
}
export const RAIL = 0.78;
export const CARD_W = 0.63, CARD_H = 0.88;

const mirror = (s: SeatSpot, sx: number, sz: number): SeatSpot =>
  Object.fromEntries(Object.entries(s).map(([k, [x, z]]) => [k, [x * sx, z * sz]])) as unknown as SeatSpot;

const side: SeatSpot = { plate: [-5.15, 2.75], cards: [-3.95, 1.62], stack: [-4.85, 0.72], bet: [-2.85, 1.45], button: [-3.3, 0.72] };
export const LANDSCAPE: Layout = {
  portrait: false, straight: 2.55, radius: 3.15,
  seats: [
    { plate: [-2.55, 3.45], cards: [0, 2.22], stack: [1.72, 2.4], bet: [0.95, 1.12], button: [-1.35, 1.75] },
    side, mirror(side, 1, -1),
    { plate: [0, -3.5], cards: [0, -2.38], stack: [-1.35, -2.4], bet: [-1.35, -1.42], button: [1.05, -2.2] },
    mirror(side, -1, -1), mirror(side, -1, 1),
  ],
  board: [0, 0], boardScale: 1.38, boardGap: 0.1, myScale: 1.5, cardScale: 0.92,
  pot: [0, -1.24], deck: [2.75, -0.95], tilt: 0.36,
};
const low: SeatSpot = { plate: [-2.95, 2.95], cards: [-2.25, 1.95], stack: [-2.6, 1.05], bet: [-1.3, 1.6], button: [-1.75, 1.05] };
const high: SeatSpot = { plate: [-2.95, -2.6], cards: [-2.25, -1.75], stack: [-2.6, -0.95], bet: [-1.25, -1.75], button: [-1.75, -0.98] };
export const PORTRAIT: Layout = {
  portrait: true, straight: 2.3, radius: 3.05,
  seats: [
    { plate: [-1.95, 4.75], cards: [0, 3.95], stack: [1.75, 3.7], bet: [0.75, 2.55], button: [-1.3, 3.2] },
    low, high,
    { plate: [0, -5.15], cards: [0, -4.1], stack: [-1.2, -4.05], bet: [-0.55, -2.95], button: [0.95, -3.7] },
    mirror(high, -1, 1), mirror(low, -1, 1),
  ],
  board: [0, 0], boardScale: 1.2, boardGap: 0.07, myScale: 1.7, cardScale: 0.95,
  pot: [0, -1.35], deck: [1.7, -0.95], tilt: 0.16,
};
export const layoutFor = (width: number, height: number) => (width / height < 0.85 ? PORTRAIT : LANDSCAPE);

/** The active layout, for code that runs outside React. */
export const current = { layout: LANDSCAPE };
