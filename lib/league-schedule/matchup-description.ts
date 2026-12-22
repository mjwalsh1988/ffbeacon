/**
 * The share and search description of one matchup page. Pure.
 *
 * A chopped team has no lineup, so a pairing with one must not promise two.
 */

type Side = {
  name: string;
  /** The week this team was chopped, when that is before the page's week. */
  outWeek: number | null;
};

export function matchupDescription({
  week,
  leagueName,
  home,
  away,
}: {
  week: number;
  leagueName: string;
  home: Side;
  away: Side | null;
}): string {
  if (away === null) {
    return home.outWeek === null
      ? `Week ${week} of ${leagueName}. ${home.name} has no opponent this week, so this is the lineup as set.`
      : `Week ${week} of ${leagueName}. ${home.name} was chopped in week ${home.outWeek}, so there is no lineup.`;
  }
  if (home.outWeek !== null && away.outWeek !== null) {
    return `Week ${week} of ${leagueName}. ${home.name} and ${away.name} were both chopped before this week, so there is no lineup to compare.`;
  }
  const out = home.outWeek !== null ? home : away.outWeek !== null ? away : null;
  if (out !== null) {
    const alive = out === home ? away : home;
    return `Week ${week} of ${leagueName}. One starting lineup, for ${alive.name}. ${out.name} was chopped in week ${out.outWeek}.`;
  }
  return `Both starting lineups for week ${week} of ${leagueName}, with projections, reliability, and the points sitting on each bench.`;
}
