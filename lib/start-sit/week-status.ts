/**
 * lib/start-sit/week-status.ts
 *
 * What we can honestly say about one player's availability for one week, and
 * the words for it.
 *
 * WHY THIS EXISTS. A player's injury designation is a single flag with no
 * timeline. It does not say which week it was set for, and we hold no practice
 * report, so nothing here may call a designation old, name the week it came
 * from, or say a player practiced. The weekly projection row is the only
 * per-week opinion we hold. When the two disagree (listed Out, yet projected
 * for a real score), the week is not settled either way, and every figure built
 * on that projection assumes the player is active.
 *
 * THE THREE RESULTS
 *   "ruled-out"  The week's stored availability is "out". Shown and scored the
 *                way it always was.
 *   "pending"    A designation that puts the week in doubt, a projection above
 *                zero for the week, and a game that has not started.
 *   "clear"      Everything else. It is NOT a statement that the player is
 *                active, so no copy may say "active" or "cleared" from it. It
 *                covers no designation, a designation with no projection to
 *                qualify, one we have no words for, and a started game.
 *
 * AFTER KICKOFF nothing is pending. The player is out of the verdict and out of
 * the this-week comparison (lib/start-sit/engine.ts, sidesStillToPlay in
 * lib/breakdown/edge.ts), the card says "Projected before kickoff", and the
 * designation prints as it did before this module.
 *
 * WHICH DESIGNATIONS COUNT is not a list of its own: they are the ones
 * injuryWords in lib/injury-reserve.ts has words for (Out, Doubtful,
 * Questionable and every reserve designation).
 *
 * Pure: no database, no clock. No template here uses a pronoun, the rule
 * lib/start-sit/reasons.ts follows.
 */

import { endSentence } from "@/lib/end-sentence";
import { injuryWords } from "@/lib/injury-reserve";
import { pairShortNames } from "@/lib/player-names";
import type { BreakdownProjection, ReliabilityWeek } from "@/lib/breakdown/types";

export type WeekStatus = "ruled-out" | "pending" | "clear";

export type WeekStatusInput = {
  /** The player's injury designation, verbatim. Null when there is none. */
  injuryStatus: string | null | undefined;
  /** player_weekly_projections.availability for the week. */
  availability: string | null | undefined;
  /** Projected points for the week. */
  points: number | null | undefined;
  /** The player's own game that week has kicked off. */
  gameStarted: boolean;
};

export function weekStatus(input: WeekStatusInput): WeekStatus {
  if (input.availability === "out") return "ruled-out";
  if (input.gameStarted) return "clear";
  if (designationWords(input.injuryStatus) === null) return "clear";
  // A zero is not a projection to put a condition on.
  return (input.points ?? 0) > 0 ? "pending" : "clear";
}

/**
 * The designation in words: "Listed Out", "Listed Questionable", "On injured
 * reserve". Null with no designation, or one we have no words for.
 */
export function designationWords(status: string | null | undefined): string | null {
  const words = injuryWords(status, 0, false);
  // "Listed as out" becomes "Listed Out", the form the reasons list uses.
  return words?.replace(/^Listed as (\w)/, (_, first: string) => `Listed ${first.toUpperCase()}`) ?? null;
}

/**
 * The most recent finished week, when the player missed it. Null when the
 * player played it, when its stats are not all in, or when the weeks are from
 * another season.
 */
export function lastMissedWeek(
  form: { season: number | null; weeks: ReliabilityWeek[] } | null | undefined,
  season: number | null,
): number | null {
  if (!form || season === null || form.season !== season) return null;
  const last = form.weeks.reduce<ReliabilityWeek | null>(
    (latest, w) => (latest === null || w.week > latest.week ? w : latest),
    null,
  );
  return last?.missed ? last.week : null;
}

/** The sentences a card prints for a pending player, one fact each. */
export function pendingStatusFacts(params: {
  injuryStatus: string | null;
  week: number;
  missedWeek: number | null | undefined;
}): string[] {
  const words = designationWords(params.injuryStatus);
  return [
    ...(words ? [`${words}.`] : []),
    ...(params.missedWeek != null ? [`Missed Week ${params.missedWeek}.`] : []),
    `Week ${params.week} status not confirmed.`,
  ];
}

/** Most pending players named in one sentence. */
const MAX_NAMED = 3;

/** "A and B", "A, B, and C". */
function joinNames(items: string[]): string {
  if (items.length <= 2) return items.join(" and ");
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

/**
 * The condition on a verdict, or null when no player in it is pending. A
 * two-player board uses surnames, as the verdict line does. A bigger one uses
 * full names, because its verdict line may not have named the player at all.
 * Past MAX_NAMED players it counts them: the list would bury what is assumed,
 * and each card states its own player's status.
 */
export function pendingCondition(
  board: { name: string; injuryStatus: string | null; pending: boolean }[],
  week: number,
): string | null {
  const short = board.length === 2 ? pairShortNames(board[0].name, board[1].name) : null;
  const pending = board
    .map((p, i) => ({
      ...p,
      name: short ? short[i] : p.name,
      words: designationWords(p.injuryStatus),
    }))
    .filter((p) => p.pending && p.words !== null);
  if (pending.length === 0) return null;

  if (pending.length === 1) {
    const [{ name, words }] = pending;
    return endSentence(
      `${name} is ${lowerFirst(words!)} and not confirmed for Week ${week}; this assumes ${name} plays`,
    );
  }
  if (pending.length > MAX_NAMED) {
    return `${pending.length} of these players are not confirmed for Week ${week}; this assumes all of them play.`;
  }
  const names = joinNames(pending.map((p) => `${p.name} (${lowerFirst(p.words!)})`));
  return endSentence(
    `${names} are not confirmed for Week ${week}; this assumes ${pending.length === 2 ? "both play" : "all of them play"}`,
  );
}

/**
 * How the totals count a pending player's week. The rest of season model still
 * applies its own injury discount to that week, so the totals hold less than
 * the if-active figure shown beside them. Null when they hold the same.
 */
export function totalsNote(
  name: string,
  projection: Pick<BreakdownProjection, "weeks" | "ifActive"> | null,
  figures = "rest of season and per game figures count",
): string | null {
  const ifActive = projection?.ifActive?.nextWeek;
  const counted = projection?.weeks.find((w) => w.week === ifActive?.week);
  if (!ifActive || !counted || counted.points >= ifActive.points) return null;
  // Under 0.05 prints as 0.0.
  const amount = counted.points < 0.05 ? "as 0 points" : "at a reduced figure";
  return `The ${figures} Week ${ifActive.week} ${amount} while ${name}'s status is not confirmed.`;
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
