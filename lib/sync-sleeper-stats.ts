/**
 * Sleeper current-season stats sync (library form).
 *
 * Shared by the Vercel cron endpoint (app/api/cron/sync-sleeper-stats) and the
 * CLI (scripts/sync-sleeper-stats.ts). Pulls the current week plus a configurable
 * number of prior weeks (default 1) so late stat corrections, which finalize a
 * couple of days after the games, always get refreshed.
 *
 * Off-season handling: a single GET /v1/state/nfl tells us the live season,
 * season_type, and week. When season_type is "off" (between the Super Bowl and
 * the next preseason) we exit immediately without touching the stats endpoints,
 * so the sync only does real work when Sleeper is actually generating stats.
 *
 * Stats-specific behavior: unlike the KTC / FantasyCalc value syncs, an empty
 * week is NOT an error here. Early in a game week the endpoint can legitimately
 * return nothing, so we log it and move on. A week whose REQUEST failed is a
 * different thing: the remaining weeks are still stored, and then the run
 * throws naming the weeks that did not answer. Idempotent upserts (unique on
 * player_id, week, season, season_type) mean repeated nightly refreshes simply
 * update the same rows as games complete.
 *
 * In the playoffs a run that names no week asks for all four rounds: the stats
 * endpoint answers to the round, 1 to 4, whatever week the live state reports.
 * It also asks for regular week 18, which the state leaves about a day after
 * the games, before its snap counts and corrections are in.
 *
 * A finished week in which a team's players have IDP stats and none has a
 * defensive snap count is warned about by name: that is the gap that left most
 * of 2025 week 18 out of defender totals.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { getNflState, getWeeklyStatsOrNull, type SleeperSeasonType } from "./sleeper";
import { mapStatPayloadToRow } from "./sleeper-stats-map";
import { withRetry } from "./supabase/retry";
import { PLAYOFF_ROUNDS } from "./nfl-playoff-weeks";
import { REGULAR_SEASON_WEEKS } from "./nfl-week";

type StatInsert = Database["public"]["Tables"]["player_stats"]["Insert"];
type StatMetadata = Database["public"]["Tables"]["player_stats"]["Row"]["metadata"];

const UPSERT_BATCH_SIZE = 500;
const VALID_SEASON_TYPES: SleeperSeasonType[] = ["pre", "regular", "post"];

/**
 * Build the Sleeper-id -> players.id map once. Shared with the historical
 * backfill so both paths match players identically. Paginated past PostgREST's
 * 1000-row default.
 */
export async function loadSleeperIdMap(
  supabase: SupabaseClient<Database>,
): Promise<Map<string, string>> {
  const idBySleeper = new Map<string, string>();
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const pageFrom = from;
    const { data, error } = await withRetry(
      async () =>
        await supabase
          .from("players")
          .select("id, external_ids")
          // Ordered: an unordered .range() can repeat and skip rows across pages.
          .order("id", { ascending: true })
          .range(pageFrom, pageFrom + PAGE - 1),
      { label: `players page ${pageFrom}` },
    );
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const p of data) {
      const sleeperId = (p.external_ids as { sleeper?: string } | null)?.sleeper;
      if (sleeperId) idBySleeper.set(sleeperId, p.id);
    }
    if (data.length < PAGE) break;
  }
  return idBySleeper;
}

/**
 * Teams whose entries carry IDP stats but not one defensive snap count, sorted.
 * Pure; exported for the tests.
 */
export function teamsMissingDefSnaps(entries: ReadonlyArray<{ payload: unknown }>): string[] {
  const withStats = new Set<string>();
  const withSnaps = new Set<string>();
  for (const { payload } of entries) {
    const row = payload as { team?: unknown; stats?: Record<string, unknown> | null } | null;
    if (!row || typeof row.team !== "string" || !row.stats) continue;
    if (row.stats.def_snp !== undefined && row.stats.def_snp !== null) withSnaps.add(row.team);
    if (Object.keys(row.stats).some((k) => k.startsWith("idp_"))) withStats.add(row.team);
  }
  return [...withStats].filter((team) => !withSnaps.has(team)).sort();
}

export type SleeperStatsSyncOptions = {
  season?: number;
  seasonType?: SleeperSeasonType;
  week?: number;
  /** How many prior weeks to also refresh. Default 1 (current + last week). */
  lookbackWeeks?: number;
};

export type SleeperStatsSyncResult = {
  ok: boolean;
  skipped: boolean;
  reason?: string;
  season: number | null;
  seasonType: SleeperSeasonType | null;
  weeks: number[];
  perWeek: Array<{ week: number; entries: number; matched: number; teamsMissingSnaps: string[] }>;
  totalRows: number;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
};

export async function runSleeperStatsSync(
  supabase: SupabaseClient<Database>,
  opts: SleeperStatsSyncOptions = {},
): Promise<SleeperStatsSyncResult> {
  const started = Date.now();
  const startedAt = new Date(started).toISOString();
  const lookback = opts.lookbackWeeks ?? 1;

  const skipResult = (
    reason: string,
    season: number | null,
  ): SleeperStatsSyncResult => {
    const finished = Date.now();
    return {
      ok: true,
      skipped: true,
      reason,
      season,
      seasonType: null,
      weeks: [],
      perWeek: [],
      totalRows: 0,
      startedAt,
      finishedAt: new Date(finished).toISOString(),
      durationMs: finished - started,
    };
  };

  // Resolve season / season_type / week from explicit opts or live state.
  let season = opts.season ?? null;
  let seasonTypeRaw: string | null = opts.seasonType ?? null;
  let week = opts.week ?? null;

  if (season === null || seasonTypeRaw === null || week === null) {
    const state = await getNflState();
    if (!state) {
      throw new Error("runSleeperStatsSync: could not fetch Sleeper NFL state.");
    }
    season = season ?? Number.parseInt(state.season, 10);
    seasonTypeRaw = seasonTypeRaw ?? state.season_type;
    week = week ?? state.week;
  }

  // Off-season (or any non-stat phase): exit before hitting stats endpoints.
  if (!VALID_SEASON_TYPES.includes(seasonTypeRaw as SleeperSeasonType)) {
    return skipResult(`offseason (season_type=${seasonTypeRaw})`, season);
  }
  const seasonType = seasonTypeRaw as SleeperSeasonType;

  // Each fetch names its own season type: a playoff run also reads week 18.
  const targets: Array<{ type: SleeperSeasonType; week: number }> = [];
  if (seasonType === "post" && opts.week === undefined) {
    // Latest round first. A round not yet played answers empty and writes nothing.
    for (let r = PLAYOFF_ROUNDS; r >= 1; r--) targets.push({ type: "post", week: r });
    targets.push({ type: "regular", week: REGULAR_SEASON_WEEKS });
  } else {
    // Current week + `lookback` prior weeks, floored at 1, deduped.
    for (let i = 0; i <= lookback; i++) {
      const w = week - i;
      if (w >= 1 && !targets.some((t) => t.week === w)) targets.push({ type: seasonType, week: w });
    }
  }
  const weeks = targets.map((t) => t.week);
  if (targets.length === 0) {
    return skipResult(`no playable week yet (state week=${week})`, season);
  }

  const idBySleeper = await loadSleeperIdMap(supabase);
  const now = new Date().toISOString();
  const perWeek: SleeperStatsSyncResult["perWeek"] = [];
  let totalRows = 0;

  const failedWeeks: string[] = [];
  let laterRoundPlayed = false;

  for (const { type, week: w } of targets) {
    const entries = await getWeeklyStatsOrNull(type, season, w);
    if (entries === null) {
      // The request failed. That is not an empty week, and reporting it as one
      // would mark a run that stored nothing as a success. The other weeks
      // still go in; the run fails once they have.
      failedWeeks.push(type === seasonType ? String(w) : `${type} ${w}`);
      console.warn(`  ${season} ${type} wk${w}: Sleeper did not answer`);
      continue;
    }
    const rows: StatInsert[] = [];
    for (const { sleeperId, payload } of entries) {
      const playerId = idBySleeper.get(sleeperId);
      if (!playerId) continue;
      const mapped = mapStatPayloadToRow(payload as Record<string, unknown>);
      rows.push({
        player_id: playerId,
        week: w,
        season,
        season_type: type,
        metadata: payload as StatMetadata,
        updated_at: now,
        ...mapped,
      } as StatInsert);
    }

    for (let i = 0; i < rows.length; i += UPSERT_BATCH_SIZE) {
      const chunk = rows.slice(i, i + UPSERT_BATCH_SIZE);
      await withRetry(
        async () => {
          const { error } = await supabase
            .from("player_stats")
            .upsert(chunk, {
              onConflict: "player_id,week,season,season_type",
              ignoreDuplicates: false,
            });
          if (error) throw error;
        },
        { label: `player_stats upsert ${season} ${type} wk${w}` },
      );
    }

    totalRows += rows.length;
    // Only a finished week: a game just played may not have its counts yet.
    // Preseason feeds are routinely without them. Playoff weeks run from the
    // last round to the first, so a round is finished once a later one has
    // entries, whatever week the live state reports. Week 18 read from the
    // playoffs is over.
    const finishedWeek = type !== seasonType || (type === "post" ? laterRoundPlayed : w < week);
    if (entries.length > 0) laterRoundPlayed = true;
    const teamsMissingSnaps =
      type !== "pre" && finishedWeek ? teamsMissingDefSnaps(entries) : [];
    if (teamsMissingSnaps.length > 0) {
      console.warn(
        `  ${season} ${type} wk${w}: no defensive snap counts for ${teamsMissingSnaps.length} team(s): ${teamsMissingSnaps.join(", ")}`,
      );
    }
    perWeek.push({ week: w, entries: entries.length, matched: rows.length, teamsMissingSnaps });
    console.log(
      `  ${season} ${type} wk${w}: ${entries.length} entries, ${rows.length} matched rows upserted`,
    );
  }

  if (failedWeeks.length > 0) {
    throw new Error(
      `runSleeperStatsSync: Sleeper did not answer for ${season} ${seasonType} week(s) ${failedWeeks.join(", ")} (${totalRows} rows stored for the other weeks)`,
    );
  }

  const finished = Date.now();
  return {
    ok: true,
    skipped: false,
    season,
    seasonType,
    weeks,
    perWeek,
    totalRows,
    startedAt,
    finishedAt: new Date(finished).toISOString(),
    durationMs: finished - started,
  };
}
