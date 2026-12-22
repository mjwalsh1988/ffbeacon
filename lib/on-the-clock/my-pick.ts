/**
 * Which made picks belong to the connected reader.
 *
 * The roster id is what makes a co-owner an owner: pickedBy is the one account
 * that made the pick, so matching on it alone hides a team's picks from
 * everyone who shares the team but did not click.
 */

import type { ShapedPick } from "@/lib/on-the-clock/types";

/**
 * The reader CURRENTLY owns this pick. Sleeper's roster_id on a made pick is the
 * roster that actually selected the player, so it already reflects pick trades: a
 * pick the reader traded away points at its new owner, and a pick traded TO the
 * reader points at their roster. We prefer roster ownership; pickedBy is the same
 * idea keyed by user id. The draft-seat match is a last resort and is NOT
 * trade-aware (the seat keeps the original owner even after the pick is traded),
 * so it is used only when neither ownership signal is available.
 */
export function isMyPick(
  pick: ShapedPick,
  rosterId: number | null,
  userId: string,
  slot: number,
): boolean {
  if (rosterId != null && pick.rosterId != null) return pick.rosterId === rosterId;
  if (userId && pick.pickedBy) return pick.pickedBy === userId;
  return slot > 0 && pick.draftSlot === slot;
}

/**
 * The picks Team Need counts as already on the reader's roster. Wider than
 * isMyPick on purpose: any one of roster, picking account or draft seat counts.
 */
export function countsTowardMyNeeds(
  pick: ShapedPick,
  rosterId: number | null,
  userId: string | null,
  slot: number,
): boolean {
  return (
    (rosterId !== null && pick.rosterId === rosterId) ||
    (userId !== null && pick.pickedBy === userId) ||
    (slot > 0 && pick.draftSlot === slot)
  );
}
