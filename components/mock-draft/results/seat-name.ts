import type { Seat } from "@/lib/mock-draft/types";
import { seatLabel } from "../board/board-helpers";

/**
 * "Team 4, Jo", or "Team 4" when the team has no name of its own. The number keeps
 * two members with the same name apart and matches the Teams view.
 */
export function seatName(seat: Seat | undefined, seatNo: number): string {
  const label = seatLabel(seat, seatNo);
  const slot = `Team ${seatNo}`;
  return label === slot ? slot : `${slot}, ${label}`;
}
