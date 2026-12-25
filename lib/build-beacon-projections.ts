/**
 * Build the FF Beacon projections and store them.
 *
 * The I/O half. Every judgment lives in lib/projections/, which is pure and
 * unit tested; this file only loads, joins, and writes.
 *
 * WHAT IT LOADS
 *   player_stats                usage and efficiency history, this season plus
 *                               the two completed before it
 *   player_weekly_projections   Sleeper's rows for the window, which are both
 *                               the blend partner and the list of weeks that
 *                               exist at all
 *   nfl_game_odds               the published total and spread, as game
 *                               environment
 *   players                     position, team, and the Sleeper id the stored
 *                               row is keyed on
 *
 * WHAT IT WRITES
 *   player_weekly_projections rows with source = 'ffbeacon', in exactly the
 *   same shape as Sleeper's. Same component stat line vocabulary, same
 *   availability taxonomy, same unique key. Every existing reader, every
 *   rescoring path and every league's custom scoring works on them unchanged,
 *   which is the whole reason the schema needed no new table.
 *
 * WHY THE WINDOW IS THE REMAINING SEASON
 *
 * Past weeks have been played. Their projections are a historical record that
 * lib/calculate-projection-accuracy.ts grades, and rewriting one would delete
 * the evidence rather than correct it. A run that picks its own weeks only
 * ever touches the first unplayed week forward, and writes nothing once the
 * season is over (lib/projection-run-window.ts). Inside the live week, and on
 * every run including one by hand, a player whose game has kicked off keeps his
 * stored row: his result is among the stats the model reads. One we hold no row
 * for is added with no figure.
 *
 * FAILURE POSTURE
 *
 * The builder writes nothing when it has nothing to say. No Sleeper rows for
 * the window means no output at all rather than an empty source, because a
 * source that exists but covers nothing would be selected by
 * resolveProjectionSource and then answer every question with silence. That is
 * strictly worse than not existing.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "./database.types";
import {
  currentNflSeason,
  getNflState,
} from "./sleeper";
import { firstUnplayedWeek, resolveDefaultStartWeek } from "./projection-run-window";
import { withRetry } from "./supabase/retry";
import {
  DEFAULT_POWER_PULSE_SETTINGS,
  mergePowerPulseSettings,
} from "./power-pulse/default-settings";
import type { ProjectionSettings } from "./projections/default-settings";
import {
  computeBeaconProjections,
  type EngineSubject,
  type SleeperProjectionRow,
} from "./projections/engine";
import { BEACON_SOURCE, SLEEPER_SOURCE } from "./projections/source-constants";
import type { PlayerStatRow } from "./projections/usage";
import {
  isProjectablePosition,
  PROJECTABLE_POSITIONS,
  type GameEnvironment,
  type ProjectionPosition,
  type StatLine,
} from "./projections/types";

type ServiceClient = SupabaseClient<Database>;
type ProjectionInsert = Database["public"]["Tables"]["player_weekly_projections"]["Insert"];

const PAGE = 1000;
const UPSERT_BATCH_SIZE = 500;
const DELETE_CHUNK = 200;

/** Last week of the NFL regular season. */
const LAST_WEEK = 18;

/**
 * How many seasons of history the usage model reads, the live one included.
 *
 * Three: this season plus the two completed before it. The recency ladder
 * already discounts a two-season-old game to a fifth of a current one, so a
 * fourth season would add load without moving a number. It is also the same
 * depth nfl_defense_vs_position uses, which keeps the two models reading the
 * same slice of history.
 *
 * A consequence worth knowing when editing the admin settings: the ladder's
 * `usage.seasonWeights.olderSeasons` rung (three or more seasons back) is never
 * reached at this depth. Raising HISTORY_SEASONS to 4 is what would put it in
 * play.
 */
const HISTORY_SEASONS = 3;

export type BeaconProjectionsResult = {
  ok: boolean;
  skipped: boolean;
  reason?: string;
  season: number;
  fromWeek: number;
  toWeek: number;
  /** Rows written with source = 'ffbeacon'. */
  rowsWritten: number;
  /** Rows where our own model actually produced the number. */
  modeled: number;
  /** Rows copied through from Sleeper, by why. */
  mirrored: Record<string, number>;
  /** Sleeper rows the window contained. */
  sleeperRows: number;
  statRows: number;
  oddsRows: number;
  subjects: number;
  modelVersion: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  /**
   * Player-weeks whose game had kicked off, so nothing stored was written over.
   * Includes any newly filled with no figure because we held no row.
   */
  keptStarted: number;
  /** Player-weeks the engine produced but could not write, for want of a sleeper_player_id. See the write loop below. */
  droppedNoSleeperId: number;
  /**
   * Wall-clock ms spent in each named phase (sleeperLoad, subjects, stats,
   * environment, compute, upsert, clearStale), logged once at the end and
   * returned so the cron ledger records it. The build runs against a 300
   * second cron ceiling at 135 seconds; this is how a slow run gets diagnosed
   * without guessing which phase owns the time.
   */
  phaseTimings: Record<string, number>;
};

export type BeaconProjectionsOptions = {
  season?: number;
  fromWeek?: number;
  toWeek?: number;
};

export async function runBuildBeaconProjections(
  supabase: ServiceClient,
  opts: BeaconProjectionsOptions = {},
): Promise<BeaconProjectionsResult> {
  const started = Date.now();
  const startedAt = new Date(started).toISOString();
  const timings: Record<string, number> = {};
  const timed = async <T>(label: string, fn: () => Promise<T>): Promise<T> => {
    const t0 = Date.now();
    const out = await fn();
    timings[label] = Date.now() - t0;
    return out;
  };

  const settings = await loadProjectionSettings(supabase);

  let season = opts.season ?? null;
  let fromWeek = opts.fromWeek ?? null;
  // A run given no week picks its own, so it may never reach a played week
  // (lib/projection-run-window.ts), with or without a season.
  let skipReason: string | null = null;
  // The first week not yet played. Null means we cannot say, and then nothing
  // is cleared. A default run starts there; a hand run works it out below.
  let firstUnplayed: number | null = null;
  const isDefaultRun = fromWeek === null;
  if (season === null || fromWeek === null) {
    const state = await getNflState();
    if (season === null) {
      const fromState = Number(state?.league_season ?? state?.season);
      season =
        Number.isFinite(fromState) && fromState > 2000
          ? fromState
          : Number(currentNflSeason());
    }
    if (fromWeek === null) {
      const start = await resolveDefaultStartWeek(supabase, season, state);
      if (start.skip) {
        skipReason = start.reason;
        fromWeek = LAST_WEEK + 1;
      } else {
        fromWeek = start.fromWeek;
        firstUnplayed = start.fromWeek;
      }
    }
  }
  const toWeek = opts.toWeek ?? LAST_WEEK;

  const finish = (
    partial: Pick<
      BeaconProjectionsResult,
      | "skipped"
      | "reason"
      | "rowsWritten"
      | "modeled"
      | "mirrored"
      | "sleeperRows"
      | "statRows"
      | "oddsRows"
      | "subjects"
      | "droppedNoSleeperId"
      | "keptStarted"
    >,
  ): BeaconProjectionsResult => {
    const finished = Date.now();
    return {
      ok: true,
      season: season as number,
      fromWeek: fromWeek as number,
      toWeek,
      modelVersion: settings.modelVersion,
      startedAt,
      finishedAt: new Date(finished).toISOString(),
      durationMs: finished - started,
      // A shallow copy taken at return time, so a caller cannot mutate the
      // closure's own timings object through the returned result.
      phaseTimings: { ...timings },
      ...partial,
    };
  };

  const empty = {
    rowsWritten: 0,
    modeled: 0,
    mirrored: {},
    sleeperRows: 0,
    statRows: 0,
    oddsRows: 0,
    subjects: 0,
    droppedNoSleeperId: 0,
    keptStarted: 0,
  };

  if (skipReason !== null || (fromWeek as number) > toWeek) {
    return finish({
      skipped: true,
      reason: skipReason ?? `no weeks to build (fromWeek=${fromWeek} > toWeek=${toWeek})`,
      ...empty,
    });
  }

  const sleeperRows = await timed("sleeperLoad", () =>
    loadSleeperProjections(supabase, season as number, fromWeek as number, toWeek),
  );
  if (sleeperRows.length === 0) {
    // Nothing to mirror and nothing to blend against. Writing an empty
    // ffbeacon source would be worse than writing none: resolveProjectionSource
    // would select it and every reader would then see a season with no weeks.
    return finish({
      skipped: true,
      reason: `no sleeper projections stored for ${season} weeks ${fromWeek} to ${toWeek}`,
      ...empty,
    });
  }

  const playerIds = Array.from(
    new Set(sleeperRows.map((r) => r.playerId).filter((id): id is string => !!id)),
  );
  const subjects = await timed("subjects", () => loadSubjects(supabase, playerIds));
  const historySeasons = historyWindow(season as number);
  const stats = await timed("stats", () => loadStats(supabase, historySeasons, playerIds));
  const { environment, kickoffs } = await timed("environment", () =>
    loadEnvironment(supabase, season as number, fromWeek as number, toWeek),
  );
  if (!isDefaultRun) {
    firstUnplayed = await firstUnplayedWeek(supabase, season as number, await getNflState());
  }

  const latestWeek = latestStatWeek(stats, season as number);

  const computeStart = Date.now();
  const sleeperByPlayerWeek = indexByPlayerWeek(sleeperRows);
  const result = computeBeaconProjections({
    season: season as number,
    currentSeason: season as number,
    latestWeek,
    stats,
    subjects,
    sleeper: sleeperByPlayerWeek,
    environment,
    settings,
  });
  timings.compute = Date.now() - computeStart;

  const nowIso = new Date().toISOString();
  const inserts: ProjectionInsert[] = [];

  // p.sleeperPlayerId is already the authoritative id off the Sleeper row
  // being mirrored, falling back to players.external_ids.sleeper (see
  // toProjection in lib/projections/engine.ts and the comment on
  // SleeperProjectionRow.sleeperPlayerId). Both sides of that fallback are
  // resolved inside the engine now; a row that still has neither is counted
  // and logged rather than dropped silently, because before this both sides
  // of that fallback were the SAME players-table mapping, so a missing or
  // drifted external_ids.sleeper dropped the player-week with no evidence at
  // all that it happened.
  let droppedNoSleeperId = 0;
  for (const p of result.projections) {
    const sleeperId = p.sleeperPlayerId;
    if (!sleeperId) {
      droppedNoSleeperId += 1;
      console.warn(
        `  beacon projections: dropped ${p.playerId} week ${p.week} (season ${season}), ` +
          `no sleeper_player_id from the mirrored row or players.external_ids.sleeper`,
      );
      continue;
    }
    inserts.push({
      source: BEACON_SOURCE,
      season: season as number,
      season_type: "regular",
      week: p.week,
      sleeper_player_id: sleeperId,
      player_id: p.playerId,
      projected_pts_ppr: p.pointsPpr,
      projected_pts_half_ppr: p.pointsHalfPpr,
      projected_pts_std: p.pointsStd,
      availability: p.availability,
      injury_status: null,
      opponent: p.opponent,
      team: p.team,
      game_id: null,
      stat_line: (p.statLine ?? null) as unknown as Json,
      // Derived from internal data rather than received from a source, so this
      // is provenance rather than a preserved payload: which model version and
      // how much of the number is actually ours. A reader who finds a figure
      // surprising can tell at a glance whether we claimed it or Sleeper did.
      metadata: {
        model_version: settings.modelVersion,
        blend_weight: p.blendWeight,
        position: p.position,
        built_at: nowIso,
      } as unknown as Json,
      generated_at: nowIso,
      updated_at: nowIso,
    });
  }

  // A game that has kicked off keeps the projection it went in with: its
  // results are in the stats this build just read. Neither written over nor
  // cleared below.
  const { hasStarted, gameStarted } = startedCheck(
    season as number,
    stats,
    kickoffs,
    firstUnplayed,
    Date.now(),
  );
  // The team each stored row was built for. A kicker or defender released or
  // moved after his game no longer shows that team in the feed, and has no stat
  // row here to say he played. Weeks before firstUnplayed need no read.
  const storedTeams = new Map<string, string>();
  for (let week = Math.max(fromWeek as number, firstUnplayed ?? 0); week <= toWeek; week++) {
    if (!gameStarted(week)) continue;
    for (const row of await loadStoredTeams(supabase, season as number, week)) {
      if (row.team) storedTeams.set(`${row.sleeper_player_id}|${week}`, row.team);
    }
  }
  const teamByPlayer = new Map(subjects.map((s) => [s.playerId, s.team]));
  const fresh: ProjectionInsert[] = [];
  const missingOnly: ProjectionInsert[] = [];
  for (const row of inserts) {
    const playerId = row.player_id as string;
    const week = row.week as number;
    const mirrored = sleeperByPlayerWeek.get(`${playerId}|${week}`);
    const team = mirrored?.team ?? teamByPlayer.get(playerId) ?? null;
    const storedTeam = storedTeams.get(`${row.sleeper_player_id}|${week}`) ?? null;
    if (!hasStarted(playerId, team, week) && !hasStarted(playerId, storedTeam, week)) {
      fresh.push(row);
      continue;
    }
    // Filled only where we hold no row yet, so the FF Beacon row count does not
    // fall below Sleeper's (lib/projections/source.ts). It carries no figure:
    // the graders count any positive number as FF Beacon's own projection, and
    // nothing built after kickoff is one.
    if (!mirrored) continue;
    missingOnly.push({
      ...row,
      projected_pts_ppr: null,
      projected_pts_half_ppr: null,
      projected_pts_std: null,
      availability: "unprojected",
      opponent: mirrored.opponent,
      team: mirrored.team,
      stat_line: null,
      metadata: {
        ...(row.metadata as Record<string, Json>),
        blend_weight: 0,
      } as unknown as Json,
    });
  }

  const upsertStart = Date.now();
  let rowsWritten = 0;
  for (const [rows, keepExisting] of [
    [fresh, false],
    [missingOnly, true],
  ] as const) {
    for (let i = 0; i < rows.length; i += UPSERT_BATCH_SIZE) {
      const chunk = rows.slice(i, i + UPSERT_BATCH_SIZE);
      rowsWritten += await withRetry(
        async () => {
          const query = supabase.from("player_weekly_projections").upsert(chunk, {
            onConflict: "source,season_type,season,week,sleeper_player_id",
            ignoreDuplicates: keepExisting,
          });
          // With duplicates ignored, only the rows actually added come back.
          const { data, error } = keepExisting ? await query.select("id") : await query;
          if (error) throw error;
          return keepExisting ? (data?.length ?? 0) : chunk.length;
        },
        { label: `beacon projections upsert ${season} wk${rows[i]?.week}` },
      );
    }
  }
  timings.upsert = Date.now() - upsertStart;

  // Anything this run did not touch inside the window is a row that no longer
  // has a Sleeper counterpart. Cleared rather than left, for the same reason
  // the Sleeper sync sweeps: an upsert can only correct a row the input still
  // mentions, and a player dropped from the feed would otherwise keep a
  // forward-looking projection forever. Guarded on having written something, so
  // one failed run cannot erase a good build.
  const clearStart = Date.now();
  let cleared = 0;
  const clearFrom =
    firstUnplayed === null ? null : Math.max(fromWeek as number, firstUnplayed);
  if (inserts.length > 0 && clearFrom !== null && clearFrom <= toWeek) {
    const staleIds: string[] = [];
    for (let week = clearFrom; week <= toWeek; week++) {
      for (const row of await loadUntouchedRows(supabase, season as number, week, nowIso)) {
        if (!hasStarted(row.player_id, row.team, week)) staleIds.push(row.id);
      }
    }
    for (let i = 0; i < staleIds.length; i += DELETE_CHUNK) {
      const chunk = staleIds.slice(i, i + DELETE_CHUNK);
      const { data: clearedRows, error: clearError } = await withRetry(
        async () =>
          await supabase
            .from("player_weekly_projections")
            .delete()
            .eq("source", BEACON_SOURCE)
            .in("id", chunk)
            // A row an overlapping run has refreshed since the read stays.
            .lt("updated_at", nowIso)
            .select("id"),
        { label: `beacon projections clear-stale ${season}` },
      );
      if (clearError) throw clearError;
      cleared += clearedRows?.length ?? 0;
    }
  }
  timings.clearStale = Date.now() - clearStart;

  const timingSummary = Object.entries(timings)
    .map(([label, ms]) => `${label}=${ms}ms`)
    .join(" ");
  console.log(
    `  beacon projections ${season} wk${fromWeek}-${toWeek}: ${rowsWritten} written ` +
      `(${result.modeled} modeled, ${missingOnly.length} kicked off, ${cleared} stale cleared, ` +
      `${droppedNoSleeperId} dropped) from ${sleeperRows.length} sleeper rows, ` +
      `${stats.length} stat rows, ${environment.size} environments [${timingSummary}]`,
  );

  return finish({
    skipped: false,
    rowsWritten,
    keptStarted: missingOnly.length,
    modeled: result.modeled,
    mirrored: result.mirrored as unknown as Record<string, number>,
    sleeperRows: sleeperRows.length,
    statRows: stats.length,
    oddsRows: environment.size,
    droppedNoSleeperId,
    subjects: subjects.length,
  });
}

// ---------------------------------------------------------------------------
// loading
// ---------------------------------------------------------------------------

async function loadProjectionSettings(
  supabase: ServiceClient,
): Promise<ProjectionSettings> {
  try {
    const { data } = await supabase
      .from("league_power_pulse_settings")
      .select("settings")
      .eq("id", "global")
      .maybeSingle();
    if (data?.settings) {
      return mergePowerPulseSettings(data.settings).beaconProjections;
    }
  } catch {
    // A missing settings row is the fresh-database case, not a failure.
  }
  return DEFAULT_POWER_PULSE_SETTINGS.beaconProjections;
}

/** The completed seasons the usage model reads, plus the live one. */
function historyWindow(season: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < HISTORY_SEASONS; i++) out.push(season - i);
  return out;
}

async function loadSleeperProjections(
  supabase: ServiceClient,
  season: number,
  fromWeek: number,
  toWeek: number,
): Promise<SleeperProjectionRow[]> {
  const out: SleeperProjectionRow[] = [];
  // ONE WEEK AT A TIME, BECAUSE OF THE INDEX. The unique key is (source,
  // season_type, season, week, sleeper_player_id), so with the first four held
  // equal a page is read straight off it in sleeper_player_id order, which is
  // unique inside one week. Walking the whole window by id instead made the
  // database pass over every other season and source to find these rows, and
  // ran into the statement timeout.
  for (let week = fromWeek; week <= toWeek; week++) {
    await loadSleeperWeek(supabase, season, week, out);
  }
  return out;
}

async function loadSleeperWeek(
  supabase: ServiceClient,
  season: number,
  week: number,
  out: SleeperProjectionRow[],
): Promise<void> {
  let cursor: string | null = null;
  for (;;) {
    let q = supabase
      .from("player_weekly_projections")
      .select(
        "player_id, sleeper_player_id, week, opponent, team, stat_line, availability, projected_pts_ppr, projected_pts_half_ppr, projected_pts_std",
      )
      .eq("source", SLEEPER_SOURCE)
      .eq("season_type", "regular")
      .eq("season", season)
      .eq("week", week)
      .not("player_id", "is", null)
      .order("sleeper_player_id", { ascending: true })
      .limit(PAGE);
    if (cursor !== null) q = q.gt("sleeper_player_id", cursor);
    const { data, error } = await q;
    if (error) throw new Error(`beacon projections sleeper load failed: ${error.message}`);
    if (!data || data.length === 0) break;
    for (const row of data) {
      if (!row.player_id) continue;
      out.push({
        playerId: row.player_id,
        // The AUTHORITATIVE id: this row's own sleeper_player_id, straight
        // off the Sleeper row being mirrored. See the comment on
        // SleeperProjectionRow.sleeperPlayerId in lib/projections/engine.ts.
        sleeperPlayerId: row.sleeper_player_id,
        week: Number(row.week),
        statLine: (row.stat_line as StatLine | null) ?? null,
        team: row.team,
        opponent: row.opponent,
        availability: row.availability,
        // Carried verbatim and anchored on rather than re-derived. See the
        // comment on SleeperProjectionRow.points: Sleeper's published total is
        // not the canonical dot product of its own stat line, and a kicker's
        // line does not dot-product to anything at all under skill scoring.
        points: {
          ppr: numOrNull(row.projected_pts_ppr),
          halfPpr: numOrNull(row.projected_pts_half_ppr),
          std: numOrNull(row.projected_pts_std),
        },
      });
    }
    cursor = data[data.length - 1].sleeper_player_id;
    if (data.length < PAGE) break;
  }
}

async function loadSubjects(
  supabase: ServiceClient,
  playerIds: string[],
): Promise<EngineSubject[]> {
  const out: EngineSubject[] = [];
  const CHUNK = 300;
  for (let i = 0; i < playerIds.length; i += CHUNK) {
    const chunk = playerIds.slice(i, i + CHUNK);
    const { data, error } = await supabase
      .from("players")
      .select("id, position, team, external_ids")
      .in("id", chunk);
    if (error) throw new Error(`beacon projections subject load failed: ${error.message}`);
    for (const row of data ?? []) {
      const external = (row.external_ids ?? {}) as Record<string, unknown>;
      const sleeperId = external.sleeper;
      out.push({
        playerId: row.id,
        sleeperPlayerId: typeof sleeperId === "string" ? sleeperId : "",
        position: row.position ?? "",
        team: row.team,
      });
    }
  }
  return out;
}

async function loadStats(
  supabase: ServiceClient,
  seasons: number[],
  playerIds: string[],
): Promise<PlayerStatRow[]> {
  const out: PlayerStatRow[] = [];
  if (seasons.length === 0) return out;

  // NOT filtered to the rostered players. The usage model needs a team's WHOLE
  // offense to build a denominator: a receiver's target share is his targets
  // over his team's targets, and dropping the team-mates nobody projects would
  // inflate every share left standing. `playerIds` is used only to decide which
  // players get a position lookup, not to narrow the stat read.
  void playerIds;

  // THE POSITION FILTER RUNS IN THE QUERY, NOT IN JAVASCRIPT.
  //
  // Measured on 2026-09-01: this phase was 130 of the build's 160 seconds, 81%
  // of the whole run, and every other phase combined was under 30. The cause
  // was that the read fetched EVERY position and discarded about 70% of the
  // rows here in the loop below, so it paged roughly 81 times across the wire
  // to keep 24 pages' worth of data.
  //
  // `players!inner(position)` pushes that filter into Postgres. The behavior
  // is IDENTICAL: the discarded rows were exactly the non-projectable ones, and
  // they contributed nothing to a team denominator either, because team
  // offensive snaps is a MAX over the same projectable set and the target,
  // carry and attempt sums are all zero on a lineman or a defender. This is a
  // change of where the filter runs, not of what survives it.
  //
  // The JavaScript guard below is deliberately kept as a belt-and-braces check
  // rather than deleted, so a future change to the join cannot silently admit a
  // position the model has no business projecting.
  const projectable = [...PROJECTABLE_POSITIONS];

  // ONE SEASON AT A TIME, AND THE REASON IS THE INDEX.
  //
  // The walk orders by id so pages cannot skip or duplicate rows. Migration
  // 0242 added (season, season_type, id) so that ordering comes free off an
  // index, but a btree can only supply an ordering when the LEADING columns are
  // equalities. A single query asking for three seasons at once does not give
  // it one equality on season, so Postgres would fall back to walking the
  // primary key and
  // filtering season row by row, which is exactly the plan that cost 5.2
  // seconds a page and 119 of this build's 140 seconds.
  //
  // Three equality-scoped walks are therefore strictly cheaper than one walk
  // over three seasons, which is the opposite of the usual intuition about
  // round trips and is worth stating so nobody helpfully merges them back.
  for (const season of seasons) {
    await loadSeasonStatRows(supabase, season, projectable, out);
  }
  return out;
}

/** One season's worth of the stat read. See the comment at the call site. */
async function loadSeasonStatRows(
  supabase: ServiceClient,
  season: number,
  projectable: string[],
  out: PlayerStatRow[],
): Promise<void> {
  let cursor: string | null = null;
  for (;;) {
    let q = supabase
      .from("player_stats")
      .select(
        "id, player_id, season, week, gp, off_snp, rec_tgt, rec, rec_yd, rec_td, rush_att, rush_yd, rush_td, rush_rz_att, pass_att, pass_cmp, pass_yd, pass_td, pass_int, fum_lost, offense_team:metadata->>team, players!inner(position)",
      )
      .eq("season", season)
      .eq("season_type", "regular")
      .not("player_id", "is", null)
      .in("players.position", projectable)
      .order("id", { ascending: true })
      .limit(PAGE);
    if (cursor !== null) q = q.gt("id", cursor);
    const { data, error } = await q;
    if (error) throw new Error(`beacon projections stat load failed: ${error.message}`);
    if (!data || data.length === 0) break;
    for (const row of data) {
      if (!row.player_id) continue;
      const joined = (row as unknown as { players?: { position?: string } | null }).players;
      const position = joined?.position;
      if (!isProjectablePosition(position)) continue;
      const offense = (row as unknown as { offense_team?: string | null }).offense_team;
      out.push({
        playerId: row.player_id,
        position: (position ?? "").toUpperCase() as ProjectionPosition,
        team: typeof offense === "string" && offense.length > 0 ? offense : null,
        season: Number(row.season),
        week: Number(row.week),
        gp: num(row.gp),
        offSnaps: row.off_snp === null ? null : num(row.off_snp),
        targets: row.rec_tgt === null ? null : num(row.rec_tgt),
        receptions: num(row.rec),
        recYards: num(row.rec_yd),
        recTds: num(row.rec_td),
        carries: num(row.rush_att),
        rushYards: num(row.rush_yd),
        rushTds: num(row.rush_td),
        rushRedZoneAttempts: num(row.rush_rz_att),
        passAttempts: num(row.pass_att),
        passCompletions: num(row.pass_cmp),
        passYards: num(row.pass_yd),
        passTds: num(row.pass_td),
        interceptions: num(row.pass_int),
        fumblesLost: num(row.fum_lost),
      });
    }
    cursor = data[data.length - 1].id;
    if (data.length < PAGE) break;
  }
}

/**
 * Game environment per (team, week), from both sides of every published line.
 *
 * A game with no odds row simply has no entry, and `environmentEffect` treats a
 * missing entry as no adjustment rather than as a neutral game. That
 * distinction is the whole reason this returns a sparse map rather than filling
 * in defaults.
 */
async function loadEnvironment(
  supabase: ServiceClient,
  season: number,
  fromWeek: number,
  toWeek: number,
): Promise<{ environment: Map<string, GameEnvironment>; kickoffs: Map<string, number> }> {
  const out = new Map<string, GameEnvironment>();
  const kickoffs = new Map<string, number>();
  const { data, error } = await supabase
    .from("nfl_game_odds")
    .select(
      "week, home_team, away_team, home_implied_total, away_implied_total, home_spread, kickoff_at",
    )
    .eq("season", season)
    .eq("season_type", "regular")
    .gte("week", fromWeek)
    .lte("week", toWeek);
  if (error) throw new Error(`beacon projections odds load failed: ${error.message}`);

  for (const row of data ?? []) {
    const week = Number(row.week);
    const homeSpread = row.home_spread === null ? null : Number(row.home_spread);
    const kickoff = row.kickoff_at ? Date.parse(row.kickoff_at) : Number.NaN;
    if (Number.isFinite(kickoff)) {
      for (const team of [row.home_team, row.away_team]) {
        const key = `${team}|${week}`;
        kickoffs.set(key, Math.min(kickoff, kickoffs.get(key) ?? kickoff));
      }
    }
    out.set(`${row.home_team}|${week}`, {
      team: row.home_team,
      opponent: row.away_team,
      impliedTotal:
        row.home_implied_total === null ? null : Number(row.home_implied_total),
      spread: homeSpread,
    });
    out.set(`${row.away_team}|${week}`, {
      team: row.away_team,
      opponent: row.home_team,
      impliedTotal:
        row.away_implied_total === null ? null : Number(row.away_implied_total),
      // The away side's spread is the negation of the home side's, so a home
      // favorite (negative) makes the away team an underdog (positive). Doing
      // this here rather than storing a second column keeps one published
      // number as one stored number.
      spread: homeSpread === null ? null : -homeSpread,
    });
  }
  return { environment: out, kickoffs };
}

/** Every stored FF Beacon row of one week, with the team it was built for. */
async function loadStoredTeams(
  supabase: ServiceClient,
  season: number,
  week: number,
): Promise<Array<{ sleeper_player_id: string; team: string | null }>> {
  const out: Array<{ sleeper_player_id: string; team: string | null }> = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("player_weekly_projections")
      .select("sleeper_player_id, team")
      .eq("source", BEACON_SOURCE)
      .eq("season_type", "regular")
      .eq("season", season)
      .eq("week", week)
      .order("sleeper_player_id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`beacon projections stored team load failed: ${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

/** Stored FF Beacon rows of one week that this run did not write. */
async function loadUntouchedRows(
  supabase: ServiceClient,
  season: number,
  week: number,
  nowIso: string,
): Promise<Array<{ id: string; player_id: string | null; team: string | null }>> {
  const out: Array<{ id: string; player_id: string | null; team: string | null }> = [];
  let cursor: string | null = null;
  for (;;) {
    let q = supabase
      .from("player_weekly_projections")
      .select("id, player_id, team, sleeper_player_id")
      .eq("source", BEACON_SOURCE)
      .eq("season_type", "regular")
      .eq("season", season)
      .eq("week", week)
      .lt("updated_at", nowIso)
      .order("sleeper_player_id", { ascending: true })
      .limit(PAGE);
    if (cursor !== null) q = q.gt("sleeper_player_id", cursor);
    const { data, error } = await q;
    if (error) throw new Error(`beacon projections stale load failed: ${error.message}`);
    if (!data || data.length === 0) break;
    out.push(...data);
    cursor = data[data.length - 1].sleeper_player_id;
    if (data.length < PAGE) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

/**
 * Whether a player's game of a week has started: the week is over, the kickoff
 * has passed, or a stat row exists for him or his team. The stat rows stand on
 * their own, because a kickoff time can be missing.
 */
function startedCheck(
  season: number,
  stats: readonly PlayerStatRow[],
  kickoffs: ReadonlyMap<string, number>,
  firstUnplayed: number | null,
  nowMs: number,
): {
  hasStarted: (playerId: string | null, team: string | null, week: number) => boolean;
  /** Whether any game of the week has started. */
  gameStarted: (week: number) => boolean;
} {
  const players = new Set<string>();
  const teams = new Set<string>();
  for (const row of stats) {
    if (row.season !== season) continue;
    players.add(`${row.playerId}|${row.week}`);
    if (row.team) teams.add(`${row.team}|${row.week}`);
  }
  const startedWeeks = [...teams, ...[...kickoffs].filter(([, at]) => at <= nowMs).map(([key]) => key)].map(
    (key) => Number(key.split("|")[1]),
  );
  return {
    hasStarted: (playerId, team, week) => {
      if (firstUnplayed !== null && week < firstUnplayed) return true;
      if (playerId && players.has(`${playerId}|${week}`)) return true;
      if (!team) return false;
      const key = `${team}|${week}`;
      const kickoff = kickoffs.get(key);
      return teams.has(key) || (kickoff !== undefined && kickoff <= nowMs);
    },
    gameStarted: (week) => startedWeeks.includes(week),
  };
}

function indexByPlayerWeek(
  rows: readonly SleeperProjectionRow[],
): Map<string, SleeperProjectionRow> {
  const out = new Map<string, SleeperProjectionRow>();
  for (const row of rows) out.set(`${row.playerId}|${row.week}`, row);
  return out;
}

/**
 * The newest week of the live season that has stats.
 *
 * Drives the within-season recency decay. Falls back to 0 in the preseason,
 * which makes every current-season game weightless because there are none.
 */
function latestStatWeek(rows: readonly PlayerStatRow[], season: number): number {
  let latest = 0;
  for (const row of rows) {
    if (row.season !== season) continue;
    if (row.week > latest) latest = row.week;
  }
  return latest;
}

function num(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/**
 * A stored numeric that keeps its null.
 *
 * Distinct from `num` on purpose. A projected point total of null means the
 * source has no opinion, and coercing it to 0 would assert one.
 */
function numOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
