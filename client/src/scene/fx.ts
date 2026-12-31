/** Effect triggers read by the render loop. Times are performance.now() seconds. */
export const now = () => performance.now() / 1000;
export const fx = {
  allInAt: -99, allInSeat: 0,
  winAt: -99, winSeats: [] as number[],
  allIn(seat: number) { this.allInAt = now(); this.allInSeat = seat; },
  win(seats: number[]) { this.winAt = now(); this.winSeats = seats; },
  clear() { this.allInAt = this.winAt = -99; },
};
/** Penalty scene, in seconds from its start. Shared by the animation and the sounds. */
export const PENALTY = { lift: 1.1, bites: [1.75, 2.75, 3.75], sick: 4.6, end: 6.4 } as const;
