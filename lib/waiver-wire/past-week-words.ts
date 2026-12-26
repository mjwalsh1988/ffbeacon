/**
 * What a past week's page says about where its figures come from. Pure.
 *
 * A past week is either the copy saved before that week's claims ran, or a
 * rebuild from today's figures, and every sentence has to say which.
 */

import { formatEasternDate } from "@/lib/datetime";
import type { WaiverBoard } from "./types";

type Words = Pick<
  WaiverBoard,
  "week" | "currentWeek" | "savedAt" | "savedCopyUnread" | "emptyReason"
>;

const isPast = (board: Words) => board.week < board.currentWeek;

/** Why this is a rebuild. Empty when we cannot tell whether a copy exists. */
function noCopy(board: Words): string {
  return board.savedCopyUnread || board.emptyReason === "read-failed"
    ? ""
    : " There is no saved copy of this week's board for this format and value source.";
}

/** The masthead description of a past week. */
export function pastWeekIntro(board: Words, week: number): string {
  const after = " For the claims you can still make, open this week's board.";
  return board.savedAt
    ? `The week ${week} waiver wire as it was saved on ${formatEasternDate(board.savedAt)}, before that week's games.${after}`
    : `The week ${week} waiver wire, rebuilt with today's rosters and rankings. It is kept so the link still works.${after}`;
}

/** The note above a past week's board. */
export function pastWeekNote(board: Words, week: number): string {
  return board.savedAt
    ? `The board below is the copy saved on ${formatEasternDate(board.savedAt)}, with that day's roster percentages, rankings, values and projections. Claim prices are the ones known that day, before week ${week} claims ran.`
    : `Roster percentages, rankings, values and suggested bids below are worked out from today's figures. Projections are from week ${week}, usage is from the weeks before it, and claim prices are from the waiver runs around it.${noCopy(board)}`;
}

/** How the top add answer says the player leads. */
export function topAddLead(board: Words, week: number): string {
  if (board.savedAt) return `led the board saved on ${formatEasternDate(board.savedAt)}`;
  return isPast(board)
    ? `leads the week ${week} list when it is ranked with today's rosters and rankings`
    : "leads this board";
}

/** The bid sentence. A rebuilt week's bid was never shown to anyone. */
export function suggestedBidSentence(board: Words, bid: string): string {
  if (board.savedAt) return `The suggested bid was ${bid} of your season budget.`;
  return isPast(board)
    ? `The suggested bid works out to ${bid} of your season budget.`
    : `The suggested bid is ${bid} of your season budget.`;
}

/** Why the top add of the time may be missing from a rebuilt week. */
export function laterAddsNote(board: Words): string {
  return isPast(board) && !board.savedAt
    ? " Players added to most rosters since that week are left off, so the top add at the time may not be listed."
    : "";
}
