/**
 * Rebuilds player_injury_history and player_injury_levels. Run by
 * scripts/build-player-injury-history.ts and chained after the daily
 * weekly-projections sync.
 *
 * Two sources, split by season:
 * - 2024 and 2025 (REPORT_SEASONS): the weekly injury reports loaded once into
 *   player_injury_reports. Our own statuses for those seasons were filled in
 *   after the fact and are never read. With no reports loaded, both seasons are
 *   left out. A load that stopped part way fails the build: run the backfill
 *   again first. That table has no row for a healthy week, so a week the player
 *   has a game played for counts as a week with data.
 * - every other season: the injury statuses stored with the weekly projections.
 *   The source is named outright, never resolved: only the Sleeper rows carry
 *   the status reported for that week. It is null on the FF Beacon rows.
 *
 * For our own statuses, a row's date is its game's date. A player with no projection that week, which
 * is most injured players, has no date of their own, so it is taken from the
 * other rows of the same game. Only weeks whose game date has passed count,
 * because a future week carries today's status. A week the player has a game
 * played for in player_stats is not a missed game.
 *
 * A season with under MIN_SEASON_WEEKS played weeks takes no place in the
 * window, nor does one of our own whose statuses never change week to week (see
 * lib/injury-history/levels.ts). A player the run no longer produces has their
 * summary overwritten with an empty one. Idempotent: upserts only.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { SLEEPER_SOURCE } from "@/lib/projections/source-constants";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { SITE_TIME_ZONE } from "@/lib/datetime";
import {
  HISTORY_SEASONS,
  MIN_SEASON_WEEKS,
  parseInjuryThresholds,
  playedWeekCount,
  seasonVariation,
  summarizeHistory,
  tallySeason,
  type InjuryThresholds,
  type SeasonTally,
  type SeasonVariation,
  type WeekStatus,
} from "./levels";
import { LOAD_COMPLETE_COLUMN, REPORT_SEASONS } from "./weekly-reports";

type Client = SupabaseClient<Database>;

const WRITE_BATCH = 500;

/** One player's week from the injury reports. */
export interface ReportedWeek {
  playerId: string;
  week: number;
  missedThroughInjury: boolean;
}

export interface InjuryHistoryBuildResult {
  dryRun: boolean;
  /** gamesMissed is null for a season that was left out. */
  seasons: (SeasonVariation & { season: number; gamesMissed: number | null })[];
  /** Players at level 2 or 3, most games missed first. */
  flagged: { playerId: string; level: 2 | 3; missed: { season: number; games: number }[] }[];
  players: number;
  /** Players whose old summary was overwritten with an empty one. */
  cleared: number;
  seasonRows: number;
  levels: { none: number; level2: number; level3: number; limitedHistory: number };
}

async function loadThresholds(supabase: Client): Promise<InjuryThresholds> {
  const { data, error } = await supabase
    .from("mock_draft_settings")
    .select("settings")
    .eq("id", "global")
    .maybeSingle();
  if (error) throw new Error(`injury history: settings read failed: ${error.message}`);
  return parseInjuryThresholds((data?.settings as { injury?: unknown } | null)?.injury);
}

async function latestSeason(supabase: Client): Promise<number | null> {
  const { data, error } = await supabase
    .from("player_weekly_projections")
    .select("season")
    .eq("source", SLEEPER_SOURCE)
    .eq("season_type", "regular")
    .order("season", { ascending: false })
    .limit(1);
  if (error) throw new Error(`injury history: season read failed: ${error.message}`);
  return data?.[0]?.season ?? null;
}

function later(a: string | undefined, b: string): string {
  return a && a > b ? a : b;
}

/** The played weeks of one season. `today` is an Eastern YYYY-MM-DD. */
async function loadSeason(supabase: Client, season: number, today: string): Promise<WeekStatus[]> {
  const rows = (await fetchAllRows(`injury history ${season}`, (from, to) =>
    supabase
      .from("player_weekly_projections")
      .select("player_id, week, injury_status, game_id, game_date:metadata->>date")
      .eq("source", SLEEPER_SOURCE)
      .eq("season_type", "regular")
      .eq("season", season)
      .order("week")
      .order("sleeper_player_id")
      .range(from, to),
  )) as unknown as {
    player_id: string | null;
    week: number;
    injury_status: string | null;
    game_id: string | null;
    game_date: string | null;
  }[];

  // A game that carries two dates was moved, so the later one is used. The week's
  // latest date covers a row whose game has no dated row at all.
  const gameDates = new Map<string, string>();
  const weekDates = new Map<number, string>();
  for (const row of rows) {
    if (!row.game_date) continue;
    if (row.game_id) gameDates.set(row.game_id, later(gameDates.get(row.game_id), row.game_date));
    weekDates.set(row.week, later(weekDates.get(row.week), row.game_date));
  }

  const out: WeekStatus[] = [];
  for (const row of rows) {
    const date = (row.game_id ? gameDates.get(row.game_id) : null) ?? weekDates.get(row.week);
    if (!row.player_id || !date || date >= today) continue;
    out.push({ playerId: row.player_id, week: row.week, status: row.injury_status });
  }
  return out;
}

/** Throws when the reports table holds rows but not a finished load of every report season. */
async function assertReportsComplete(supabase: Client): Promise<void> {
  const failed = (message: string) => new Error(`injury history: reports check failed: ${message}`);
  const held = await supabase.from("player_injury_reports").select("season").limit(1);
  if (held.error) throw failed(held.error.message);
  if (!held.data?.length) return;
  for (const season of REPORT_SEASONS) {
    const flag = await supabase
      .from("player_injury_reports")
      .select("season")
      .eq("season", season)
      .eq(LOAD_COMPLETE_COLUMN, "true")
      .limit(1);
    if (flag.error) throw failed(flag.error.message);
    if (!flag.data?.length) {
      throw new Error(
        `injury history: the ${season} injury reports are only partly loaded. ` +
          "Run scripts/backfill-player-injury-reports.ts until it prints Done, then build again.",
      );
    }
  }
}

/** The stored injury reports of one season. */
async function loadReportedWeeks(supabase: Client, season: number): Promise<ReportedWeek[]> {
  const rows = await fetchAllRows(`injury reports ${season}`, (from, to) =>
    supabase
      .from("player_injury_reports")
      .select("player_id, week, missed_through_injury")
      .eq("season", season)
      .order("player_id")
      .order("week")
      .order("source")
      .range(from, to),
  );
  return rows.map((row) => ({
    playerId: row.player_id,
    week: row.week,
    missedThroughInjury: row.missed_through_injury,
  }));
}

/**
 * Marks the weeks each player has a game played for. With addPlayedWeeks, a
 * played week that has no row gets a healthy one.
 */
async function markPlayed(
  supabase: Client,
  season: number,
  rows: readonly WeekStatus[],
  addPlayedWeeks: boolean,
): Promise<WeekStatus[]> {
  const stats = await fetchAllRows(`injury history games played ${season}`, (from, to) =>
    supabase
      .from("player_stats")
      .select("player_id, week")
      .eq("season", season)
      .eq("season_type", "regular")
      .gt("gp", 0)
      .order("id")
      .range(from, to),
  );
  const played = new Set(stats.map((row) => `${row.player_id}:${row.week}`));
  const out = rows.map((row) => ({ ...row, played: played.has(`${row.playerId}:${row.week}`) }));
  if (addPlayedWeeks) {
    const listed = new Set(rows.map((row) => `${row.playerId}:${row.week}`));
    for (const row of stats) {
      if (listed.has(`${row.player_id}:${row.week}`)) continue;
      out.push({ playerId: row.player_id, week: row.week, status: null, played: true });
    }
  }
  return out;
}

/** Every player who already has a saved summary. */
async function storedPlayerIds(supabase: Client): Promise<string[]> {
  const rows = await fetchAllRows("injury history saved levels", (from, to) =>
    supabase.from("player_injury_levels").select("player_id").order("player_id").range(from, to),
  );
  return rows.map((row) => row.player_id);
}

export async function runBuildPlayerInjuryHistory(
  supabase: Client,
  options: {
    dryRun?: boolean;
    now?: Date;
    /** Dry run only: where to read a report season that is not loaded yet. */
    previewReports?: (season: number) => Promise<ReportedWeek[]>;
  } = {},
): Promise<InjuryHistoryBuildResult> {
  const dryRun = options.dryRun ?? false;
  const now = options.now ?? new Date();
  // en-CA prints YYYY-MM-DD.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: SITE_TIME_ZONE }).format(now);

  await assertReportsComplete(supabase);
  const thresholds = await loadThresholds(supabase);
  const latest = await latestSeason(supabase);
  if (latest === null) throw new Error("injury history: no weekly rows to read");

  // One season more than the window, so a season with too little played yet does
  // not take a place in it.
  const seasons: InjuryHistoryBuildResult["seasons"] = [];
  const counted: { season: number; rows: WeekStatus[] }[] = [];
  for (let season = latest; season >= latest - HISTORY_SEASONS; season -= 1) {
    const reported = REPORT_SEASONS.includes(season);
    let rows: WeekStatus[];
    if (reported) {
      let weeks = await loadReportedWeeks(supabase, season);
      if (weeks.length === 0 && dryRun && options.previewReports) {
        weeks = await options.previewReports(season);
      }
      rows = weeks.map((w) => ({
        playerId: w.playerId,
        week: w.week,
        status: w.missedThroughInjury ? "Out" : null,
      }));
    } else {
      rows = await loadSeason(supabase, season, today);
    }
    if (playedWeekCount(rows) < MIN_SEASON_WEEKS) continue;
    const variation = seasonVariation(rows);
    // The snapshot test is for our own statuses. A report is written week by week.
    const snapshot = !reported && variation.snapshot;
    seasons.push({ season, ...variation, snapshot, gamesMissed: null });
    if (snapshot) continue;
    counted.push({ season, rows: await markPlayed(supabase, season, rows, reported) });
    if (counted.length === HISTORY_SEASONS) break;
  }
  counted.sort((a, b) => a.season - b.season);
  const countedSeasons = counted.map((c) => c.season);

  const byPlayer = new Map<string, (SeasonTally & { season: number })[]>();
  for (const { season, rows } of counted) {
    const summary = seasons.find((s) => s.season === season)!;
    summary.gamesMissed = 0;
    for (const [playerId, tally] of tallySeason(rows)) {
      summary.gamesMissed += tally.gamesMissed;
      const list = byPlayer.get(playerId) ?? [];
      list.push({ season, ...tally });
      byPlayer.set(playerId, list);
    }
  }

  const computedAt = now.toISOString();
  const levels = { none: 0, level2: 0, level3: 0, limitedHistory: 0 };
  const flagged: InjuryHistoryBuildResult["flagged"] = [];
  const seasonRows: Database["public"]["Tables"]["player_injury_history"]["Insert"][] = [];
  const levelRows: Database["public"]["Tables"]["player_injury_levels"]["Insert"][] = [];
  for (const [playerId, list] of byPlayer) {
    const summary = summarizeHistory(list, thresholds);
    if (summary.historyLevel === 3) levels.level3 += 1;
    else if (summary.historyLevel === 2) levels.level2 += 1;
    else levels.none += 1;
    if (summary.limitedHistory) levels.limitedHistory += 1;
    if (summary.historyLevel !== null) {
      flagged.push({
        playerId,
        level: summary.historyLevel,
        missed: list.map((s) => ({ season: s.season, games: s.gamesMissed })),
      });
    }
    for (const s of list) {
      seasonRows.push({
        player_id: playerId,
        season: s.season,
        games_missed: s.gamesMissed,
        weeks_with_data: s.weeksWithData,
        computed_at: computedAt,
      });
    }
    levelRows.push({
      player_id: playerId,
      history_level: summary.historyLevel,
      counted_seasons: countedSeasons,
      seasons_with_data: summary.seasonsWithData,
      seasons_missed: summary.seasonsMissed,
      games_missed_total: summary.gamesMissedTotal,
      limited_history: summary.limitedHistory,
      computed_at: computedAt,
    });
  }

  if (seasonRows.length === 0) {
    throw new Error("injury history: nothing to write, no season could be counted");
  }

  // A player who has left the window keeps a saved summary that only this
  // overwrites, so an old level does not last forever.
  const empty = summarizeHistory([], thresholds);
  const cleared = (await storedPlayerIds(supabase)).filter((id) => !byPlayer.has(id));
  const clearedRows = cleared.map((playerId) => ({
    player_id: playerId,
    history_level: empty.historyLevel,
    counted_seasons: countedSeasons,
    seasons_with_data: empty.seasonsWithData,
    seasons_missed: empty.seasonsMissed,
    games_missed_total: empty.gamesMissedTotal,
    limited_history: empty.limitedHistory,
    computed_at: computedAt,
  }));
  const summaryRows = [...levelRows, ...clearedRows];

  if (!dryRun) {
    for (let i = 0; i < seasonRows.length; i += WRITE_BATCH) {
      const { error } = await supabase
        .from("player_injury_history")
        .upsert(seasonRows.slice(i, i + WRITE_BATCH), { onConflict: "player_id,season" });
      if (error) throw new Error(`injury history: season rows write failed: ${error.message}`);
    }
    for (let i = 0; i < summaryRows.length; i += WRITE_BATCH) {
      const { error } = await supabase
        .from("player_injury_levels")
        .upsert(summaryRows.slice(i, i + WRITE_BATCH), { onConflict: "player_id" });
      if (error) throw new Error(`injury history: level rows write failed: ${error.message}`);
    }
  }

  const total = (f: (typeof flagged)[number]) => f.missed.reduce((sum, m) => sum + m.games, 0);
  flagged.sort((x, y) => total(y) - total(x) || x.playerId.localeCompare(y.playerId));

  return {
    dryRun,
    seasons,
    flagged,
    players: levelRows.length,
    cleared: cleared.length,
    seasonRows: seasonRows.length,
    levels,
  };
}
