import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { RELEVANCE_WINDOW_DAYS } from "@/lib/player-search";

/**
 * The one rule for which player profiles a search engine is offered: the player
 * has a ranking inside the relevance window. The sitemap, the /players
 * directory and the profile's robots tag all read it from here.
 */
export function rankedCutoffIso(now: number = Date.now()): string {
  return new Date(now - RELEVANCE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

/** True or false for "has a ranking in the window", null when the read failed. */
export async function isPlayerRanked(
  supabase: SupabaseClient<Database>,
  playerId: string,
): Promise<boolean | null> {
  const { data, error } = await supabase
    .from("rankings")
    .select("id")
    .eq("player_id", playerId)
    .gte("generated_at", rankedCutoffIso())
    .limit(1);
  if (error) {
    console.error("[players] ranking read failed", error.message);
    return null;
  }
  return (data?.length ?? 0) > 0;
}
