/**
 * The core sync and the league row for a league page body, once per request.
 * Page bodies only, behind their refusals: generateMetadata reads the stored
 * row (lib/league-reader.ts) and never syncs.
 *
 * The sync is inside the cache on purpose. A league nobody has opened does not
 * exist in our tables until that call writes it.
 *
 * A failed request is not a missing league. "not_found" is said only when
 * Sleeper says there is no such league. Any other failure answers from the
 * stored row when there is one, and is "failed" (the retry state,
 * components/league-load-error.tsx) when there is not.
 */

import "server-only";
import { cache } from "react";
import {
  LEAGUE_CORE_COLUMNS,
  pulseLeagueCore,
  type LeaguePulseCoreResult,
} from "@/lib/league-pulse";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export const getSyncedLeague = cache(async (sleeperLeagueId: string) =>
  syncedLeagueFrom(sleeperLeagueId, await pulseLeagueCore(createAdminClient(), sleeperLeagueId)),
);

/** The same answer for a page that runs the core sync itself. */
export async function syncedLeagueFrom(sleeperLeagueId: string, pulse: LeaguePulseCoreResult) {
  if (!pulse.ok && pulse.reason === "not_found") return { status: "not_found" as const };

  let league = pulse.ok ? pulse.league : null;
  if (!league) {
    const { data, error } = await (await createClient())
      .from("leagues")
      .select(LEAGUE_CORE_COLUMNS)
      .eq("sleeper_league_id", sleeperLeagueId)
      .maybeSingle();
    if (error) {
      console.error(`[league] stored row read failed for ${sleeperLeagueId}: ${error.message}`);
      return { status: "failed" as const };
    }
    league = data;
    // A first sync that failed part way has already written the row. It holds no
    // teams yet, so it is not a stored copy to show.
    if (!pulse.ok && league && !league.last_pulsed_at) return { status: "failed" as const };
  }
  if (!league) return { status: pulse.ok ? ("not_found" as const) : ("failed" as const) };
  return { status: "ok" as const, league, cached: pulse.ok ? pulse.cached : true };
}
