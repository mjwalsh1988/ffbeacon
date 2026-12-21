/**
 * Which league the FAAB league panel highlights, and which it commits, once
 * the reader's leagues have loaded (cockpit spec, Part 7.6, CK-T142).
 *
 * Pure and free of server imports, so the client panel can call it and it can
 * be tested without the panel.
 *
 * The default is what the panel always did: highlight the first league that is
 * synced and has the reader's roster. A league id handed in from the page URL
 * (?league=) is highlighted in its place, when and only when that league is in
 * the returned list and could have been the default pick (synced, with a
 * roster). Any other id is ignored and the default applies.
 *
 * The preferred league is highlighted, never committed. The two-step
 * (highlight, then "Use this league") stays. The one automatic commit is the
 * rule the panel already had: a reader with exactly one league is not making a
 * choice, so that league is committed.
 */

export type LeaguePickCandidate = {
  sleeperLeagueId: string;
  synced: boolean;
  rosterId: number | null;
};

function pickable(league: LeaguePickCandidate): boolean {
  return league.synced && league.rosterId !== null;
}

/**
 * The preferred league's id when it is in the list and pickable, else null.
 * Also used when the page URL changes after the leagues have loaded.
 */
export function preferredLeagueInList(
  leagues: readonly LeaguePickCandidate[],
  preferredLeagueId: string | null | undefined,
): string | null {
  if (!preferredLeagueId) return null;
  const match = leagues.find((l) => l.sleeperLeagueId === preferredLeagueId);
  return match && pickable(match) ? match.sleeperLeagueId : null;
}

/**
 * The id of the league panel's heading. The league bar's "Use {league name}"
 * link ends in this fragment, so focus has somewhere real to land once the
 * link has done its work and left the bar.
 */
export const FAAB_LEAGUE_HEADING_ID = "faab-league-heading";

/**
 * Whether the panel moves focus to its heading when the page loads: only when
 * the address carries a league id and ends in the heading's fragment, which is
 * the address the league bar's "Use {league name}" link loads. Any other
 * address leaves focus where the browser put it.
 */
export function focusLeagueHeadingOnLoad(
  preferredLeagueId: string | null | undefined,
  hash: string,
): boolean {
  return Boolean(preferredLeagueId) && hash === `#${FAAB_LEAGUE_HEADING_ID}`;
}

/**
 * What the panel's polite region says when the league from the page URL is
 * the highlighted one, or null when there is nothing to say: no league in the
 * URL, a league that is not in the reader's list, or one that is already
 * loaded (a reader with a single league).
 */
export function highlightAnnouncement(
  leagues: readonly (LeaguePickCandidate & { name: string | null })[],
  preferredLeagueId: string | null | undefined,
  committedLeagueId: string,
): string | null {
  const preferred = preferredLeagueInList(leagues, preferredLeagueId);
  if (!preferred || preferred === committedLeagueId) return null;
  const name = leagues.find((l) => l.sleeperLeagueId === preferred)?.name?.trim();
  return `${name || "This league"} is highlighted. Press Use this league to load it.`;
}

export function pickLeagueAfterLookup(
  leagues: readonly LeaguePickCandidate[],
  preferredLeagueId?: string | null,
): { selectedLeagueId: string; committedLeagueId: string } {
  const first = leagues.find(pickable);
  const firstId = first?.sleeperLeagueId ?? "";
  const preferred = preferredLeagueInList(leagues, preferredLeagueId);
  return {
    selectedLeagueId: preferred ?? firstId,
    // Unchanged: with one league the first pick is the only pick.
    committedLeagueId: leagues.length === 1 ? firstId : "",
  };
}
