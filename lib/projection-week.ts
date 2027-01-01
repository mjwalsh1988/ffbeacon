/**
 * One projected week set against what the player did in it.
 *
 * Owns the one rule for beating a projection: he beat it when he played and scored at
 * least what he was projected to score, a projected week he sat out counts as a miss, and
 * a week with no projection or no stat row is not graded at all. The nightly grading
 * (lib/calculate-projection-accuracy.ts) adds these up into the beat rate, and the mock
 * draft pool (lib/mock-draft/weekly-beats.ts) draws them one by one. Pure.
 */

export interface GradedWeek {
  played: boolean;
  /** Points scored. 0 when he did not play, and for a played game stored with no points. */
  actual: number;
  beat: boolean;
}

/** Null when the week cannot be graded in either direction. */
export function gradeProjectedWeek(
  projected: number | null,
  /** His stat row. gp 0 is a missed week. Null or undefined when there is none. */
  game: { gp: number; points: number | null } | null | undefined,
): GradedWeek | null {
  if (projected === null || projected <= 0 || !game) return null;
  const played = game.gp > 0;
  const actual = played ? (game.points ?? 0) : 0;
  return { played, actual, beat: played && actual >= projected };
}
