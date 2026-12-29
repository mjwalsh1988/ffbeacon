/**
 * Which weeks have every stat line in, and so which projected weeks a player
 * missed.
 *
 * WHY THIS EXISTS. The stats feed sends no row at all for most players who are
 * inactive on game day. A projected week with no stat row is therefore either a
 * game he sat out or a week whose stats are not in yet, and the row alone
 * cannot say which. Both readers of that question use this module: the nightly
 * grading (lib/calculate-projection-accuracy.ts) and the per-week list on the
 * Start/Sit page (lib/breakdown/load-extras.ts).
 *
 * WHEN A WEEK IS SETTLED. It is before the live week, and every team on its
 * schedule has a team defense stat row with a game played. The calendar alone
 * is not enough: a week ends at midnight Eastern and its last stats arrive
 * hours later. A defense always gets a row, so its row says that its team's
 * game is in. Checked 2026-12-29: true of every 2026 week from 1 to 16.
 *
 * A season that is over needs no such check, and the defenses with a row are the
 * teams that played.
 *
 * WHAT COUNTS AS A MISS. The week is settled, the team he was projected for
 * played in it, he has no stat row for it, and he has a stat row for some other
 * week of the season. The last part leaves out players who were never on an
 * active roster: the feed goes on projecting a few of them all year (a kicker
 * at 0.2 points in 13 weeks of 2026), and those are not games he sat out. No
 * week before RULED_OUT_FROM_SEASON counts, and callers check that.
 *
 * A failed read throws. It must never pass for a settled week or an empty one.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { actualKey, type ActualRow, type ProjectedWeek } from "./finished-projection-weeks";
import { ODDS_SOURCE_SLUG } from "./nfl-game-environment";
import { fetchAllRows } from "./supabase/fetch-all";

/**
 * The first season whose projection rows were stored as the weeks happened.
 * Earlier seasons were backfilled, so a row's 'out' mark is the player's injury
 * status on the day of the backfill and its team can be one he joined later.
 * Neither can say that he missed that week, so neither is counted. A hand
 * refill of past weeks from 2026 on would write the same fault into them, and
 * this limit would not catch it.
 */
export const RULED_OUT_FROM_SEASON = 2026;

/** Settled weeks only, each with the teams that played in it. */
export type SettledWeeks = ReadonlyMap<number, ReadonlySet<string>>;

const teamCode = (team: string | null | undefined): string => (team ?? "").trim().toUpperCase();

export function settledWeeks(params: {
  /** Team defenses with a game played, one entry per team and week. */
  defenses: ReadonlyArray<{ week: number; team: string | null }>;
  /** The season's schedule. Not read when the season is over. */
  games: ReadonlyArray<{ week: number; home_team: string; away_team: string }>;
  /** The live week, or null when the season is over. */
  liveWeek: number | null;
}): SettledWeeks {
  const played = new Map<number, Set<string>>();
  for (const { week, team } of params.defenses) {
    const code = teamCode(team);
    if (!code) continue;
    const teams = played.get(week) ?? new Set<string>();
    teams.add(code);
    played.set(week, teams);
  }
  const { liveWeek } = params;
  if (liveWeek === null) return played;

  const scheduled = new Map<number, Set<string>>();
  for (const game of params.games) {
    const teams = scheduled.get(game.week) ?? new Set<string>();
    teams.add(teamCode(game.home_team));
    teams.add(teamCode(game.away_team));
    scheduled.set(game.week, teams);
  }
  const out = new Map<number, Set<string>>();
  for (const [week, teams] of scheduled) {
    const reported = played.get(week);
    if (week >= liveWeek || !reported) continue;
    if ([...teams].every((team) => reported.has(team))) out.set(week, reported);
  }
  return out;
}

/** The settled weeks of one regular season. Throws when a read fails, without retrying: a page waits on it. */
export async function loadSettledWeeks(
  supabase: SupabaseClient<Database>,
  season: number,
  liveWeek: number | null,
): Promise<SettledWeeks> {
  const read = <T>(label: string, page: Parameters<typeof fetchAllRows<T>>[1]) =>
    fetchAllRows<T>(`${label} ${season}`, page);

  const teams = await read<{ id: string; team: string | null }>("team defenses", (from, to) =>
    supabase
      .from("players")
      .select("id, team")
      .eq("position", "DEF")
      .order("id", { ascending: true })
      .range(from, to),
  );
  const teamById = new Map(teams.map((t) => [t.id, t.team]));

  const [stats, games] = await Promise.all([
    teamById.size === 0
      ? []
      : read<{ player_id: string | null; week: number }>("team defense stats", (from, to) =>
          supabase
            .from("player_stats")
            .select("player_id, week")
            .in("player_id", [...teamById.keys()])
            .eq("season", season)
            .eq("season_type", "regular")
            .gt("gp", 0)
            .order("id", { ascending: true })
            .range(from, to),
        ),
    liveWeek === null
      ? []
      : read<{ week: number; home_team: string; away_team: string }>("season games", (from, to) =>
          supabase
            .from("nfl_game_odds")
            .select("week, home_team, away_team")
            .eq("season", season)
            .eq("season_type", "regular")
            .eq("source", ODDS_SOURCE_SLUG)
            .order("id", { ascending: true })
            .range(from, to),
        ),
  ]);

  return settledWeeks({
    defenses: stats.map((s) => ({
      week: Number(s.week),
      team: s.player_id ? (teamById.get(s.player_id) ?? null) : null,
    })),
    games: games.map((g) => ({ ...g, week: Number(g.week) })),
    liveWeek,
  });
}

/** True when `team` played in `week` and every stat line of that week is in. */
export function teamWeekIsSettled(
  settled: SettledWeeks | null,
  week: number,
  team: string | null | undefined,
): boolean {
  return settled?.get(week)?.has(teamCode(team)) ?? false;
}

/**
 * One season's projected weeks that may have been missed: points projected, no
 * stat row, and a stat row in another week. Settled or not is not asked here.
 */
export function projectedWeeksWithoutStats(
  projected: readonly ProjectedWeek[],
  actuals: readonly ActualRow[],
): ProjectedWeek[] {
  const seen = new Set(actuals.map((a) => a.playerId));
  const graded = new Set(actuals.map((a) => actualKey(a.playerId, a.season, a.week)));
  return projected.filter(
    (p) =>
      seen.has(p.playerId) &&
      !graded.has(actualKey(p.playerId, p.season, p.week)) &&
      [p.ppr, p.halfPpr, p.std, p.idp123].some((points) => points !== null && points > 0),
  );
}

/**
 * A stat row with no game played for each of those weeks that is settled, so a
 * missed week is graded the same whether the feed sent a row for it or not.
 */
export function missedWeekActuals(
  withoutStats: readonly ProjectedWeek[],
  settled: SettledWeeks,
): ActualRow[] {
  const out = new Map<string, ActualRow>();
  for (const { playerId, season, week, team } of withoutStats) {
    if (!teamWeekIsSettled(settled, week, team)) continue;
    // Two sources can project the same week. It is one missed game.
    out.set(actualKey(playerId, season, week), {
      playerId,
      season,
      week,
      gp: 0,
      ppr: null,
      halfPpr: null,
      std: null,
      idp123: null,
    });
  }
  return [...out.values()];
}
