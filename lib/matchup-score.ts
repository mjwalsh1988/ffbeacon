/**
 * A team's score for one week, as Sleeper counts it.
 *
 * A commissioner can override a score on Sleeper. The override arrives as
 * `custom_points` beside the calculated `points`, and it is the official result
 * whenever it is a finite number, 0 included. Null, missing or anything else
 * means no override. It carries float noise (88.41000366210938), so it is
 * rounded to 2 decimals.
 *
 * Null means Sleeper gave neither figure.
 *
 * No imports on purpose: tests that mock all of lib/sleeper still use it.
 */
export function matchupScore(m: {
  points?: number | null;
  custom_points?: number | null;
}): number | null {
  const override = m.custom_points;
  if (typeof override === "number" && Number.isFinite(override)) {
    return Math.round(override * 100) / 100;
  }
  return typeof m.points === "number" && Number.isFinite(m.points) ? m.points : null;
}

/**
 * True when a stored week's score is the commissioner's and differs from what
 * Sleeper calculated, so the team total and the players' points disagree. A row
 * that does not hold the override yet (its own points column) says nothing.
 */
export function scoreSetByCommissioner(
  metadata: unknown,
  storedPoints: number | string | null | undefined,
): boolean {
  if (metadata === null || typeof metadata !== "object") return false;
  const { points, custom_points } = metadata as { points?: number; custom_points?: number };
  if (typeof custom_points !== "number" || !Number.isFinite(custom_points)) return false;
  if (storedPoints === null || storedPoints === undefined) return false;
  const official = matchupScore({ custom_points });
  const calculated = typeof points === "number" ? Math.round(points * 100) / 100 : null;
  return Number(storedPoints) === official && calculated !== official;
}

/** The line under a week by week table, or null when no score in it was set. */
export function setScoreWeeksNote(weeks: number[]): string | null {
  if (weeks.length === 0) return null;
  const list =
    weeks.length === 1
      ? `week ${weeks[0]}`
      : `weeks ${weeks.slice(0, -1).join(", ")} and ${weeks[weeks.length - 1]}`;
  return `In ${list} the commissioner set the score on Sleeper, so it does not match the players' points.`;
}

type ScoredSide = { teamName: string; scoreOverridden?: boolean };

/** Says whose total a commissioner set, or null when neither side's was. */
export function commissionerScoreNote(home: ScoredSide, away: ScoredSide | null): string | null {
  if (home.scoreOverridden && away?.scoreOverridden) {
    return "The commissioner set both scores on Sleeper, so neither one matches that team's players' points.";
  }
  const side = home.scoreOverridden ? home : away?.scoreOverridden ? away : null;
  return side === null
    ? null
    : `The commissioner set the score for ${side.teamName} on Sleeper, so it does not match that team's players' points.`;
}
