/**
 * The read behind "Mock This League": one stored league row, and the one value
 * format the league pages use for it. It never asks Sleeper and never starts a
 * sync, because the button is only on a page of a league that is already stored.
 *
 * "failed" is a read that did not answer, and is kept apart from "not_found".
 * Nothing here is cached.
 */

import "server-only";
import type { SleeperLeague } from "@/lib/sleeper";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { deriveKeeperStyle } from "@/lib/sleeper-to-format";
import { cleanPublicName } from "@/lib/public-name";
import { createClient } from "@/lib/supabase/server";
import { isLeagueId, type LeagueFacts, type LeagueProblem } from "../league-setup";
import { claimSlot } from "./limits";

export type LeagueSetupRead =
  | { ok: true; league: LeagueFacts; resolvedFormatSlug: string | null }
  | { ok: false; problem: LeagueProblem };

/** `leagueId` is untrusted. The slot is claimed before the league is looked up. */
export async function readLeagueForSetup(userId: string, leagueId: unknown): Promise<LeagueSetupRead> {
  if (!isLeagueId(leagueId)) return { ok: false, problem: { code: "not_found" } };
  const failed: LeagueSetupRead = { ok: false, problem: { code: "failed", leagueId } };
  try {
    if (await claimSlot("read", userId)) return failed;
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("leagues")
      .select("name, total_rosters, roster_positions, scoring_settings, metadata")
      .eq("sleeper_league_id", leagueId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { ok: false, problem: { code: "not_found" } };
    const stored = data.metadata as unknown as SleeperLeague | null;
    // Keeper, redraft and chopped leagues are not dynasty (Sleeper type 2).
    if (!stored || deriveKeeperStyle(stored) !== "dynasty") {
      return { ok: false, problem: { code: "not_dynasty", leagueName: cleanPublicName(data.name) || "your league" } };
    }
    // FF Beacon values, because every mock draft is priced on them (pool-loader.ts).
    const context = await resolveLeagueContext(supabase, stored, FFBEACON_SOURCE_SLUG);
    return {
      ok: true,
      league: {
        name: data.name,
        totalRosters: data.total_rosters,
        rosterPositions: data.roster_positions,
        scoringSettings: data.scoring_settings,
        settings: stored.settings,
      },
      resolvedFormatSlug: context.formatSlug,
    };
  } catch (error) {
    console.error("[mock draft] league not read for the setup form", error);
    return failed;
  }
}
