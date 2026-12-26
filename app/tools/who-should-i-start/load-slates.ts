/**
 * Each remaining week's NFL slate, so the Projections tab can tell a bye from a
 * week with no published projection (lib/start-sit/load.ts detectOnBye, the
 * board's own rule).
 *
 * One read for all the weeks: 18 weeks of at most 16 games is under 300 rows.
 * A failed read is an empty map, which calls no week a bye.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  ODDS_SOURCE_SLUG,
  buildEnvironmentMap,
  type GameEnvironment,
} from "@/lib/nfl-game-environment";

export type Slates = Map<number, Map<string, GameEnvironment>>;

export async function loadSlates(
  supabase: SupabaseClient<Database>,
  season: number,
  fromWeek: number,
): Promise<Slates> {
  const { data, error } = await supabase
    .from("nfl_game_odds")
    .select(
      "week, home_team, away_team, game_total, home_spread, home_implied_total, away_implied_total, kickoff_at, provider, fetched_at",
    )
    .eq("source", ODDS_SOURCE_SLUG)
    .eq("season", season)
    .eq("season_type", "regular")
    .gte("week", fromWeek);
  if (error || !data) {
    console.error("[who-should-i-start] slate read failed", error);
    return new Map();
  }

  const byWeek = new Map<number, typeof data>();
  for (const row of data) {
    const rows = byWeek.get(row.week) ?? [];
    rows.push(row);
    byWeek.set(row.week, rows);
  }
  return new Map([...byWeek].map(([week, rows]) => [week, buildEnvironmentMap(rows)]));
}
