/**
 * Words the draft results share.
 *
 * Owns the sentence for a draft with no projections, a team's place in words, ties
 * included, and how a stored review names picks so it agrees with the Best picks list. The review itself is written by the engine On The Clock
 * shares (lib/on-the-clock/draft-grade.ts), in the words of lib/draft-grading/room-words.ts.
 * A grade itself comes from lib/draft-grading/scale.ts.
 *
 * Pure and safe in the browser, and kept apart from draft-results.ts so a page can use it
 * without loading the grading engine.
 */

import { bestPickSentence, worstPickSentence } from "@/lib/draft-grading/room-words";
import { ordinal } from "@/lib/league-team-status";
import type { DraftGrade, GradeComponentKey } from "@/lib/on-the-clock/draft-grade";
import { judgePicks, teamBestPicks } from "./pick-value";
import type { RoomPick } from "./types";

export const NO_PROJECTIONS = "There are no projections right now, so lineups are not graded.";

/** The parts of a grade that need projections. */
export const LINEUP_PARTS: readonly GradeComponentKey[] = ["lineup", "construction", "reliability"];

/** True when another team has the same score, and so the same place. */
export function isTied(grade: Pick<DraftGrade, "score">, grades: readonly Pick<DraftGrade, "score">[]): boolean {
  return grades.filter((other) => other.score === grade.score).length > 1;
}

/** "2nd of 12" or "Tied for 1st of 12" */
export function placeOf(rank: number, teams: number, tied: boolean): string {
  return `${tied ? "Tied for " : ""}${ordinal(rank)} of ${teams}`;
}

/**
 * A team's review for the results page. The engine picks its best and worst by the price of
 * a slot, which is not the rule of the steals and the Best picks list. So the best pick named
 * here is the first of that list, and a worst pick who lasted to his rank or past it is left
 * out. With `besideList` the list is on screen next to it, and no best pick is named.
 */
export function teamReview(
  { review, rosterId, bestPick, worstPick }: Pick<DraftGrade, "review" | "rosterId" | "bestPick" | "worstPick">,
  picks: readonly RoomPick[],
  steals: readonly { seat: number; playerId: string }[] | null,
  besideList = false,
): string {
  let text = review;
  if (bestPick) {
    const [best] = besideList ? [] : teamBestPicks(picks, steals, rosterId);
    const named =
      best && best.found.rankGap > 0
        ? ` ${bestPickSentence({ playerName: best.pick.name, pickNo: best.pick.pickNo })}`
        : "";
    text = text.replace(` ${bestPickSentence(bestPick)}`, () => named);
  }
  if (worstPick && (judgePicks(picks).get(worstPick.pickNo)?.rankGap ?? -1) >= 0) {
    text = text.replace(` ${worstPickSentence(worstPick)}`, "");
  }
  return text;
}
