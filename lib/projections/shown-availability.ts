/**
 * The availability figure a reader sees ("Share of weeks played").
 *
 * player_projection_accuracy.availability_rate leaves out the weeks a player
 * was ruled out, and the projection engines apply it, so it stays as it is.
 * shown_availability_rate (migration 0411) counts those weeks as missed and is
 * read here, for display only. A failed read, a missing column or a row not yet
 * recalculated gives no entry, and the caller shows availability_rate.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export type ShownAvailability = { rate: number; weeksRuledOut: number };

type Row = {
  player_id: string;
  scoring: string;
  shown_availability_rate: number | string | null;
  weeks_ruled_out: number | null;
};

const CHUNK = 300;

/**
 * Blended rows by player. `scoring` is one key or several in priority order,
 * matching lib/power-pulse/load.ts loadAccuracy.
 */
export async function loadShownAvailability(
  supabase: SupabaseClient<Database>,
  playerIds: readonly string[],
  scoring: string | readonly string[],
  source: string,
): Promise<Map<string, ShownAvailability>> {
  const out = new Map<string, ShownAvailability>();
  const keys = typeof scoring === "string" ? [scoring] : [...scoring];
  const chosen = new Map<string, number>();
  try {
    for (let i = 0; i < playerIds.length; i += CHUNK) {
      // Untyped until the generated types have the columns.
      const { data, error } = await (supabase as unknown as SupabaseClient)
        .from("player_projection_accuracy")
        .select("player_id, scoring, shown_availability_rate, weeks_ruled_out")
        .in("scoring", keys)
        .eq("source", source)
        .is("season", null)
        .in("player_id", playerIds.slice(i, i + CHUNK));
      if (error) throw new Error(error.message);
      for (const row of (data ?? []) as Row[]) {
        const rank = keys.indexOf(row.scoring);
        const held = chosen.get(row.player_id);
        if (held !== undefined && held <= rank) continue;
        chosen.set(row.player_id, rank);
        if (row.shown_availability_rate == null) continue;
        out.set(row.player_id, {
          rate: Number(row.shown_availability_rate),
          weeksRuledOut: Number(row.weeks_ruled_out ?? 0),
        });
      }
    }
  } catch (error) {
    console.warn("shown availability read failed", error);
    return new Map();
  }
  return out;
}
