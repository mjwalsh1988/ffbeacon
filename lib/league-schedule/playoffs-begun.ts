/**
 * Whether a league's playoffs have begun, and whether it has a bracket to show.
 * One rule for the Matchups page, the finishing places and the "Playoff
 * Brackets" entry. Pure.
 *
 * Once true it stays true: a finished league keeps its bracket, whatever the
 * NFL week reads in the offseason.
 */

/** A league with no playoff start week, or a chopped one, has no bracket. */
export function hasPlayoffBracket(hasPlayoffs: boolean, chopped: boolean): boolean {
  return hasPlayoffs && !chopped;
}

export function playoffsHaveBegun(input: {
  /** Sleeper's league status. */
  status: string | null;
  /** Null when the week could not be read. */
  currentWeek: number | null;
  playoffWeekStart: number;
  /** A stored playoff week that is final, or a bracket game with a winner. */
  hasPlayoffResult?: boolean;
}): boolean {
  // An undrafted league has no playoffs to show, whatever the NFL week reads.
  if (input.status === "pre_draft" || input.status === "drafting") return false;
  if (input.status === "complete" || input.status === "post_season") return true;
  if (input.currentWeek !== null && input.currentWeek >= input.playoffWeekStart) return true;
  return input.hasPlayoffResult === true;
}
