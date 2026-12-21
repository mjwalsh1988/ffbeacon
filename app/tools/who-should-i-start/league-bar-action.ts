/**
 * The extra link the league bar offers on Who Should I Start (cockpit spec,
 * Part 7.6, CK-T141): "Use {league name}", the same board with the member's
 * current league and their own roster added.
 *
 * Pure, so the decision and the link can be tested without the page.
 *
 * The link is offered only when all of these hold:
 * - the page has a board (hasPlayers). League mode does nothing on the empty
 *   board, so the plain strip shows there.
 * - the URL has no league param yet. A page already in league mode, or one
 *   opened from a shared league link, is left exactly as it is.
 * - the member's roster in that league was found in the stored rosters.
 *
 * It is only ever a link. Nothing switches the page into league mode on its
 * own, and the page re-derives the league and the roster from the URL when
 * the link is followed.
 */

import { leagueUseLabel, type LeagueBarAction } from "@/lib/cockpit/league-bar";
import {
  START_SIT_BOARD_HEADING_ID,
  TOOL_PATH,
  buildBoardUrl,
  firstParamValue,
  parseRawPlayerEntries,
  type StartSitSearchParams,
} from "./page-helpers";

export function startSitLeagueBarAction(input: {
  /** The page's own hasPlayers: enough resolved players to show a board. */
  hasPlayers: boolean;
  params: StartSitSearchParams;
  league: { sleeperLeagueId: string; name: string | null };
  /** The member's Sleeper roster id in that league, from stored rosters. */
  rosterId: number | null;
}): LeagueBarAction | null {
  if (!input.hasPlayers) return null;
  if (firstParamValue(input.params.league)) return null;
  const rosterId = input.rosterId;
  if (rosterId == null || !Number.isInteger(rosterId) || rosterId <= 0) return null;
  if (!input.league.sleeperLeagueId) return null;

  const overrides: Parameters<typeof buildBoardUrl>[2] = {
    league: input.league.sleeperLeagueId,
    roster: String(rosterId),
  };
  // An old shared link names its two players as ?a= and ?b=, which the board
  // URL does not carry. Write them as ?p= so the link keeps the players.
  const p = firstParamValue(input.params.p);
  if (!p || p.trim().length === 0) {
    const entries = parseRawPlayerEntries(input.params);
    if (entries.length > 0) overrides.p = entries.join(",");
  }

  return {
    label: leagueUseLabel(input.league.name),
    // The fragment is the board heading: once the link is followed it leaves
    // the bar, and focus lands on the board instead of nowhere.
    href: `${buildBoardUrl(TOOL_PATH, input.params, overrides)}#${START_SIT_BOARD_HEADING_ID}`,
    // A same-path client navigation that only adds search params and a
    // fragment was swallowed in a real browser. A full page load is not.
    fullNavigation: true,
  };
}

/**
 * Whether the page moves focus to the board heading when it loads: only when
 * the address names a league and ends in the heading's fragment, which is the
 * address the league bar's "Use {league name}" link loads.
 */
export function focusBoardHeadingOnLoad(
  league: string | null | undefined,
  hash: string,
): boolean {
  return Boolean(league) && hash === `#${START_SIT_BOARD_HEADING_ID}`;
}
