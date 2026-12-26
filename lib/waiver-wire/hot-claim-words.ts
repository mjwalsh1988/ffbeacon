/**
 * What the most-claimed list says about who is on it. Pure.
 *
 * From the live week on the list leaves out players not projected to play, so
 * the top name is the most claimed of those who are, and the words say so. A
 * past week leaves nobody out, unless it is the board saved while it was live.
 */

import type { WaiverBoard } from "./types";

type BoardWeek = Pick<WaiverBoard, "week" | "currentWeek" | "savedAt">;

/** The sentence that names who is missing. Null when nobody is. */
export function leftOutNote({ week, currentWeek, savedAt }: BoardWeek): string | null {
  // A saved board was built while its week was live, so it left them out too.
  if (week < currentWeek && !savedAt) return null;
  return `Players not projected to play in week ${week}, such as those who are out or suspended, ${savedAt ? "were" : "are"} left out.`;
}

/** The FAQ answer to "Who was the most-claimed player on waivers?" */
export function mostClaimedAnswer(
  board: BoardWeek & Pick<WaiverBoard, "hotClaims" | "assumptions">,
): string | null {
  const hot = board.hotClaims[0];
  if (!hot) return null;
  const m = hot.market;
  const pool = board.assumptions.marketName.split(" ")[0];
  const who = `${hot.name} (${hot.position}${hot.team ? `, ${hot.team}` : ""})`;
  const note = leftOutNote(board);
  return `${note ? `Among players projected to play in week ${board.week}, it was ${who}` : who}, claimed in ${m.leagues} of the synced ${pool} leagues with ${m.avgBidders.toFixed(1)} teams bidding on average. The median winning bid was ${Math.round(m.p50)} percent of the season budget, and the middle half of winning bids ran from ${Math.round(m.p25)} to ${Math.round(m.p75)} percent.${note ? ` ${note}` : ""}`;
}
