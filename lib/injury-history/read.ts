/**
 * The injury facts for a list of players, in the InjuryInfo shape: the current
 * status, body part and start date from the same stored player object the full
 * player profile shows (sleeperMeta), plus the history level and games missed
 * per season that lib/injury-history/build.ts saved. Words are the caller's:
 * see injuryWords in lib/injury-reserve.ts.
 */

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { InjuryInfo } from "@/lib/mock-draft/types";
import { sleeperMeta } from "@/lib/player-profile";
import { fetchAllRowsInChunks } from "@/lib/supabase/fetch-all";
import { injuryLevel } from "./levels";

type Client = SupabaseClient<Database>;

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function plainDate(value: unknown): string | null {
  return text(value)?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
}

/**
 * A player gets an entry only when his stored Sleeper object was read, because the
 * current status comes from it. No entry means "not known", never healthy. A failed
 * read throws.
 */
export async function readPlayerInjuries(
  supabase: Client,
  playerIds: readonly string[],
): Promise<Map<string, InjuryInfo>> {
  const ids = [...new Set(playerIds)];
  const [players, levels, history] = await Promise.all([
    fetchAllRowsInChunks("injury current status", ids, (chunk, from, to) =>
      supabase
        .from("players")
        .select("id, sleeper:metadata->sleeper")
        .in("id", chunk)
        .order("id")
        .range(from, to),
    ),
    fetchAllRowsInChunks("injury levels", ids, (chunk, from, to) =>
      supabase
        .from("player_injury_levels")
        .select("player_id, history_level, counted_seasons, seasons_missed, limited_history")
        .in("player_id", chunk)
        .order("player_id")
        .range(from, to),
    ),
    fetchAllRowsInChunks("injury history", ids, (chunk, from, to) =>
      supabase
        .from("player_injury_history")
        .select("player_id, season, games_missed")
        .in("player_id", chunk)
        .order("player_id")
        .order("season")
        .range(from, to),
    ),
  ]);

  const currentById = new Map(
    (players as unknown as { id: string; sleeper: unknown }[]).flatMap((p) =>
      typeof p.sleeper === "object" && p.sleeper !== null
        ? [[p.id, sleeperMeta({ metadata: { sleeper: p.sleeper } as never })] as const]
        : [],
    ),
  );
  const levelById = new Map(levels.map((row) => [row.player_id, row]));

  const out = new Map<string, InjuryInfo>();
  for (const id of ids) {
    const meta = currentById.get(id);
    if (!meta) continue;
    const status = text(meta.injury_status);
    const summary = levelById.get(id);
    const seasons = history
      .filter((h) => h.player_id === id && summary?.counted_seasons.includes(h.season))
      .map((h) => ({ season: h.season, gamesMissed: h.games_missed }));
    out.set(id, {
      status,
      bodyPart: status ? text(meta.injury_body_part) : null,
      startedOn: status ? plainDate(meta.injury_start_date) : null,
      level: injuryLevel(summary?.history_level ?? null, status),
      missedBySeason: seasons.length > 0 ? seasons : null,
      seasonsMissed: summary?.seasons_missed ?? 0,
      limitedHistory: summary?.limited_history ?? true,
    });
  }
  return out;
}
