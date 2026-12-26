import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { pulseLeagueDerived } from "@/lib/league-pulse";

/**
 * Run the derived half of a sync once the response has been sent, for a page
 * that syncs a league's core rows and draws nothing from the derived half
 * (Draft, Waivers, Personal Team Review). Call it only when the core was not
 * cached: without it the league reads as fresh with its transactions and
 * playoff brackets an hour behind.
 */
export function deriveLeagueAfterResponse(leagueRowId: string): void {
  after(async () => {
    try {
      await pulseLeagueDerived(createAdminClient(), leagueRowId, {
        resynced: true,
        // No page here draws the curve, and computing it is the slow part.
        includePositionalWar: false,
      });
    } catch (err) {
      console.warn(
        `[league-derive-after] derived pass failed for ${leagueRowId}:`,
        (err as Error).message,
      );
    }
  });
}
