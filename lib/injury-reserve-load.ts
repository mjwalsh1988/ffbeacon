/**
 * Which players in a list are hidden from waiver recommendations for one week.
 * The rule is in lib/injury-reserve.ts; this is its one read.
 *
 * Past the last regular season week there is no week to judge, so nobody is
 * hidden. Only players on a reserve list are looked up, so a list with none costs no
 * query. A failed read THROWS. It never reads as "no projection", so the caller
 * must not catch it into an empty set, and must not cache what it was building.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { hiddenAsReserve, isOnReserve, reserveProjectionFromRow } from "@/lib/injury-reserve";
import { REGULAR_SEASON_WEEKS } from "@/lib/nfl-week";
import { loadProjections } from "@/lib/power-pulse/load";
import { loadPowerPulseSettings } from "@/lib/power-pulse/settings";
import { resolveProjectionSourceForWindow, type AnySupabase } from "@/lib/projections/source";
import { createAdminClient } from "@/lib/supabase/server";

export async function loadHiddenReserveIds(params: {
  supabase: AnySupabase;
  players: ReadonlyArray<{
    playerId: string;
    injuryStatus: string | null | undefined;
    /** True for a defender, whose stored points columns are never read. */
    defender?: boolean;
  }>;
  season: number;
  week: number;
  /** The projection source the caller already resolved. Resolved here if absent. */
  source?: string;
}): Promise<Set<string>> {
  const { supabase, season, week } = params;
  const reserve = params.players.filter((p) => isOnReserve(p.injuryStatus));
  if (reserve.length === 0 || week > REGULAR_SEASON_WEEKS) return new Set();

  // The settings row is service role only, so it is read with the admin client.
  const source =
    params.source ??
    (await resolveProjectionSourceForWindow({
      supabase,
      season,
      fromWeek: week,
      toWeek: week,
      settings: (await loadPowerPulseSettings(createAdminClient())).beaconProjections,
    }));

  // Chunked, ordered by id, checked against an exact count, throws on failure.
  const rows = await loadProjections(
    supabase as SupabaseClient<Database>,
    [...new Set(reserve.map((p) => p.playerId))],
    season,
    week,
    week,
    source,
  );
  const byPlayer = new Map(rows.map((r) => [r.playerId, r]));

  const hidden = new Set<string>();
  for (const player of reserve) {
    const projection = reserveProjectionFromRow(byPlayer.get(player.playerId), player.defender);
    if (hiddenAsReserve(player.injuryStatus, projection)) hidden.add(player.playerId);
  }
  return hidden;
}
