/**
 * Sleeper's `playoff_round_type`, the one place its values are spelled out.
 * The schedule, recap, leaderboards, Power Pulse and the FAAB tool all read it
 * from here. Pure.
 *
 * Confirmed against finished production leagues on 2026-12-25 (their stored
 * weekly pairings and winners brackets): under 1 only the championship ran two
 * weeks, under 2 every round did.
 */
export const PLAYOFF_ROUND_TYPE = {
  oneWeekRounds: 0,
  twoWeekFinal: 1,
  twoWeekRounds: 2,
} as const;

/** How many weeks one playoff round runs. An unset type is one week. */
export function playoffRoundLength(roundType: number | undefined, isFinal: boolean): 1 | 2 {
  if (roundType === PLAYOFF_ROUND_TYPE.twoWeekRounds) return 2;
  if (roundType === PLAYOFF_ROUND_TYPE.twoWeekFinal && isFinal) return 2;
  return 1;
}
