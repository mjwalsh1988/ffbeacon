/**
 * Turns the lobby's "move this team" into the order the seat order route takes
 * (POST /api/mock-draft/[code]/seat/order, body { from }): team i becomes the
 * one that was in seat from[i - 1], counting from 1. The two teams swap.
 */
export function seatOrderAfterMove(teams: number, seat: number, to: number): number[] {
  const from = Array.from({ length: teams }, (_, i) => i + 1);
  from[seat - 1] = to;
  from[to - 1] = seat;
  return from;
}
