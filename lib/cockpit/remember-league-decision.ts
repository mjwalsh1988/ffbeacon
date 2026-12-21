import { matchViewerRoster, type ViewerCandidate } from "@/lib/league-viewer";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";

/**
 * Should a league page ask the server to remember this league for the reader?
 *
 * Pure, so the rule can be tested without a page. All four must hold:
 *   - the cockpit member home switch is on (with it off, a league page does
 *     exactly what it did before the cockpit);
 *   - the page is acting for the reader's own SAVED handle. A league opened
 *     through someone else's `?username=` link never changes a member's
 *     current league;
 *   - the saved handle carries a Sleeper user id, the only thing the server
 *     action accepts as proof of ownership;
 *   - the league is not already the current one.
 *
 * `shouldLookForRoster` answers the first three plus the fourth, before any
 * roster is read. `ownsRosterIn` is the last step, on the stored rosters.
 */
export function shouldLookForRoster(input: {
  switchOn: boolean;
  viewer: SleeperViewer | null;
  sleeperLeagueId: string;
  currentLeagueId: string | null;
}): boolean {
  if (!input.switchOn) return false;
  if (!input.viewer || input.viewer.source !== "saved") return false;
  if (!input.viewer.sleeperUserId) return false;
  return input.sleeperLeagueId !== input.currentLeagueId;
}

/** True when one of the league's stored rosters is this Sleeper account's,
 *  as owner or co-owner. The id only: no display name fallback. */
export function ownsRosterIn(
  candidates: readonly ViewerCandidate[],
  sleeperUserId: string,
): boolean {
  return matchViewerRoster(candidates, null, null, sleeperUserId) !== null;
}
