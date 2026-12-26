/**
 * The newest stored price of every draft pick from one source.
 *
 * The values job used to download the whole price history of every pick each
 * night and keep the first row of each. The database now picks those rows out
 * (migration 0428, latest_draft_pick_values), so the job reads one row a pick.
 *
 * There is no age limit, on purpose: a used pick keeps its last price, because
 * trades that included it are graded on it. picksNoLongerListed names the picks
 * the source has stopped listing, so an old price is reported and not hidden.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import { formatEasternDate } from "@/lib/datetime";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { withRetry } from "@/lib/supabase/retry";

export type LatestPick = {
  season: number;
  round: number;
  pick_position: string;
  format_config_id: string;
  value: number;
  metadata: Json;
  captured_at: string;
};

const COLUMNS = "season, round, pick_position, format_config_id, value, metadata, captured_at";

/** Null when the database has no such function yet. Any other failure throws. */
export async function loadLatestPicks(
  supabase: SupabaseClient<Database>,
  source: string,
  formatIds: string[],
): Promise<LatestPick[] | null> {
  let missingFunction = false;
  try {
    return await withRetry(
      () =>
        fetchAllRows<LatestPick>("newest draft pick prices", async (from, to) => {
          // The function is not in the generated types until they are rebuilt.
          const { data, error } = await (supabase as unknown as SupabaseClient)
            .rpc("latest_draft_pick_values", { p_source: source, p_format_ids: formatIds })
            .select(COLUMNS)
            .order("season", { ascending: true })
            .order("round", { ascending: true })
            .order("pick_position", { ascending: true })
            .order("format_config_id", { ascending: true })
            .range(from, to);
          missingFunction = error?.code === "PGRST202" || error?.code === "42883";
          return { data: data as LatestPick[] | null, error };
        }),
      { label: "newest draft pick prices" },
    );
  } catch (err) {
    if (!missingFunction) throw err;
    console.warn("latest_draft_pick_values is missing (migration 0428); reading the pick history");
    return null;
  }
}

/** The newest row of each pick, from a history sorted newest first. */
export function newestOfEachPick(history: readonly LatestPick[]): LatestPick[] {
  const latest = new Map<string, LatestPick>();
  for (const p of history) {
    const key = `${p.season}|${p.round}|${p.pick_position}|${p.format_config_id}`;
    if (!latest.has(key)) latest.set(key, p);
  }
  return [...latest.values()];
}

/**
 * One line for each season with picks missing from the newest price list of
 * their own format. When the whole source is down every pick still shares that
 * newest list, so nothing is named: the source's own sync reports the outage.
 */
export function picksNoLongerListed(
  picks: ReadonlyArray<Pick<LatestPick, "season" | "format_config_id" | "captured_at">>,
): string[] {
  const newest = new Map<string, number>();
  for (const p of picks) {
    const at = Date.parse(p.captured_at);
    newest.set(p.format_config_id, Math.max(at, newest.get(p.format_config_id) ?? at));
  }
  const bySeason = new Map<number, { count: number; last: number }>();
  for (const p of picks) {
    const at = Date.parse(p.captured_at);
    if (at === newest.get(p.format_config_id)) continue;
    const entry = bySeason.get(p.season) ?? { count: 0, last: at };
    entry.count += 1;
    entry.last = Math.max(entry.last, at);
    bySeason.set(p.season, entry);
  }
  return [...bySeason]
    .sort(([a], [b]) => a - b)
    .map(
      ([season, { count, last }]) =>
        `${season} (${count} ${count === 1 ? "price" : "prices"}, last listed ${formatEasternDate(new Date(last).toISOString())})`,
    );
}
