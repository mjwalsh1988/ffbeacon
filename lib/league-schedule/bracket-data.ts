import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { loadLeague } from "@/lib/power-pulse/load";
import { bracketRosters } from "@/lib/power-pulse/bracket-places";
import { buildBracketView, teamsOutside, type BracketView } from "./bracket";
import type { ScheduleBoard } from "./types";

export type LeagueBrackets = {
  championship: BracketView;
  losers: BracketView;
  /** Teams in neither bracket. Empty when a bracket could not be read. */
  outside: string[];
};

/**
 * Both brackets of one league, or null when it plays no bracket.
 *
 * Call it AFTER the derived pulse has run (the schedule board read does that):
 * the brackets are captured by the sync, so a league row read earlier in the
 * request can be missing them. No Sleeper request is made here. A bracket that
 * was never stored stays null and an empty one stays [], each on its own.
 *
 * Seeds are read from the Power Pulse cache and never worked out again.
 */
export async function loadBracketData(
  admin: SupabaseClient<Database>,
  board: ScheduleBoard,
  leagueRowId: string,
): Promise<LeagueBrackets | null> {
  const [league, cache] = await Promise.all([
    loadLeague(admin, leagueRowId),
    admin
      .from("league_power_pulse_cache")
      .select("roster_id, seed:components->playoff->seed")
      .eq("league_id", leagueRowId)
      .eq("season", board.season),
  ]);
  if (!league || !league.hasPlayoffs || league.chopped || board.chopped) return null;
  // Without seeds the bracket still draws, and each seed reads as not set.
  if (cache.error) console.warn(`bracket seeds read failed: ${cache.error.message}`);

  const rosterIdByRow = new Map(board.teams.map((t) => [t.rosterRowId, t.sleeperRosterId]));
  const seeds = new Map<number, number>();
  for (const row of (cache.data ?? []) as unknown as { roster_id: string; seed: unknown }[]) {
    const rosterId = rosterIdByRow.get(row.roster_id);
    if (rosterId !== undefined && typeof row.seed === "number") seeds.set(rosterId, row.seed);
  }

  const settings = {
    status: league.status,
    playoffWeekStart: league.playoffWeekStart,
    playoffType: league.playoffType ?? 0,
    playoffRoundType: league.playoffRoundType,
    winnersCount: league.winnersBracket?.length
      ? bracketRosters(league.winnersBracket).length
      : null,
  };
  const championship = buildBracketView(
    league.winnersBracket ?? null, "winners", board, settings, seeds,
  );
  const losers = buildBracketView(league.losersBracket ?? null, "losers", board, settings, seeds);
  return { championship, losers, outside: teamsOutside(board, championship, losers) };
}
