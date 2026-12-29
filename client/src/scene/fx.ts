/** Effect triggers read by the render loop. Times are performance.now() seconds. */
export const now = () => performance.now() / 1000;
export const fx = {
  allInAt: -99, allInSeat: 0,
  winAt: -99, winSeats: [] as number[],
  allIn(seat: number) { this.allInAt = now(); this.allInSeat = seat; },
  win(seats: number[]) { this.winAt = now(); this.winSeats = seats; },
  clear() { this.allInAt = this.winAt = -99; },
};
