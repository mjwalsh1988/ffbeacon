/**
 * The availability figure a reader sees ("Share of weeks played").
 *
 * player_projection_accuracy.availability_rate leaves out the weeks a player
 * was ruled out, and the projection engines apply it, so it stays as it is.
 * shown_availability_rate (migration 0411) counts those weeks as missed and is
 * read here, for display only. availability_rate is never shown in its place.
 *
 * A player with no row, or a row not yet recalculated, gets no entry: the page
 * says the figure is not available. A player whose read failed gets an entry
 * with `unread`: the page says it could not be loaded, and a caller that
 * stores what it builds must not store it.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export type ShownAvailability = {
  /** Null only when `unread` is set. */
  rate: number | null;
  weeksRuledOut?: number;
  /** The read failed, so nothing is known about this player. */
  unread?: true;
};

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
  let i = 0;
  try {
    for (; i < playerIds.length; i += CHUNK) {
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
        if (row.shown_availability_rate == null) {
          // The preferred key has no figure, so a lower key's cannot stand in.
          out.delete(row.player_id);
          continue;
        }
        out.set(row.player_id, {
          rate: Number(row.shown_availability_rate),
          weeksRuledOut: Number(row.weeks_ruled_out ?? 0),
        });
      }
    }
  } catch (error) {
    console.warn("shown availability read failed", error);
    // Earlier chunks loaded and stand. The rest are unknown.
    for (const id of playerIds.slice(i)) out.set(id, { rate: null, unread: true });
  }
  return out;
}
