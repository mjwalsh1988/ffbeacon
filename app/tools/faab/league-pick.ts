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
