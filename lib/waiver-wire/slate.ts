/**
 * One week's NFL games by team, for the waiver board's opponent column.
 *
 * lib/nfl-game-environment.ts answers a failed read with an empty map and
 * lib/season-schedule.ts carries kickoffs but no opponent, so neither can say
 * "we could not read the schedule". This one can: a failed read is null and is
 * never cached.
 */

import { unstable_cache } from "next/cache";
import { CACHE_TAGS, CACHE_TTL } from "@/lib/cache-tags";
import { ODDS_SOURCE_SLUG } from "@/lib/nfl-game-environment";
import { createCachedReadClient } from "@/lib/supabase/server";
import type { WeekSlate } from "./opponent";

async function loadWeekSlate(season: number, week: number): Promise<WeekSlate> {
  // Sixteen rows at most.
  const { data, error } = await createCachedReadClient()
    .from("nfl_game_odds")
    .select("home_team, away_team")
    .eq("source", ODDS_SOURCE_SLUG)
    .eq("season", season)
    .eq("season_type", "regular")
    .eq("week", week);
  // Thrown so unstable_cache does not keep a failed read.
  if (error || !data) {
    throw new Error(`week slate read failed: ${error?.message ?? "no data"}`);
  }

  const slate: WeekSlate = {};
  for (const row of data) {
    const home = (row.home_team ?? "").trim().toUpperCase();
    const away = (row.away_team ?? "").trim().toUpperCase();
    if (!home || !away) continue;
    slate[home] ??= { opponent: away, isHome: true };
    slate[away] ??= { opponent: home, isHome: false };
  }
  return slate;
}

/** Null when the read failed. The odds sync revalidates the tag. */
export async function loadWeekSlateCached(
  season: number,
  week: number,
): Promise<WeekSlate | null> {
  try {
    return await unstable_cache(
      () => loadWeekSlate(season, week),
      ["waiver-week-slate", String(season), String(week)],
      { revalidate: CACHE_TTL.hourly, tags: [CACHE_TAGS.playerProjections] },
    )();
  } catch (error) {
    console.error("[waiver-wire] week slate read failed", error);
    return null;
  }
}
