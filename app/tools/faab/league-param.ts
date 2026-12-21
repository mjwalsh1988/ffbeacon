/**
 * The optional ?league= param on /tools/faab and the league bar's extra link
 * that sets it (cockpit spec, Part 7.6, CK-T142).
 *
 * Pure. The param is a hint: it only chooses which of the reader's own
 * returned leagues is highlighted (league-pick.ts). It grants nothing, and an
 * id that is not in that list does nothing at all.
 *
 * Server side only (it shares the id check with the current league module).
 * The client panel takes the parsed id as a prop and uses league-pick.ts.
 */

import { isSleeperLeagueId } from "@/lib/cockpit/current-league";
import { leagueUseLabel, type LeagueBarAction } from "@/lib/cockpit/league-bar";
import { FAAB_LEAGUE_HEADING_ID } from "./league-pick";

export const FAAB_PATH = "/tools/faab";

/** The league id from the URL, or null for anything that is not digits only. */
export function parseFaabLeagueParam(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  return isSleeperLeagueId(first) ? first : null;
}

/**
 * "Use {league name}", a link to the calculator with the member's current
 * league in the URL. Offered only while the page has no league param of its
 * own. It is a plain link: the league is highlighted when it is followed, and
 * the reader still presses "Use this league".
 */
export function faabLeagueBarAction(input: {
  /** The page's parsed league param (parseFaabLeagueParam). */
  leagueParam: string | null;
  league: { sleeperLeagueId: string; name: string | null };
}): LeagueBarAction | null {
  if (input.leagueParam) return null;
  if (!isSleeperLeagueId(input.league.sleeperLeagueId)) return null;
  return {
    label: leagueUseLabel(input.league.name),
    // The fragment is the league panel's heading: once the link is followed it
    // leaves the bar, and focus lands there instead of nowhere.
    href: `${FAAB_PATH}?league=${input.league.sleeperLeagueId}#${FAAB_LEAGUE_HEADING_ID}`,
  };
}
