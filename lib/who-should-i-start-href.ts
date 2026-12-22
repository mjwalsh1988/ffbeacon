/**
 * The address of Who Should I Start in league mode: the tool reads ?league= and
 * ?roster= and opens its "Your lineup" tab on that team. ?p= carries player
 * names for a head-to-head and is left out when there are none. ?week= opens
 * the tool on the week the reader was looking at, and is left out when the
 * link has no week of its own.
 *
 * One builder for every link into the tool from a league page, so the strings
 * cannot drift apart. The key order is p, league, roster, week.
 */
export function whoShouldIStartHref(input: {
  sleeperLeagueId: string;
  sleeperRosterId: number;
  /** Player names for ?p=, already trimmed. Omit for a link with none. */
  players?: readonly string[];
  /** The week being viewed. Omit for the tool's live week. */
  week?: number;
}): string {
  const params = new URLSearchParams();
  if (input.players && input.players.length > 0) params.set("p", input.players.join(","));
  params.set("league", input.sleeperLeagueId);
  params.set("roster", String(input.sleeperRosterId));
  if (input.week !== undefined) params.set("week", String(input.week));
  return `/tools/who-should-i-start?${params.toString()}`;
}
