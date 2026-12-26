/**
 * Saving the live week's board, so a past week's page can show what it was
 * (migration 0412). Chained after the roster rates rebuild in
 * /api/cron/recalculate-derived. Iterates formats and value sources, never a
 * league, and makes no Sleeper request.
 *
 * WHEN. In the 24 hours before the Wednesday its claims run
 * (lib/nfl-week.ts waiverRunMs), which is never after the week's first
 * kickoff, and the first save wins. The nightly run inside it is the Tuesday
 * one, so the players claimed are still on the board, in week 1 too, which is
 * live all preseason. A board not saved then is not saved at all, and its page
 * says there is no saved copy.
 *
 * NO GUESSES. A first save is permanent, so a failed read of the calendar or
 * of a settings row stops the run, where a page would use a default.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { liveWeekFromKickoffs, readLastKickoffByWeek, waiverRunMs } from "@/lib/nfl-week";
import { DEFAULT_FAAB_SETTINGS } from "@/lib/faab/default-settings";
import { FAAB_SETTINGS_ID, faabSettingsSchema } from "@/lib/faab/settings";
import type { FaabSettings } from "@/lib/faab/types";
import {
  DEFAULT_POWER_PULSE_SETTINGS,
  mergePowerPulseSettings,
} from "@/lib/power-pulse/default-settings";
import { POWER_PULSE_SETTINGS_ID } from "@/lib/power-pulse/settings";
import { ODDS_SOURCE_SLUG } from "@/lib/nfl-game-environment";
import {
  describeSource,
  getActiveFormats,
  getAvailableSources,
  reconcileFormatWithSource,
  resolveSourceForFormat,
  type ActiveFormatRow,
} from "@/lib/source";
import { resolveSeasonClock } from "@/lib/start-sit/clock";
import { loadBoardToSave } from "./load";
import { BOARD_SHAPE_VERSION, boardTable } from "./saved-boards";
import { MAX_NFL_WEEK } from "./types";

const WINDOW_MS = 24 * 60 * 60 * 1000;
const CONCURRENCY = 3;

/** No new board is started after this long, unless the caller allows less. */
export const START_BUDGET_MS = 120_000;

export type SaveBoardsResult = {
  week: number | null;
  saved: number;
  /** Boards not started because the run was out of time. */
  deferred: number;
  /** Boards that came out empty or without their market reads, so not saved. */
  incomplete: number;
  failed: number;
  /** "no-calendar": the read worked and no game of the season is stored yet. */
  skipped?: "no-table" | "no-season" | "no-calendar" | "outside-window";
};

/** The migration is not applied: PostgREST or Postgres does not know the table. */
function isMissingTable(error: { code?: string }): boolean {
  return error.code === "PGRST205" || error.code === "42P01";
}

/** Every (format, source) pair a waiver page can resolve to. */
async function boardPairs(supabase: SupabaseClient<Database>) {
  const [registry, formats] = await Promise.all([
    getAvailableSources(supabase),
    getActiveFormats(supabase),
  ]);
  const pairs = new Map<string, { format: ActiveFormatRow; sourceSlug: string; sourceName: string }>();
  // The default source first: it is what most readers see, so it is the last
  // thing a run short of time should leave out.
  const ordered = [...registry].sort((a, b) => Number(b.is_default) - Number(a.is_default));
  for (const source of ordered) {
    for (const asked of formats) {
      const { formatSlug } = reconcileFormatWithSource(registry, formats, source.slug, asked.slug);
      const format = formats.find((f) => f.slug === formatSlug);
      if (!format) continue;
      const sourceSlug =
        resolveSourceForFormat(registry, "rankings", format.slug, source.slug).source ??
        source.slug;
      pairs.set(`${format.id}|${sourceSlug}`, {
        format,
        sourceSlug,
        sourceName: describeSource(registry, sourceSlug),
      });
    }
  }
  // The registry and format reads answer [] when they fail.
  if (pairs.size === 0) throw new Error("no format and source pairs to save boards for");
  return pairs;
}

/**
 * Both settings rows, with the read checked. A missing row means the defaults,
 * as on the page; a failed read throws.
 */
async function readSettings(supabase: SupabaseClient<Database>) {
  const [faabRow, pulseRow] = await Promise.all([
    supabase
      .from("faab_calculator_settings")
      .select("settings")
      .eq("id", FAAB_SETTINGS_ID)
      .maybeSingle(),
    supabase
      .from("league_power_pulse_settings")
      .select("settings")
      .eq("id", POWER_PULSE_SETTINGS_ID)
      .maybeSingle(),
  ]);
  if (faabRow.error) throw new Error(`FAAB settings read failed: ${faabRow.error.message}`);
  if (pulseRow.error) {
    throw new Error(`Power Pulse settings read failed: ${pulseRow.error.message}`);
  }
  const parsed = faabSettingsSchema.safeParse(faabRow.data?.settings);
  return {
    faab: parsed.success ? (parsed.data as FaabSettings) : DEFAULT_FAAB_SETTINGS,
    pulse: pulseRow.data?.settings
      ? mergePowerPulseSettings(pulseRow.data.settings)
      : DEFAULT_POWER_PULSE_SETTINGS,
  };
}

export async function saveWaiverBoards(
  supabase: SupabaseClient<Database>,
  nowMs: number = Date.now(),
  startBudgetMs: number = START_BUDGET_MS,
): Promise<SaveBoardsResult> {
  const started = Date.now();
  const none = { week: null, saved: 0, deferred: 0, incomplete: 0, failed: 0 };
  // The page's clock falls back on a failed read, which could name last week.
  const { season } = await resolveSeasonClock(supabase);
  if (season == null) throw new Error("waiver board season could not be read");
  // A failed read throws. An empty calendar is a new season not yet loaded.
  const kickoffs = await readLastKickoffByWeek(supabase, season);
  if (kickoffs.size === 0) return { ...none, skipped: "no-calendar" };
  const week = liveWeekFromKickoffs(kickoffs, nowMs);
  if (week === null) throw new Error(`no kickoff calendar to name the live week of ${season}`);
  if (week > MAX_NFL_WEEK) return { ...none, skipped: "no-season" };

  const { data: first, error: kickoffError } = await supabase
    .from("nfl_game_odds")
    .select("kickoff_at")
    .eq("season", season)
    .eq("season_type", "regular")
    .eq("source", ODDS_SOURCE_SLUG)
    .eq("week", week)
    .not("kickoff_at", "is", null)
    .order("kickoff_at", { ascending: true })
    .limit(1);
  if (kickoffError) throw new Error(`waiver board kickoff read failed: ${kickoffError.message}`);
  const firstKickoff = first?.[0]?.kickoff_at ?? "";
  const claimsRun = waiverRunMs(firstKickoff);
  if (claimsRun === null || !(nowMs < claimsRun && nowMs >= claimsRun - WINDOW_MS)) {
    return { ...none, week, skipped: "outside-window" };
  }

  // At most one row per format and source, far under the row cap.
  const { data: held, error: heldError } = await boardTable(supabase)
    .select("format_config_id, source")
    .eq("season", season)
    .eq("week", week);
  if (heldError) {
    if (isMissingTable(heldError)) return { ...none, week, skipped: "no-table" };
    throw new Error(`saved waiver board read failed: ${heldError.message}`);
  }
  const have = new Set(
    ((held ?? []) as { format_config_id: string; source: string }[]).map(
      (row) => `${row.format_config_id}|${row.source}`,
    ),
  );

  const wanted = [...(await boardPairs(supabase))].filter(([key]) => !have.has(key));
  const settings = await readSettings(supabase);
  const result: SaveBoardsResult = { week, saved: 0, deferred: 0, incomplete: 0, failed: 0 };

  let next = 0;
  const worker = async () => {
    while (next < wanted.length) {
      const [, pair] = wanted[next];
      next += 1;
      if (Date.now() - started >= startBudgetMs) {
        result.deferred += 1;
        continue;
      }
      try {
        const board = await loadBoardToSave(
          {
            week,
            format: pair.format,
            sourceSlug: pair.sourceSlug,
            sourceName: pair.sourceName,
            settings: settings.faab,
          },
          settings.pulse,
        );
        if (!board) {
          result.incomplete += 1;
          continue;
        }
        const { error } = await boardTable(supabase).upsert(
          {
            season,
            week,
            format_config_id: pair.format.id,
            source: pair.sourceSlug,
            projection_source: board.assumptions.projectionSourceName,
            board: { ...board, shapeVersion: BOARD_SHAPE_VERSION },
          },
          { onConflict: "season,week,format_config_id,source", ignoreDuplicates: true },
        );
        if (error) throw new Error(error.message);
        result.saved += 1;
      } catch (error) {
        console.error(`[waiver-wire] board save failed for ${pair.format.slug}`, error);
        result.failed += 1;
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return result;
}
