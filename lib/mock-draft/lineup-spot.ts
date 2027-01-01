/**
 * Where a player would go on a team (design spec 3, P12).
 *
 * Owns what the confirm step says a pick would do to the lineup. It is previewLineup's
 * own answer, so the step and the preview on the player card can never disagree. Pure
 * and safe in the browser.
 */

import { previewLineup } from "./lineup-preview";
import type { RosterSpot } from "./roster";
import type { LineupSlots, PoolEntry, RoomPick } from "./types";

export interface LineupSpot {
  /** The lineup with him in it. */
  starters: RosterSpot[];
  /** His spot. Null when he would be on the bench. */
  index: number | null;
  /** "He would start at WR2." */
  words: string;
}

/** Null for a rookie pick, which fills no spot. */
export function spotFor(lineup: LineupSlots, mine: readonly RoomPick[], entry: PoolEntry): LineupSpot | null {
  if (entry.kind !== "player") return null;
  const { starters, index, words } = previewLineup(lineup, mine, entry);
  return { starters, index, words };
}
