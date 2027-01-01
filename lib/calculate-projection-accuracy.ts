/**
 * Rebuild player_projection_accuracy: how reliable each player is against their
 * own projection.
 *
 * Recency is the whole point. A player's current season is the strongest signal
 * available, because roles, offenses, and coaching change between years. A
 * breakout from two seasons ago should inform the estimate, not dominate it. So
 * every graded game carries a weight:
 *
 *     weight = seasonWeight(season) * withinSeasonDecay(week)
 *
 * `seasonWeight` steps down sharply by season distance (1.0, 0.45, 0.2, 0.08 by
 * default). `withinSeasonDecay` applies only to the current season and halves a
 * game's weight every `currentSeasonHalfLifeWeeks`, so a week 1 dud stops
 * anchoring a player by week 12. Both are admin-tunable.
 *
 * Four guards keep the output honest:
 *   - A week the player was projected for but did not play counts as a MISS in
 *     beat_rate, so an injured stretch drags the number down instead of
 *     vanishing from the denominator. The feed sends no stat row for most
 *     inactive players, so lib/settled-weeks.ts says which weeks with no row
 *     were missed and which are not over or not in yet. Before
 *     RULED_OUT_FROM_SEASON a week with no row is not graded.
 *   - A week he was ruled out (availability 'out', projection zero, from
 *     RULED_OUT_FROM_SEASON on) is not in
 *     beat_rate, availability_rate or the multiplier. It counts only toward
 *     shown_availability_rate, the figure readers see: a finished week ruled
 *     out is a week missed unless a stat row says he played.
 *   - Ratios are only taken from games with a meaningful projection, because
 *     dividing an actual score by a 0.4-point projection produces noise, not
 *     signal.
 *   - The multiplier is CENTERED on the player's own position before it is
 *     applied, so it can only ever say "against his positional peers". See
 *     positionBaselineRatio below for why that is a correctness requirement
 *     rather than a nicety.
 *   - The final multiplier is shrunk toward 1.0 by sample size, so a three-game
 *     sample nudges a projection instead of rewriting it.
 *
 * Writes one row per (player, season, scoring, source) plus a blended row with
 * a NULL season, which is what every projection engine reads through
 * lib/power-pulse/load.ts loadAccuracy(). That function takes a `source`
 * parameter (default 'sleeper', so every caller written before ffbeacon
 * projections existed keeps reading exactly what it always read), and
 * lib/projections/read.ts is the one caller that passes the source it
 * actually resolved, so a reader on the ffbeacon source gets reliability
 * measured against ffbeacon, never against sleeper's.
 *
 * WHAT `mean_ratio` IS AND IS NOT. It stays the RAW, uncentered figure, because
 * it is the audit trail: it is what we actually measured, and the breakdown page
 * shows it next to beat_rate and mean_diff. `shrunk_multiplier` is the DERIVED,
 * centered, shrunk number the projection engines apply. Keeping them apart is
 * what lets anyone re-derive one from the other and check this file's arithmetic
 * against the table.
 *
 * THE SOURCE DIMENSION. `player_weekly_projections` can hold more than one
 * source's projections for the same player-week (migration 0240 added `source`
 * to this table for exactly that reason: grading our own projections against
 * Sleeper's on the same table with the same code). Every quantity this file
 * derives is computed WITHIN one source and never pooled across sources: a
 * source's beat rate, mean ratio, multiplier, stdev, availability and mean diff
 * describe that source's own projections against reality, and mixing two
 * sources into one figure would average away the very comparison this table
 * exists to make.
 *
 * That includes the positional baseline. `positionBaselineRatio` centers a
 * player's ratio on his position because the SOURCE marks positions down or up
 * for reasons that have nothing to do with the player (Sleeper: QB about 5%
 * low, TE about 3% high, see the comment on that function). A different source
 * has its own bias, measured on its own projections, and centering a source's
 * players on another source's bias would not remove that source's positional
 * skew, it would replace it with someone else's. So the baseline key moved from
 * `season|scoring|position` to `source|season|scoring|position`, and every
 * baseline pool, and every row centered on it, is built one source at a time.
 *
 * `runCalculateProjectionAccuracy` groups the loaded projections by source and
 * runs the full three-pass grade (grade every player, build one baseline per
 * bucket, write rows) once per source, sharing only the parts that are not
 * source-specific: the actuals, the player positions, and which season counts
 * as "current". The returned `perSource` summary is the scoreboard: for each
 * source, pooled and per-position mean absolute error and mean error (bias)
 * over graded PLAYED weeks in PPR, the only two questions "is this source
 * better" and "is this source biased" actually need answered.
 *
 * WHAT A NIGHTLY RUN READS. The current season comes from the full tables.
 * Finished seasons come from lib/finished-projection-weeks.ts, which keeps
 * their weeks exactly, so every row is still graded and written and the stored
 * figures match a full run. `full: true` (npm run
 * calculate:projection-accuracy) reads every season from the full tables and
 * saves the finished ones again. It is needed after an old season's stat lines
 * are corrected.
 */

import { isDefender } from "./site";
import { IDP_PRESETS } from "./idp/scoring-presets";
import { normalizeProjectedIdpLine, scoreIdpLine } from "./idp/stat-line";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { firstUnplayedWeek } from "./projection-run-window";
import type { PowerPulseSettings } from "./power-pulse/default-settings";
import { loadPowerPulseSettingsForJob } from "./power-pulse/job-settings";
import {
  actualKey,
  listFinishedSeasons,
  loadFinishedSeason,
  saveFinishedSeason,
  type ActualRow,
  type ProjectedWeek,
  type SeasonWeeks,
} from "./finished-projection-weeks";
import { gradeProjectedWeek } from "./projection-week";
import { mapWithConcurrency } from "./supabase/fetch-all";
import { withRetry } from "./supabase/retry";
import {
  loadSettledWeeks,
  missedWeekActuals,
  projectedWeeksWithoutStats,
  RULED_OUT_FROM_SEASON,
} from "./settled-weeks";

type ServiceClient = SupabaseClient<Database>;

const PAGE = 1000;

/**
 * Stats are paged by id keyset (id > the last id seen), never by offset: a deep
 * offset over a season's tens of thousands of rows hits the statement timeout.
 */
const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

/**
 * A season of stats is split into four id ranges read at the same time.
 * Each page costs about half a second on player_stats, nearly all of it heap
 * reads (EXPLAIN, 2026-09-24: 450 to 475 ms and 900-odd buffer reads per 1,000
 * rows), so four streams overlap that wait instead of queueing it.
 *
 * Ranges are (lower, upper]: the first lower bound is ZERO_UUID, exactly where
 * the single stream started, and the last range has no upper bound. Their
 * union is therefore the same row set, in the same ascending id order.
 */
const ID_RANGE_BOUNDS = [
  "40000000-0000-0000-0000-000000000000",
  "80000000-0000-0000-0000-000000000000",
  "c0000000-0000-0000-0000-000000000000",
] as const;

/**
 * Run `readRange` over every id range concurrently and return the rows in
 * range order. Ranges are awaited in order, so a failure surfaces as the error
 * the single stream would have reached first; the no-op catch only stops a
 * later range's rejection being reported as unhandled while an earlier one is
 * still being awaited. Nothing is written by a caller until this resolves, so a
 * failure in any range still aborts the run before its delete.
 */
export async function readByIdRanges<T>(
  readRange: (lowerExclusive: string, upperInclusive: string | null) => Promise<T[]>,
): Promise<T[]> {
  const lowers = [ZERO_UUID, ...ID_RANGE_BOUNDS];
  const pending = lowers.map((lower, i) => {
    const promise = readRange(lower, ID_RANGE_BOUNDS[i] ?? null);
    promise.catch(() => {});
    return promise;
  });
  const out: T[] = [];
  for (const promise of pending) {
    for (const row of await promise) out.push(row);
  }
  return out;
}

const SCORING_BASES = ["pts_ppr", "pts_half_ppr", "pts_std"] as const;
/**
 * The three offensive bases plus idp123, Sleeper's default IDP scoring (plan
 * D-1). A defender is graded on idp123 ONLY: his stored pts_* are Sleeper's
 * offensive-only figures, and grading him on them is the PPR garbage plan
 * hazard H describes. An offensive player is never graded on idp123.
 */
type ScoringBase = (typeof SCORING_BASES)[number] | "idp123";

/** The scoring bases a player at this position is graded under. */
export function scoringKeysFor(position: string | null | undefined): readonly ScoringBase[] {
  return isDefender(position) ? ["idp123"] : SCORING_BASES;
}

const IDP123 = IDP_PRESETS.idp123;

/** A defender's actual idp123 points from the typed player_stats columns. */
export function actualIdp123(row: Record<string, unknown>): number | null {
  const line: Record<string, number> = {};
  let any = false;
  for (const key of Object.keys(IDP123)) {
    const n = numOrNull(row[key]);
    if (n !== null) {
      line[key] = n;
      any = true;
    }
  }
  return any ? scoreIdpLine(line, IDP123) : null;
}

/** A defender's projected idp123 points from his stored projected stat line. */
export function projectedIdp123(statLine: unknown): number | null {
  if (!statLine || typeof statLine !== "object") return null;
  const line = normalizeProjectedIdpLine(statLine as Record<string, unknown>);
  if (Object.keys(line).length === 0) return null;
  return scoreIdpLine(line, IDP123);
}

/**
 * Minimum projected points before a week contributes a ratio. Below this, the
 * denominator is small enough that a single touchdown produces a 900% "beat".
 */
const MIN_PROJECTION_FOR_RATIO = 3;

/** Ratio outliers are capped before averaging so one 6x week cannot dominate. */
const RATIO_CAP = 3;

/**
 * How many graded players a position needs before its own average means
 * anything. Below this the pool is centered on nothing and the multiplier falls
 * back to the raw ratio, which is the old behavior and the honest one: with
 * eight quarterbacks measured we cannot claim to know what an average
 * quarterback does against his projection.
 *
 * Twelve is one league's worth of starters at the thinnest position. Every real
 * position clears it comfortably (measured 2026-09-01: 32 DEF, 52 K, 71 QB,
 * 96 TE, 139 RB, 213 WR blended rows).
 */
const MIN_PLAYERS_FOR_BASELINE = 12;

/**
 * The average actual-over-projected ratio for one position, one scoring base,
 * one season bucket. Null when the pool is too thin to be a baseline.
 *
 * WHY CENTERING IS A CORRECTNESS FIX, NOT A REFINEMENT.
 *
 * `mean_ratio` mixes two things that behave completely differently. One is the
 * question we want to ask, "is this player better than his peers against the
 * projection". The other is a property of the SOURCE at that position, and it
 * is large. Measured against 2024 and 2025 player_stats on 2026-09-01, the pool
 * average of the applied multiplier was:
 *
 *     QB 0.948   RB 1.004   WR 0.993   TE 1.029
 *
 * So every quarterback in the game was being marked down about 5% and every
 * tight end marked up about 3%, for no football reason at all. Positional WAR
 * exists to answer "which position should I spend on", and an 8-point tilt
 * between two positions is a direct corruption of that answer rather than a
 * rounding error in it.
 *
 * The gap is mostly structural. Receivers and tight ends post a genuine zero
 * far more often than quarterbacks do (measured: 30% of played WR weeks and 43%
 * of played TE weeks carry no PPR points at all, against 4% for QB), and a
 * ratio has a hard floor at 0 with only RATIO_CAP of headroom above. Dividing
 * by the position's own average removes exactly that shared component and
 * leaves the per-player part, which is the only part we ever meant to apply.
 *
 * Weighted by ratioWeight rather than by player, so the baseline is the average
 * GRADED WEEK at the position and a two-game sample cannot move it.
 */
export function positionBaselineRatio(
  entries: ReadonlyArray<{ ratioSum: number; ratioWeight: number }>,
  minPlayers: number = MIN_PLAYERS_FOR_BASELINE,
): number | null {
  let sum = 0;
  let weight = 0;
  let players = 0;
  for (const entry of entries) {
    if (!(entry.ratioWeight > 0)) continue;
    sum += entry.ratioSum;
    weight += entry.ratioWeight;
    players += 1;
  }
  if (players < minPlayers || weight <= 0) return null;
  const baseline = sum / weight;
  if (!Number.isFinite(baseline) || baseline <= 0) return null;
  return baseline;
}

/**
 * The multiplier the projection engines actually apply: the player's ratio,
 * expressed against his position's baseline, then shrunk toward 1.0 by his own
 * effective sample size, then clamped.
 *
 * A player exactly average for his position lands on exactly 1.0 whatever the
 * source's positional bias happens to be, which is the property the raw ratio
 * did not have.
 *
 * `baseline` null means the pool was too thin to center on, so the raw ratio is
 * used. That is a deliberate fall-back to the previous behavior rather than a
 * fall-back to neutral: with no baseline we still know the player's own figure,
 * we just cannot separate his part from his position's.
 */
export function centeredShrunkMultiplier(params: {
  meanRatio: number | null;
  ratioWeight: number;
  baseline: number | null;
  priorGames: number;
  minMultiplier: number;
  maxMultiplier: number;
}): number | null {
  const { meanRatio, ratioWeight, baseline, priorGames, minMultiplier, maxMultiplier } = params;
  if (meanRatio === null || !Number.isFinite(meanRatio)) return null;

  const centered = baseline === null ? meanRatio : meanRatio / baseline;
  if (!Number.isFinite(centered)) return null;

  const n = Math.max(0, ratioWeight);
  const denominator = n + priorGames;
  // priorGames is admin-editable and its floor is zero, so a player with no
  // ratio weight and no prior would divide by zero. He is neutral by definition.
  const raw = denominator > 0 ? (n * centered + priorGames) / denominator : 1;

  return Math.min(maxMultiplier, Math.max(minMultiplier, raw));
}

type ProjectionRow = {
  playerId: string;
  season: number;
  week: number;
  source: string;
  ppr: number | null;
  halfPpr: number | null;
  std: number | null;
  /** Defenders only: idp123 points from the projected stat line. Null otherwise. */
  idp123: number | null;
  /** The stored row says he was ruled out that week. */
  out?: boolean;
};

/**
 * Per-position figures within one source, over graded PLAYED weeks in PPR
 * (see the header comment for why PPR only: this is a glance-at-it scoreboard,
 * not another slice of the full per-scoring table).
 */
export type ProjectionAccuracyPositionSummary = {
  position: string;
  playersScored: number;
  weeksGraded: number;
  /** mean(|actual - projected|) over graded played weeks. Lower is better. */
  meanAbsoluteError: number | null;
  /** mean(actual - projected) over graded played weeks. The bias; 0 is unbiased. */
  meanError: number | null;
};

/**
 * One source's scoreboard line: pooled across every position, plus the same
 * four figures broken out per position. `rowsWritten` counts every row this
 * run inserted for this source (every season bucket and scoring basis, plus
 * the blended row), which is a different, larger number than `weeksGraded`
 * (graded PLAYED weeks in PPR only) on purpose: one is "how much we stored",
 * the other is "how much evidence backs the headline numbers".
 */
export type ProjectionAccuracySourceSummary = {
  source: string;
  playersScored: number;
  rowsWritten: number;
  weeksGraded: number;
  meanAbsoluteError: number | null;
  meanError: number | null;
  byPosition: ProjectionAccuracyPositionSummary[];
};

export type ProjectionAccuracyResult = {
  playersScored: number;
  rowsWritten: number;
  currentSeason: number;
  durationMs: number;
  /** One entry per source graded this run, e.g. 'sleeper' today, 'ffbeacon' once it ships. */
  perSource: ProjectionAccuracySourceSummary[];
};

export async function runCalculateProjectionAccuracy(
  supabase: ServiceClient,
  options: {
    currentSeason?: number;
    /** Read every season from the full tables, whatever is saved. */
    full?: boolean;
  } = {},
): Promise<ProjectionAccuracyResult> {
  const started = Date.now();
  const readAt = new Date(started).toISOString();

  // Both reads depend on nothing, so they start now. Either can fail while
  // another read is still being awaited; the no-op catch only stops that being
  // reported as unhandled. The failure still surfaces at its own await.
  const settingsPending = loadPowerPulseSettingsForJob(supabase);
  settingsPending.catch(() => {});
  const positionsPending = loadPositions(supabase);
  positionsPending.catch(() => {});

  const storedSeasons = await listProjectionSeasons(supabase);
  const settings = await settingsPending;
  const positions = await positionsPending;
  const { projections, actuals, newestSeason, unsaved } = await loadWeeks(
    supabase,
    storedSeasons,
    positions,
    options.full ?? false,
  );
  if (newestSeason === null) {
    return {
      playersScored: 0,
      rowsWritten: 0,
      currentSeason: 0,
      durationMs: Date.now() - started,
      perSource: [],
    };
  }

  // "Current season" is not a per-source concept, it is a calendar fact, so it
  // is picked once from every source's projections pooled together.
  const currentSeason = options.currentSeason ?? newestSeason;

  // Actuals and positions are not source-specific either: a player's real
  // stat line and his position do not depend on whose projection is being
  // graded against them, so both are loaded once and shared by every source.
  // Index actuals for O(1) join.
  const actualByKey = new Map<string, ActualRow>();
  for (const a of actuals) actualByKey.set(actualKey(a.playerId, a.season, a.week), a);

  const seasonWeightFor = (season: number): number => {
    const distance = currentSeason - season;
    if (distance <= 0) return settings.recency.currentSeason;
    if (distance === 1) return settings.recency.oneSeasonBack;
    if (distance === 2) return settings.recency.twoSeasonsBack;
    return settings.recency.olderSeasons;
  };

  // Group every projection row by source. Everything past this point runs
  // once PER SOURCE: the grading, the positional baseline, the shrunk
  // multiplier, all of it, because a figure measured against one source's
  // projections is only meaningful applied to that same source's rows.
  const bySource = new Map<string, ProjectionRow[]>();
  for (const p of projections) {
    const list = bySource.get(p.source) ?? [];
    list.push(p);
    bySource.set(p.source, list);
  }

  const allPlayers = new Set(projections.map((p) => p.playerId));
  const allInserts: Database["public"]["Tables"]["player_projection_accuracy"]["Insert"][] = [];
  const perSource: ProjectionAccuracySourceSummary[] = [];

  // Within the current season only, older weeks decay, and the clock they
  // decay against is the latest week that has actually been PLAYED. It is a
  // calendar fact rather than a per-source one, so it is read once, off the
  // stat rows, and shared. It was previously anchored on the latest week each
  // source had PROJECTED, which is week 18 from the day the season's rows are
  // published: week 1 then entered the blend at 0.5 ** (17 / 8) = 0.23 while a
  // prior-season game entered at 0.45, the reverse of the rule that the current
  // season outweighs the last one.
  const latestPlayed = latestPlayedWeek(actuals, currentSeason);

  // A ruled-out week has no stat row to say it is over, so the calendar does.
  // Without one, only weeks before the latest played week are taken as over.
  // A failed calendar read throws.
  const unfinishedFrom = projections.some((p) => p.out && p.season === currentSeason)
    ? ((await firstUnplayedWeek(supabase, currentSeason, null)) ?? latestPlayed ?? 1)
    : 1;
  const isFinished = (season: number, week: number): boolean =>
    season < currentSeason || week < unfinishedFrom;
  const halfLife = Math.max(1, settings.recency.currentSeasonHalfLifeWeeks);
  const weekWeightFor = (season: number, week: number): number =>
    season === currentSeason ? currentSeasonWeekWeight(week, latestPlayed, halfLife) : 1;

  for (const [source, sourceRows] of [...bySource].sort(([a], [b]) => a.localeCompare(b))) {

    // Group this source's rows by player.
    const byPlayer = new Map<string, ProjectionRow[]>();
    for (const p of sourceRows) {
      const list = byPlayer.get(p.playerId) ?? [];
      list.push(p);
      byPlayer.set(p.playerId, list);
    }

    /**
     * PASS ONE: grade every player, within this source. Nothing is turned
     * into a row yet, because a row's shrunk_multiplier depends on its
     * position's baseline, and a baseline cannot be known until every player
     * at that position, in this source, has been graded.
     */
    type Graded = {
      playerId: string;
      season: number | null;
      scoring: ScoringBase;
      position: string | null;
      acc: Accumulated;
    };
    const graded: Graded[] = [];

    for (const [playerId, rows] of byPlayer) {
      const position = positions.get(playerId) ?? null;

      for (const scoring of scoringKeysFor(position)) {
        // Per-season rows.
        const bySeason = new Map<number, ProjectionRow[]>();
        for (const row of rows) {
          const list = bySeason.get(row.season) ?? [];
          list.push(row);
          bySeason.set(row.season, list);
        }

        for (const [season, seasonRows] of bySeason) {
          const stats = accumulate(seasonRows, actualByKey, scoring, () => 1, isFinished);
          if (stats.weeksProjected === 0) continue;
          graded.push({ playerId, season, scoring, position, acc: stats });
        }

        // Blended row, recency-weighted. This is what the engine reads.
        const blended = accumulate(rows, actualByKey, scoring, (row) =>
          seasonWeightFor(row.season) * weekWeightFor(row.season, row.week),
        isFinished);
        if (blended.weeksProjected === 0) continue;
        graded.push({ playerId, season: null, scoring, position, acc: blended });
      }
    }

    /**
     * PASS TWO: one baseline per (source, season bucket, scoring, position).
     *
     * Bucketed by SOURCE first, because the positional bias being corrected
     * for is a property of the source, not of football: bucketed by SEASON,
     * because that bias is not constant across years even within one source;
     * and a per-season row centered on a blended baseline would be centered
     * on the wrong thing. The blended rows get their own blended baseline,
     * computed from the same recency-weighted numbers that built them.
     *
     * A null position gets no baseline. We cannot center a player on a
     * position we do not know he plays, and inventing one is worse than
     * leaving his raw ratio alone.
     */
    const baselineKey = (g: {
      season: number | null;
      scoring: ScoringBase;
      position: string | null;
    }) => (g.position === null ? null : `${source}|${g.season ?? "blended"}|${g.scoring}|${g.position}`);

    const pools = new Map<string, Accumulated[]>();
    for (const g of graded) {
      const key = baselineKey(g);
      if (key === null) continue;
      const pool = pools.get(key);
      if (pool) pool.push(g.acc);
      else pools.set(key, [g.acc]);
    }

    const baselines = new Map<string, number | null>();
    for (const [key, pool] of pools) baselines.set(key, positionBaselineRatio(pool));

    /** PASS THREE: rows, for this source. */
    const sourceInserts = graded.map((g) => {
      const key = baselineKey(g);
      const baseline = key === null ? null : (baselines.get(key) ?? null);
      return toInsert(g.playerId, g.season, g.scoring, g.position, g.acc, baseline, source, settings);
    });
    allInserts.push(...sourceInserts);

    perSource.push(
      summarizeSource(source, sourceRows, actualByKey, positions, byPlayer.size, sourceInserts.length),
    );
  }

  await replaceAccuracyRows(
    supabase,
    allInserts,
    new Date().toISOString(),
    options.full ? undefined : [...new Set(projections.map((p) => p.season))],
  );
  // After the rows readers need, so running out of time here costs only a
  // slower run tomorrow.
  for (const { season, weeks } of unsaved) {
    await saveFinishedSeason(supabase, season, weeks, GRADING_RULES, readAt);
  }

  return {
    playersScored: allPlayers.size,
    rowsWritten: allInserts.length,
    currentSeason,
    durationMs: Date.now() - started,
    perSource,
  };
}

/** shown_availability_rate and weeks_ruled_out come from migration 0411. */
type AccuracyInsert = Database["public"]["Tables"]["player_projection_accuracy"]["Insert"];

/** True when the write failed only because migration 0411 is not applied yet. */
function isMissingShownColumns(error: { code?: string; message?: string }): boolean {
  return error.code === "PGRST204" && /shown_availability_rate|weeks_ruled_out/.test(error.message ?? "");
}

/** Rows per upsert request. */
export const ACCURACY_WRITE_CHUNK = 500;

/**
 * Swap the table's contents for `rows` WITHOUT ever showing a reader a
 * partial table.
 *
 * The first version deleted every row and then inserted the new set in 500-row
 * chunks, so for the whole insert (tens of thousands of rows) Power Pulse,
 * Positional WAR and every lineup page read some players' reliability and
 * silently treated the rest as neutral. Now:
 *
 *   1. every row is UPSERTED on (player_id, season, scoring, source), which
 *      migration 0303 made one NULLS NOT DISTINCT unique index so the blended
 *      rows (season null) are covered too. A key keeps its old row until the
 *      new one replaces it in place, so no key is ever missing mid-run;
 *   2. every row is stamped with this run's `computed_at`, and only AFTER all
 *      upserts succeed are the rows NOT carrying that stamp deleted. Those are
 *      the players who fell out of the feed, which is what the wholesale delete
 *      existed to clear. A nightly run names `gradedSeasons`, and then a
 *      season it did not grade keeps every row it has. The blended rows are
 *      graded by every run.
 *
 * A failure part way leaves every key readable (old or new figures) and skips
 * the stale delete, so the next run finishes the job. Never throws away rows
 * it has not replaced.
 */
export async function replaceAccuracyRows(
  supabase: ServiceClient,
  rows: readonly AccuracyInsert[],
  runStamp: string,
  gradedSeasons?: readonly number[],
): Promise<void> {
  const stamped = rows.map((row) => ({ ...row, computed_at: runStamp }));
  // Set once the database says it has no shown-availability columns yet, so
  // the rest of the figures are still written.
  let withoutShown = false;
  for (let i = 0; i < stamped.length; i += ACCURACY_WRITE_CHUNK) {
    const chunk = stamped.slice(i, i + ACCURACY_WRITE_CHUNK);
    // Chunked with retry: a long run over tens of thousands of rows, and
    // Supabase's edge proxy occasionally drops a socket mid-stream. An upsert
    // is idempotent, so a retried chunk is safe.
    await withRetry(
      async () => {
        const write = () =>
          supabase.from("player_projection_accuracy").upsert(
            withoutShown
              ? chunk.map(({ shown_availability_rate: _rate, weeks_ruled_out: _weeks, ...row }) => row)
              : chunk,
            { onConflict: "player_id,season,scoring,source", ignoreDuplicates: false },
          );
        let { error } = await write();
        if (error && !withoutShown && isMissingShownColumns(error)) {
          console.warn("player_projection_accuracy has no shown availability columns yet (migration 0411)");
          withoutShown = true;
          ({ error } = await write());
        }
        if (error) throw error;
      },
      { label: `player_projection_accuracy upsert ${i}` },
    );
  }

  await withRetry(
    async () => {
      const stale = supabase
        .from("player_projection_accuracy")
        .delete()
        .neq("computed_at", runStamp);
      const { error } = await (gradedSeasons
        ? stale.or(`season.is.null,season.in.(${gradedSeasons.join(",")})`)
        : stale);
      if (error) throw error;
    },
    { label: "player_projection_accuracy stale delete" },
  );
}

/**
 * The scoreboard line for one source: PPR, graded PLAYED weeks only, mean
 * absolute error and mean error (bias), pooled and per position.
 *
 * Deliberately a flat, unweighted pass over the raw comparisons rather than a
 * reuse of the recency-weighted `Accumulated` figures above. Those exist to
 * build the shrunk_multiplier the projection engines apply, which is meant to
 * emphasize recent games on purpose. This summary answers a different
 * question, "how has this source actually done", and an honest answer to that
 * counts every graded week once, not decayed by how long ago it happened.
 *
 * Defenders are SKIPPED here, by construction: their rows carry no PPR figure
 * (row.ppr is null for every defender), so the PPR scoreboard never sees them.
 * Their record is graded on idp123 and lives in the per-player rows above;
 * mixing an idp123 error into a PPR mean would blend two scales into one number.
 */
function summarizeSource(
  source: string,
  rows: ProjectionRow[],
  actualByKey: Map<string, ActualRow>,
  positions: Map<string, string>,
  playersScored: number,
  rowsWritten: number,
): ProjectionAccuracySourceSummary {
  type Bucket = { players: Set<string>; weeksGraded: number; absDiffSum: number; diffSum: number };
  const newBucket = (): Bucket => ({ players: new Set(), weeksGraded: 0, absDiffSum: 0, diffSum: 0 });

  const pooled = newBucket();
  const byPosition = new Map<string, Bucket>();

  for (const row of rows) {
    const projected = row.ppr;
    if (projected === null || projected <= 0) continue;

    const actualRow = actualByKey.get(`${row.playerId}|${row.season}|${row.week}`);
    if (!actualRow || actualRow.gp <= 0) continue; // not played, or not yet played: not gradeable

    const actual = actualRow.ppr ?? 0;
    const diff = actual - projected;
    const abs = Math.abs(diff);

    pooled.players.add(row.playerId);
    pooled.weeksGraded += 1;
    pooled.absDiffSum += abs;
    pooled.diffSum += diff;

    const position = positions.get(row.playerId);
    if (position) {
      const bucket = byPosition.get(position) ?? newBucket();
      bucket.players.add(row.playerId);
      bucket.weeksGraded += 1;
      bucket.absDiffSum += abs;
      bucket.diffSum += diff;
      byPosition.set(position, bucket);
    }
  }

  const summarize = (b: Bucket): Omit<ProjectionAccuracyPositionSummary, "position"> => ({
    playersScored: b.players.size,
    weeksGraded: b.weeksGraded,
    meanAbsoluteError: b.weeksGraded > 0 ? round(b.absDiffSum / b.weeksGraded, 3) : null,
    meanError: b.weeksGraded > 0 ? round(b.diffSum / b.weeksGraded, 3) : null,
  });

  // `playersScored` at the top level is the source's coverage: every player it
  // published a projection for. The pooled bucket's own player count (how many
  // actually contributed a graded week) is a narrower, different number, so it
  // is taken by name rather than spread, to avoid silently overwriting coverage
  // with evidence.
  const pooledSummary = summarize(pooled);
  return {
    source,
    playersScored,
    rowsWritten,
    weeksGraded: pooledSummary.weeksGraded,
    meanAbsoluteError: pooledSummary.meanAbsoluteError,
    meanError: pooledSummary.meanError,
    byPosition: [...byPosition.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([position, bucket]) => ({ position, ...summarize(bucket) })),
  };
}

/**
 * The latest week of `season` with a stat row for a game actually played.
 * Null when nothing in that season has been played yet, which makes every
 * current-season week weigh its full 1.0 until the first game lands.
 */
export function latestPlayedWeek(
  actuals: ReadonlyArray<{ season: number; week: number; gp: number }>,
  season: number,
): number | null {
  let latest: number | null = null;
  for (const a of actuals) {
    if (a.season !== season || a.gp <= 0) continue;
    if (latest === null || a.week > latest) latest = a.week;
  }
  return latest;
}

/**
 * Within-season decay: a game's weight halves every `halfLifeWeeks` measured
 * back from the latest PLAYED week. The most recent played week is always 1.0,
 * a week ahead of the anchor (projected, not yet played) is also 1.0 rather
 * than being inflated, and an unknown anchor decays nothing.
 */
export function currentSeasonWeekWeight(
  week: number,
  latestPlayedWeek: number | null,
  halfLifeWeeks: number,
): number {
  if (latestPlayedWeek === null) return 1;
  const halfLife = Math.max(1, halfLifeWeeks);
  const age = Math.max(0, latestPlayedWeek - week);
  return 0.5 ** (age / halfLife);
}

type Accumulated = {
  weeksProjected: number;
  weeksPlayed: number;
  weeksBeat: number;
  weightProjected: number;
  weightPlayed: number;
  weightBeat: number;
  ratioSum: number;
  ratioWeight: number;
  ratioSqSum: number;
  diffSum: number;
  diffWeight: number;
  /** Finished weeks he was ruled out, and how much of their weight he played. */
  weeksRuledOut: number;
  weightRuledOut: number;
  weightRuledOutPlayed: number;
};

/** Exported for the test. */
export function accumulate(
  rows: ProjectionRow[],
  actualByKey: Map<string, ActualRow>,
  scoring: ScoringBase,
  weightOf: (row: ProjectionRow) => number,
  isFinished: (season: number, week: number) => boolean,
): Accumulated {
  const acc: Accumulated = {
    weeksProjected: 0,
    weeksPlayed: 0,
    weeksBeat: 0,
    weightProjected: 0,
    weightPlayed: 0,
    weightBeat: 0,
    ratioSum: 0,
    ratioWeight: 0,
    ratioSqSum: 0,
    diffSum: 0,
    diffWeight: 0,
    weeksRuledOut: 0,
    weightRuledOut: 0,
    weightRuledOutPlayed: 0,
  };
  // A defender's week can arrive once from each tagged set; count it once.
  const ruledOut = new Set<string>();

  for (const row of rows) {
    const projected = pick(row, scoring);
    if (projected === null || projected <= 0) {
      const weekKey = `${row.season}|${row.week}`;
      if (!row.out || ruledOut.has(weekKey) || !isFinished(row.season, row.week)) continue;
      const weight = weightOf(row);
      if (weight <= 0) continue;
      ruledOut.add(weekKey);
      acc.weeksRuledOut += 1;
      acc.weightRuledOut += weight;
      if ((actualByKey.get(`${row.playerId}|${weekKey}`)?.gp ?? 0) > 0) {
        acc.weightRuledOutPlayed += weight;
      }
      continue;
    }

    const actualRow = actualByKey.get(`${row.playerId}|${row.season}|${row.week}`);
    // Missed weeks were given a row with no game played when they were loaded
    // (withMissedWeeks). What is still without one cannot be graded in either
    // direction: the week is not over, its stats are not in, his team did not
    // play, he was on no active roster all season, or the row was backfilled.
    const graded = gradeProjectedWeek(
      projected,
      actualRow && { gp: actualRow.gp, points: pick(actualRow, scoring) },
    );
    if (!graded) continue;

    const weight = weightOf(row);
    if (weight <= 0) continue;

    acc.weeksProjected += 1;
    acc.weightProjected += weight;

    const { played, actual } = graded;

    if (played) {
      acc.weeksPlayed += 1;
      acc.weightPlayed += weight;
    }
    // A projected week the player missed counts as a miss, not as absent.
    if (graded.beat) {
      acc.weeksBeat += 1;
      acc.weightBeat += weight;
    }

    if (played) {
      acc.diffSum += (actual - projected) * weight;
      acc.diffWeight += weight;
      if (projected >= MIN_PROJECTION_FOR_RATIO) {
        const ratio = Math.min(RATIO_CAP, actual / projected);
        acc.ratioSum += ratio * weight;
        acc.ratioSqSum += ratio * ratio * weight;
        acc.ratioWeight += weight;
      }
    }
  }

  return acc;
}

/** Exported for the test. */
export function toInsert(
  playerId: string,
  season: number | null,
  scoring: ScoringBase,
  position: string | null,
  acc: Accumulated,
  /** His position's average ratio, or null when the pool was too thin to use. */
  baseline: number | null,
  source: string,
  settings: PowerPulseSettings,
): AccuracyInsert {
  const meanRatio = acc.ratioWeight > 0 ? acc.ratioSum / acc.ratioWeight : null;

  // Weighted population variance of the ratio. Measured on the RAW ratio, since
  // centering divides every week by the same constant and would rescale a
  // spread that lib/power-pulse/project.ts reads as a coefficient of variation
  // of points. Volatility is a property of the player, not of his peers.
  let ratioStdev: number | null = null;
  if (meanRatio !== null && acc.ratioWeight > 0) {
    const meanSq = acc.ratioSqSum / acc.ratioWeight;
    const variance = Math.max(0, meanSq - meanRatio * meanRatio);
    ratioStdev = Math.sqrt(variance);
  }

  // Centered on his position, then empirical Bayes shrinkage toward neutral by
  // effective sample size, then clamped.
  const shrunk = centeredShrunkMultiplier({
    meanRatio,
    ratioWeight: acc.ratioWeight,
    baseline,
    priorGames: settings.reliability.priorGames,
    minMultiplier: settings.reliability.minMultiplier,
    maxMultiplier: settings.reliability.maxMultiplier,
  });

  return {
    player_id: playerId,
    season,
    scoring,
    position,
    source,
    weeks_projected: acc.weeksProjected,
    weeks_played: acc.weeksPlayed,
    weeks_beat: acc.weeksBeat,
    beat_rate: acc.weightProjected > 0 ? round(acc.weightBeat / acc.weightProjected, 4) : null,
    mean_ratio: meanRatio === null ? null : round(meanRatio, 4),
    shrunk_multiplier: shrunk === null ? null : round(shrunk, 4),
    mean_diff: acc.diffWeight > 0 ? round(acc.diffSum / acc.diffWeight, 3) : null,
    ratio_stdev: ratioStdev === null ? null : round(ratioStdev, 4),
    availability_rate:
      acc.weightProjected > 0 ? round(acc.weightPlayed / acc.weightProjected, 4) : null,
    shown_availability_rate:
      acc.weightProjected + acc.weightRuledOut > 0
        ? round(
            (acc.weightPlayed + acc.weightRuledOutPlayed) /
              (acc.weightProjected + acc.weightRuledOut),
            4,
          )
        : null,
    weeks_ruled_out: acc.weeksRuledOut,
    sample_weight: round(acc.weightProjected, 3),
    computed_at: new Date().toISOString(),
  };
}

function pick(
  row: { ppr: number | null; halfPpr: number | null; std: number | null; idp123: number | null },
  scoring: ScoringBase,
): number | null {
  if (scoring === "idp123") return row.idp123;
  if (scoring === "pts_half_ppr") return row.halfPpr;
  if (scoring === "pts_std") return row.std;
  return row.ppr;
}

/** Positions whose projection rows are graded on idp123 from the stat line. */
const DEFENDER_POSITIONS = new Set(["DL", "LB", "DB"]);

/**
 * What a saved week's figures were built with. A finished season saved under
 * other rules is read from the full tables again. Raise the version after a
 * change to projectedIdp123, actualIdp123, readProjectionRows or
 * withMissedWeeks that this text would not show.
 */
export const GRADING_RULES = JSON.stringify({
  version: 1,
  ruledOutFrom: RULED_OUT_FROM_SEASON,
  idp123: IDP123,
});

/** One projection row, tagged by which of the two graded sets it belongs to. */
type TaggedProjection = { kind: "offense" | "defender"; row: ProjectionRow };

/** A stored projection row as the grading reads it. Exported for the test. */
export function readProjectionRows(
  rows: ReadonlyArray<{
    id: string;
    player_id: string | null;
    season: number | string;
    week: number | string;
    source: string;
    projected_pts_ppr: unknown;
    projected_pts_half_ppr: unknown;
    projected_pts_std: unknown;
    stat_line: unknown;
    availability?: string | null;
    team?: string | null;
  }>,
): ProjectedWeek[] {
  const out: ProjectedWeek[] = [];
  for (const row of rows) {
    if (!row.player_id) continue;
    out.push({
      id: row.id,
      playerId: row.player_id,
      season: Number(row.season),
      week: Number(row.week),
      source: row.source,
      ppr: numOrNull(row.projected_pts_ppr),
      halfPpr: numOrNull(row.projected_pts_half_ppr),
      std: numOrNull(row.projected_pts_std),
      idp123: projectedIdp123(row.stat_line),
      out: row.availability === "out" && Number(row.season) >= RULED_OUT_FROM_SEASON,
      team: row.team ?? null,
    });
  }
  return out;
}

/**
 * Split projected weeks into the offense set and the defender set: offense is
 * every row with a PPR figure (a row with none grades on no offensive base),
 * defender is every row whose player is DL, LB or DB, whatever its PPR column
 * holds. A row meeting both lands in both. Pure, exported for the test.
 */
export function tagProjectionRows(
  rows: readonly ProjectedWeek[],
  positions: ReadonlyMap<string, string>,
): TaggedProjection[] {
  const out: TaggedProjection[] = [];
  for (const { id: _id, team: _team, ...row } of rows) {
    if (row.ppr !== null) out.push({ kind: "offense", row: { ...row, idp123: null } });
    if (DEFENDER_POSITIONS.has(positions.get(row.playerId) ?? "")) {
      out.push({ kind: "defender", row: { ...row, ppr: null, halfPpr: null, std: null } });
    }
  }
  return out;
}

/**
 * Rows per page for the projection and actual scans. Half the old 1,000,
 * because a page's cost is nearly all random heap reads and the statement
 * timeout judges the single worst page.
 */
const SCAN_PAGE = 500;

/** How many weeks of projections are read at the same time. */
const WEEK_READS = 4;

type LoadedWeeks = {
  /** Offense first, then defenders, each in ascending row id order. */
  projections: ProjectionRow[];
  actuals: ActualRow[];
  /** The newest season with a projection to grade. Null when there is none. */
  newestSeason: number | null;
  /** Finished seasons this run read in full, to be saved for the next one. */
  unsaved: Array<{ season: number; weeks: SeasonWeeks }>;
};

/**
 * Every projected week and the stat lines to grade it against. The row order is
 * part of the result: accumulate() sums floats in the order it is given, so a
 * season must land in the same places whichever store it came from.
 */
async function loadWeeks(
  supabase: ServiceClient,
  seasons: readonly number[],
  positions: ReadonlyMap<string, string>,
  full: boolean,
): Promise<LoadedWeeks> {
  const saved = seasons.length > 1 ? await listFinishedSeasons(supabase) : null;
  const projected: ProjectedWeek[] = [];
  const actuals: ActualRow[] = [];
  const unsaved: LoadedWeeks["unsaved"] = [];
  let newestSeason: number | null = null;

  for (const season of seasons) {
    const finished = newestSeason !== null;
    let weeks =
      finished && !full
        ? await loadFinishedSeason(supabase, saved?.get(season), GRADING_RULES)
        : null;
    if (!weeks) {
      const rows = await loadProjections(supabase, season);
      const gradeable = tagProjectionRows(rows, positions).length > 0;
      weeks = { projected: rows, actuals: gradeable ? await loadActuals(supabase, season) : [] };
      weeks = await withMissedWeeks(supabase, season, weeks, finished);
      // With nothing to grade, the stats were not read, so there is no whole
      // season to save.
      if (finished && saved && gradeable) unsaved.push({ season, weeks });
      if (gradeable && !finished) newestSeason = season;
    }
    for (const row of weeks.projected) projected.push(row);
    for (const row of weeks.actuals) actuals.push(row);
  }

  // Ids are lowercase uuids, so text order is the database's id order.
  projected.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const tagged = tagProjectionRows(projected, positions);
  const projections: ProjectionRow[] = [];
  for (const t of tagged) if (t.kind === "offense") projections.push(t.row);
  for (const t of tagged) if (t.kind === "defender") projections.push(t.row);
  return { projections, actuals, newestSeason, unsaved };
}

/**
 * The season with a row added, no game played, for each projected week a player
 * missed and the feed sent nothing for. The calendar and the schedule are read
 * only when there is such a week to settle, and a failed read throws. With no
 * calendar to say which weeks are over, none is taken as missed.
 *
 * A season before RULED_OUT_FROM_SEASON comes back unchanged. Its projections
 * were backfilled with the team the player was on later, so "his team played"
 * would charge him with games from before he joined it.
 */
async function withMissedWeeks(
  supabase: ServiceClient,
  season: number,
  weeks: SeasonWeeks,
  seasonIsOver: boolean,
): Promise<SeasonWeeks> {
  if (season < RULED_OUT_FROM_SEASON) return weeks;
  const withoutStats = projectedWeeksWithoutStats(weeks.projected, weeks.actuals);
  if (withoutStats.length === 0) return weeks;
  const liveWeek = seasonIsOver ? null : await firstUnplayedWeek(supabase, season, null);
  if (!seasonIsOver && liveWeek === null) return weeks;
  const settled = await withRetry(() => loadSettledWeeks(supabase, season, liveWeek), {
    label: `accuracy settled weeks ${season}`,
  });
  const missed = missedWeekActuals(withoutStats, settled);
  return { projected: weeks.projected, actuals: [...weeks.actuals, ...missed] };
}

/** Every season with a regular season projection, newest first. */
async function listProjectionSeasons(supabase: ServiceClient): Promise<number[]> {
  const out: number[] = [];
  for (;;) {
    const before = out.at(-1);
    const next = await withRetry(
      async () => {
        let q = supabase
          .from("player_weekly_projections")
          .select("season")
          .eq("season_type", "regular")
          .not("player_id", "is", null);
        if (before !== undefined) q = q.lt("season", before);
        const { data, error } = await q.order("season", { ascending: false }).limit(1);
        if (error) throw new Error(`accuracy season list failed: ${error.message}`);
        return data?.[0] ?? null;
      },
      { label: "accuracy season list" },
    );
    if (!next) return out;
    out.push(Number(next.season));
  }
}

/** Each source of one season with the first and last week it covers. */
async function listSeasonSources(
  supabase: ServiceClient,
  season: number,
): Promise<Array<{ source: string; from: number; to: number }>> {
  const edge = (column: "source" | "week", source: string | null, ascending: boolean, after = "") =>
    withRetry(
      async () => {
        let q = supabase
          .from("player_weekly_projections")
          .select("source, week")
          .eq("season", season)
          .eq("season_type", "regular")
          .not("player_id", "is", null);
        q = source === null ? q.gt("source", after) : q.eq("source", source);
        const { data, error } = await q.order(column, { ascending }).limit(1);
        if (error) throw new Error(`accuracy source list failed: ${error.message}`);
        return data?.[0] ?? null;
      },
      { label: `accuracy sources ${season}` },
    );

  const out: Array<{ source: string; from: number; to: number }> = [];
  for (let after = ""; ; ) {
    const next = await edge("source", null, true, after);
    if (!next) return out;
    const { source } = next;
    const [first, last] = [await edge("week", source, true), await edge("week", source, false)];
    out.push({ source, from: Number(first?.week), to: Number(last?.week) });
    after = source;
  }
}

/**
 * One season of every source's projections, one source and week at a time. That
 * follows the table's unique key (source, season_type, season, week,
 * sleeper_player_id), so a page visits only rows it returns. Walking a season
 * by row id would pass over every other season to find them.
 */
async function loadProjections(supabase: ServiceClient, season: number): Promise<ProjectedWeek[]> {
  const parts = (await listSeasonSources(supabase, season)).flatMap(({ source, from, to }) =>
    Array.from({ length: to - from + 1 }, (_, i) => ({ source, week: from + i })),
  );
  const pages = await mapWithConcurrency(parts, WEEK_READS, async ({ source, week }) => {
    const out: ProjectedWeek[] = [];
    for (let after: string | null = null; ; ) {
      const cursor: string | null = after;
      const data = await withRetry(
        async () => {
          let q = supabase
            .from("player_weekly_projections")
            .select(
              "id, player_id, sleeper_player_id, season, week, source, projected_pts_ppr, projected_pts_half_ppr, projected_pts_std, stat_line, availability, team",
            )
            .eq("source", source)
            .eq("season_type", "regular")
            .eq("season", season)
            .eq("week", week)
            .not("player_id", "is", null)
            // Unique within one source's week, so no page repeats or skips a row.
            .order("sleeper_player_id", { ascending: true });
          if (cursor !== null) q = q.gt("sleeper_player_id", cursor);
          const { data: page, error } = await q.limit(SCAN_PAGE);
          // Thrown INSIDE the retry, so a statement timeout is retried.
          if (error) throw new Error(`accuracy projection load failed: ${error.message}`);
          return page ?? [];
        },
        { label: `accuracy projections ${source} ${season} week ${week}` },
      );
      out.push(...readProjectionRows(data));
      if (data.length < SCAN_PAGE) return out;
      after = data[data.length - 1].sleeper_player_id;
    }
  });
  return pages.flat();
}

/**
 * The offensive columns plus the typed IDP columns idp123 weights (migration
 * 0296). A literal so the client types the row; the IDP list must match
 * IDP_PRESETS.idp123's idp keys, which the test holds.
 */
export const ACTUAL_SELECT =
  "id, player_id, season, week, gp, pts_ppr, pts_half_ppr, pts_std, idp_tkl, idp_tkl_solo, idp_tkl_ast, idp_tkl_loss, idp_sack, idp_sack_yd, idp_qb_hit, idp_int, idp_int_ret_yd, idp_pass_def, idp_pass_def_3p, idp_ff, idp_fum_rec, idp_fum_ret_yd, idp_def_td, idp_safe, idp_blk_kick";

/**
 * Every stat row of the season. A read of defenders alone was tried for the
 * seasons only defenders are graded in, and reverted: a special teams week with
 * no defensive snap stopped counting as a game played.
 */
async function loadActuals(supabase: ServiceClient, season: number): Promise<ActualRow[]> {
  return readByIdRanges(async (lower, upper) => {
    const out: ActualRow[] = [];
    for (let lastId = ""; ; ) {
      const data = await withRetry(
        async () => {
          let q = supabase
            .from("player_stats")
            .select(ACTUAL_SELECT)
            .eq("season_type", "regular")
            .eq("season", season);
          if (upper) q = q.lte("id", upper);
          const { data: page, error } = await q
            .order("id", { ascending: true })
            .gt("id", lastId || lower)
            .limit(SCAN_PAGE);
          // Thrown inside the retry so a statement timeout is actually retried.
          if (error) throw new Error(`accuracy actual load failed: ${error.message}`);
          return page ?? [];
        },
        { label: `accuracy actuals after ${lastId || lower}` },
      );
      if (data.length === 0) break;
      lastId = data[data.length - 1].id;
      for (const row of data) {
        if (!row.player_id) continue;
        out.push({
          playerId: row.player_id,
          season: Number(row.season),
          week: Number(row.week),
          gp: Number(row.gp ?? 0),
          ppr: numOrNull(row.pts_ppr),
          halfPpr: numOrNull(row.pts_half_ppr),
          std: numOrNull(row.pts_std),
          idp123: actualIdp123(row as unknown as Record<string, unknown>),
        });
      }
      if (data.length < SCAN_PAGE) break;
    }
    return out;
  });
}

async function loadPositions(supabase: ServiceClient): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let lastId = ""; ; ) {
    const { data, error } = await withRetry(
      async () =>
        await supabase
          .from("players")
          .select("id, position")
          .order("id", { ascending: true })
          .gt("id", lastId || ZERO_UUID)
          .limit(PAGE),
      { label: `accuracy positions after ${lastId || "start"}` },
    );
    if (error) throw new Error(`accuracy position load failed: ${error.message}`);
    if (!data || data.length === 0) break;
    lastId = data[data.length - 1].id;
    for (const row of data) out.set(row.id, row.position);
    if (data.length < PAGE) break;
  }
  return out;
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function round(value: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}
