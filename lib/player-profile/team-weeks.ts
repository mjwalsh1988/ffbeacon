/**
 * Which team a player was on, week by week. Both profile game logs (offense and
 * defense) decide it here. Pure.
 *
 * The projection feed writes no new row for a bye week, so a player who moved
 * can keep his old team's row for his new team's bye. That row is stale, and
 * the rules below drop it.
 */

type TeamRow = { week: number; team?: string | null };

export type TeamContext = {
  /** His team today. Null when he has none, or for a finished season. */
  currentTeam: string | null;
  /** True only when the schedule shows the team has no game that week. */
  hasBye: (team: string, week: number) => boolean;
};

function byWeek(rows: readonly TeamRow[], out = new Map<number, string>()): Map<number, string> {
  for (const r of rows) {
    if (r.team) out.set(r.week, r.team);
  }
  return out;
}

/** The nearest weeks on each side of one that have a team. */
function neighbors(week: number, teams: ReadonlyMap<number, string>) {
  const weeks = [...teams.keys()].sort((a, b) => a - b);
  const before = weeks.filter((w) => w < week).pop();
  const after = weeks.find((w) => w > week);
  return {
    afterWeek: after ?? null,
    before: before === undefined ? null : (teams.get(before) ?? null),
    after: after === undefined ? null : (teams.get(after) ?? null),
  };
}

/**
 * The team stored for each week. A stat row (the record of a game) wins over a
 * projection row. A projection row is stale, and left out, when the weeks on
 * both sides agree on another team, or when the team he is next seen on has no
 * game that week.
 */
export function storedTeams(
  projections: readonly TeamRow[],
  stats: readonly TeamRow[],
  context: TeamContext,
): Map<number, string> {
  const played = byWeek(stats);
  const out = byWeek(stats, byWeek(projections));
  // Bye leftovers go first, so they cannot outvote a correct row beside them.
  for (const agree of [false, true]) {
    const all = new Map(out);
    for (const [week, team] of all) {
      if (played.has(week)) continue;
      const { before, after } = neighbors(week, all);
      const next = after ?? context.currentTeam;
      const stale = agree
        ? !!before && before === after && team !== before
        : !!before && !!next && next !== team && context.hasBye(next, week);
      if (stale) out.delete(week);
    }
  }
  return out;
}

/**
 * The team he was on in a week.
 *
 * The team stored for that week comes first. Without one, the nearest earlier
 * stored week, so a trade never moves his earlier weeks to the new team, unless
 * the team he is seen on the very next week (or his team today, after the last
 * stored week) has its bye that week. His team today answers
 * only for weeks after the last stored one.
 */
export function teamForWeek(
  week: number,
  stored: ReadonlyMap<number, string>,
  context: TeamContext,
): string | null {
  const own = stored.get(week);
  if (own) return own;
  const { before, after, afterWeek } = neighbors(week, stored);
  const next = after ?? context.currentTeam;
  if (next && (afterWeek === null || afterWeek === week + 1) && context.hasBye(next, week)) {
    return next;
  }
  if (after === null && context.currentTeam) return context.currentTeam;
  return before ?? after ?? context.currentTeam;
}

/**
 * The lines over a game log for a player whose team changed. Only stat rows and
 * his team today count, and the stored data never says why, so it never claims
 * a trade.
 */
export function teamNotes(stats: readonly TeamRow[], currentTeam: string | null): string[] {
  const weeks = [...byWeek(stats)].sort((a, b) => a[0] - b[0]);
  const out: string[] = [];
  for (let i = 1; i < weeks.length; i++) {
    const [afterWeek, from] = weeks[i - 1];
    const to = weeks[i][1];
    if (from !== to) out.push(`Changed teams from ${from} to ${to} after Week ${afterWeek}.`);
  }
  const last = weeks[weeks.length - 1];
  if (last && currentTeam && last[1] !== currentTeam) {
    out.push(
      `Now listed with ${currentTeam}. The last stats on record with ${last[1]} are from Week ${last[0]}.`,
    );
  }
  return out;
}
