/**
 * Holding back the calculator's rank-and-value estimate for a player on a
 * reserve list. Only the server knows whether he is projected for the week, so
 * no bid figure is shown until it has answered. Pure.
 */

import { isOnReserve } from "@/lib/injury-reserve";

export const RESERVE_UNCHECKED =
  "We could not check this player's projection, so there is no bid to show. Try again.";

export function reserveHold({
  injuryStatus,
  answered,
  failed,
}: {
  injuryStatus: string | null | undefined;
  /** The server has answered for the player on screen. */
  answered: boolean;
  /** The request for the player on screen failed. */
  failed: boolean;
}): "none" | "checking" | "failed" {
  if (!isOnReserve(injuryStatus) || answered) return "none";
  return failed ? "failed" : "checking";
}
