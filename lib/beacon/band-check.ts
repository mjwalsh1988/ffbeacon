/**
 * What the value band form refuses before it saves: a band too narrow to tell
 * players apart, and a floor so high that the nightly floor stop
 * (lib/beacon/floor-guard.ts) would then save nothing at all.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { fetchAllRows } from "../supabase/fetch-all";
import { DERIVED_FORMAT_SLUGS } from "./derived-formats";
import { FLOORED_MIN_ROWS, FLOORED_SHARE_LIMIT, SKILL_POSITIONS } from "./floor-guard";

/** The narrowest live band is K and DEF on a dynasty board, 0 to 250. */
export const MIN_BAND_WIDTH = 250;

/** The positions that have value bands. */
export const BAND_POSITIONS: ReadonlySet<string> = new Set(["QB", "RB", "WR", "TE", "K", "DEF"]);
/** The top of the site's value scale. */
export const MAX_BAND_VALUE = 10_000;

export function bandShapeError(floor: number, ceiling: number): string | null {
  const onScale = (n: number) => Number.isInteger(n) && n >= 0 && n <= MAX_BAND_VALUE;
  if (!onScale(floor) || !onScale(ceiling)) {
    return `The floor and the ceiling must be whole numbers from 0 to ${MAX_BAND_VALUE}.`;
  }
  if (ceiling <= floor) return "The ceiling must be higher than the floor.";
  if (ceiling - floor < MIN_BAND_WIDTH) {
    return `The ceiling must be at least ${MIN_BAND_WIDTH} above the floor. In a narrower band, players end up with the same value.`;
  }
  return null;
}

const UNCHECKED = "The latest values could not be checked, so nothing was saved. Try again.";

/**
 * Judges the floor against the latest saved values, which is what the next
 * recompute would clamp. A copied board ignores its own band, so it is never
 * judged, and a global floor does not reach a board with its own row.
 */
export async function floorRaiseError(
  admin: SupabaseClient<Database>,
  position: string,
  formatConfigId: string | null,
  floor: number,
): Promise<string | null> {
  // The live floors are 0 and 1, which nearly nothing sits on.
  if (!SKILL_POSITIONS.has(position) || floor <= 1) return null;

  const [source, formats, overrides] = await Promise.all([
    admin
      .from("source_registry")
      .select("supported_format_slugs")
      .eq("slug", "ffbeacon")
      .maybeSingle(),
    admin.from("format_configs").select("id, slug"),
    admin.from("beacon_value_bands").select("format_config_id").eq("position", position),
  ]);
  if (source.error || formats.error || overrides.error) return UNCHECKED;

  const supported = source.data?.supported_format_slugs ?? [];
  const own = new Set((overrides.data ?? []).map((b) => b.format_config_id));
  const boards = (formats.data ?? []).filter(
    (f) =>
      supported.includes(f.slug) &&
      !DERIVED_FORMAT_SLUGS.has(f.slug) &&
      (formatConfigId === null ? !own.has(f.id) : f.id === formatConfigId),
  );

  try {
    const flagged: string[] = [];
    for (const board of boards) {
      const latest = await admin
        .from("player_value_history")
        .select("captured_at")
        .eq("source", "ffbeacon")
        .eq("format_config_id", board.id)
        .order("captured_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latest.error) return UNCHECKED;
      if (!latest.data) continue;
      const capturedAt = latest.data.captured_at;
      const rows = await fetchAllRows("ffbeacon values for a band check", (from, to) =>
        admin
          .from("player_value_history")
          .select("player_id, value")
          .eq("source", "ffbeacon")
          .eq("format_config_id", board.id)
          .eq("captured_at", capturedAt)
          .order("player_id", { ascending: true })
          .range(from, to),
      );
      const atPosition = new Set<string>();
      for (let i = 0; i < rows.length; i += 200) {
        const { data, error } = await admin
          .from("players")
          .select("id")
          .eq("position", position)
          .in(
            "id",
            rows.slice(i, i + 200).map((r) => r.player_id),
          );
        if (error) return UNCHECKED;
        for (const p of data ?? []) atPosition.add(p.id);
      }
      const group = rows.filter((r) => atPosition.has(r.player_id));
      const floored = group.filter((r) => Number(r.value) <= Math.round(floor)).length;
      if (group.length >= FLOORED_MIN_ROWS && floored / group.length > FLOORED_SHARE_LIMIT) {
        flagged.push(`${board.slug} ${position} (${floored} of ${group.length})`);
      }
    }
    if (flagged.length === 0) return null;
    return `Not saved. A floor of ${floor} would put most values at the floor in: ${flagged.join(", ")}. The nightly run would then save no values at all.`;
  } catch {
    return UNCHECKED;
  }
}
