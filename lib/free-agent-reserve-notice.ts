/**
 * The sentence the Free Agent Finder puts above its results when the chosen
 * player is on a reserve list with no projection for the live week. The finder
 * is a lookup of who holds a player, so it hides nobody; this only says so.
 *
 * Its own file because lib/free-agent-finder.ts is also imported by the client
 * panel, and these reads are server only.
 *
 * A failed read is logged and leaves the sentence out. The results still show.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { isOnReserve, reserveClause } from "@/lib/injury-reserve";
import { loadHiddenReserveIds } from "@/lib/injury-reserve-load";
import { REGULAR_SEASON_WEEKS } from "@/lib/nfl-week";
import { isDefender } from "@/lib/site";
import { resolveSeasonClock } from "@/lib/start-sit/clock";

export async function loadReserveNotice(
  supabase: SupabaseClient<Database>,
  sleeperPlayerId: string,
): Promise<string | null> {
  try {
    const { data: player, error } = await supabase
      .from("players")
      .select(
        "id, full_name, first_name, last_name, position, injury_status:metadata->sleeper->>injury_status",
      )
      .eq("external_ids->>sleeper", sleeperPlayerId)
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!player || !isOnReserve(player.injury_status as string | null)) return null;
    const status = player.injury_status as string;

    const { season, currentWeek } = await resolveSeasonClock(supabase);
    // No season held, or the regular season is over: there is no week to name.
    if (season == null || currentWeek > REGULAR_SEASON_WEEKS) return null;

    const hidden = await loadHiddenReserveIds({
      supabase,
      players: [
        {
          playerId: player.id,
          injuryStatus: status,
          defender: isDefender((player.position ?? "").toUpperCase()),
        },
      ],
      season,
      week: currentWeek,
    });
    if (!hidden.has(player.id)) return null;

    const name =
      player.full_name ?? `${player.first_name ?? ""} ${player.last_name ?? ""}`.trim();
    return `${name} ${reserveClause(status)} and has no projection for week ${currentWeek}.`;
  } catch (err) {
    console.warn("[free-agent-finder] reserve notice failed:", (err as Error).message);
    return null;
  }
}
