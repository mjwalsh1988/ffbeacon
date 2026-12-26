/**
 * When a week's NFL games are being played, for the Power Pulse cache life.
 *
 * A row scored while a game is going is a snapshot of a half-played week, so it
 * is kept for much less time than one scored on a Wednesday.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { GAME_LENGTH_MS } from "@/lib/league-schedule/win-chance";
import { memoTtl } from "@/lib/memo-ttl";

/** Whether a game is going at `atMs`, from the week's kickoffs. */
export function gameInProgress(kickoffs: readonly number[], atMs: number): boolean {
  return kickoffs.some((at) => at <= atMs && atMs < at + GAME_LENGTH_MS);
}

/**
 * The week's kickoffs in epoch ms, the same rows loadLiveWeek reads. The same
 * for every league, so it is held for five minutes. Null when the read failed,
 * which is not the same as a week with no games: the caller then keeps the
 * ordinary cache life.
 */
export async function loadWeekKickoffs(
  supabase: SupabaseClient<Database>,
  season: number,
  week: number,
): Promise<number[] | null> {
  try {
    return await memoTtl(`power-pulse:kickoffs:${season}:${week}`, 5 * 60_000, async () => {
      const { data, error } = await supabase
        .from("nfl_game_odds")
        .select("kickoff_at")
        .eq("season", season)
        .eq("season_type", "regular")
        .eq("week", week);
      if (error) throw new Error(error.message);
      return (data ?? [])
        .map((g) => (g.kickoff_at ? Date.parse(g.kickoff_at) : NaN))
        .filter((at) => Number.isFinite(at));
    });
  } catch (err) {
    console.warn(
      `[power-pulse] kickoff read failed for ${season} week ${week}:`,
      err instanceof Error ? err.message : err,
    );
    return null;
  }
}
