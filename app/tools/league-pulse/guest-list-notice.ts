/**
 * Whether League Pulse shows the save notice above the league list, and with
 * what count.
 *
 * Only for a signed-out reader with a league list on screen. The page then
 * tells the handle gate to leave its own notice out, so the notice is on the
 * page exactly once. A signed-in reader never gets the guest notice, and a
 * lookup that found no leagues has no list to sit above, so both return null
 * and the gate keeps its usual notice under the form.
 */
export function guestListNoticeCount({
  signedIn,
  lookupResolved,
  leagueCount,
}: {
  signedIn: boolean;
  /** True when the lookup found the Sleeper account, so the results section renders. */
  lookupResolved: boolean;
  leagueCount: number;
}): number | null {
  if (signedIn || !lookupResolved || leagueCount < 1) return null;
  return leagueCount;
}
