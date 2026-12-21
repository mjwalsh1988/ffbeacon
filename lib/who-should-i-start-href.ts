/**
 * The address of Who Should I Start in league mode: the tool reads ?league= and
 * ?roster= and opens its "Your lineup" tab on that team. ?p= carries player
 * names for a head-to-head and is left out when there are none.
 *
 * One builder for every link into the tool from a league page, so the strings
 * cannot drift apart. The key order is p, league, roster, which matches the
 * links the lineups and team pages built inline before this existed.
 */
export function whoShouldIStartHref(input: {
  sleeperLeagueId: string;
  sleeperRosterId: number;
  /** Player names for ?p=, already trimmed. Omit for a link with none. */
  players?: readonly string[];
}): string {
  const params = new URLSearchParams();
  if (input.players && input.players.length > 0) params.set("p", input.players.join(","));
  params.set("league", input.sleeperLeagueId);
  params.set("roster", String(input.sleeperRosterId));
  return `/tools/who-should-i-start?${params.toString()}`;
}
