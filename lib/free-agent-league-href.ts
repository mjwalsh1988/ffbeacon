/**
 * The link from a Free Agent Finder result row into that league.
 *
 * The league name always rides along, so the league page has a title before
 * its own data arrives. A username is added only when the caller passes one:
 * a reader whose handle is saved browses on clean URLs, and the league page
 * finds their roster from the saved handle (see viewerLinkUsername in
 * lib/sleeper-handle/types.ts).
 */
export function freeAgentLeagueHref(
  sleeperLeagueId: string,
  leagueName: string,
  sleeperUsername: string | null,
): string {
  const params = new URLSearchParams();
  if (sleeperUsername) params.set("username", sleeperUsername);
  params.set("name", leagueName);
  return `/leagues/${sleeperLeagueId}?${params.toString()}`;
}
