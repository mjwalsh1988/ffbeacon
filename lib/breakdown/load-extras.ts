/**
 * The forward-looking, reliability, and market reads for a Beacon Breakdown.
 *
 * Three rules shape this file.
 *
 * ONE MODEL, NOT TWO. Projections run through lib/power-pulse/project.ts, the
 * same pure function the Power Pulse page and the FAAB calculator use. A second
 * copy of that math would drift, and the first symptom would be a Breakdown that
 * disagrees with the Power Pulse page it links to. We build `scoringSettings`
 * from `scoringSettingsForFormat` (lib/league-scoring.ts) because there is no
 * league here: that helper builds a minimal `{ rec }` map from the reader's
 * active format, deliberately too thin for `scoreStatMap`'s exact dot product
 * to accept, so `scoreWithFallback` reads the stored pts_ppr / pts_half_ppr /
 * pts_std column for the active format instead of a league's dot product.
 * Passing `null` there used to make `closestScoringBase(null)` fall to
 * `pts_std` for every reader, which is the latent defect the helper fixes.
 * Every other adjustment (opponent strength, reliability, availability,
 * injury, variance) applies exactly as it does inside a league.
 *
 * BOTH PLAYERS IN ONE QUERY. The original breakdown fired three queries per
 * player. Adding projections, accuracy, defensive splits, market snapshots, and
 * value history per player would have turned a two-player page into twenty-odd
 * round trips. Every read here takes both ids at once.
 *
 * NO SLEEPER CALL. Resolving "what week is it" through Sleeper's state endpoint
 * would put an uncached external fetch on a public page's critical path. We
 * already store everything needed to answer it: the newest projected season, and
 * the newest week anybody actually played. Both are indexed lookups. The read
 * itself is resolveSeasonClock, which lives in lib/start-sit/clock.ts and is
 * re-exported below so every existing importer of this module keeps working.
 *
 * EVERY PROJECTION READ NAMES ITS SOURCE. `player_weekly_projections` and
 * `player_projection_accuracy` both hold an ffbeacon row beside every sleeper
 * one (lib/projections/source-constants.ts), so an unfiltered read is not
 * merely stale, it is ambiguous: `loadProjectionRows` keys a Map by
 * (player, week) with no tiebreak, so whichever row Postgres happened to
 * return last would silently decide what the page said. The source comes from
 * resolveProjectionSourceForWindow (lib/projections/source.ts), which makes no
 * query at all while the feature is off, so the whole page follows the site
 * onto our own engine the day an admin turns it on.
 */

import { OFFENSE_POSITIONS } from "@/lib/site";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import type { Database } from "@/lib/database.types";
import type { ScoringKey } from "@/lib/player-profile";
import {
  closestScoringBase,
  isUsableScoring,
  scoringSettingsForFormat,
  type ScoringSettings,
} from "@/lib/league-scoring";
import { loadDefenseSplits, type DefenseRow, type ProjectionRow } from "@/lib/power-pulse/load";
import { projectPlayerWeek, reliabilityMultiplier } from "@/lib/power-pulse/project";
import { DEFAULT_POWER_PULSE_SETTINGS, type PowerPulseSettings } from "@/lib/power-pulse/default-settings";
import { type PulsePosition } from "@/lib/power-pulse/types";
import { defenseSeasonsFor } from "@/lib/projections/defense-seasons";
import { resolveProjectionSourceForWindow } from "@/lib/projections/source";
import { SLEEPER_SOURCE } from "@/lib/projections/source-constants";
import { loadShownAvailability } from "@/lib/projections/shown-availability";
import {
  loadSettledWeeks,
  RULED_OUT_FROM_SEASON,
  teamWeekIsSettled,
  type SettledWeeks,
} from "@/lib/settled-weeks";
import {
  EMPTY_GAME_ENVIRONMENT,
  loadGameEnvironment,
  type GameEnvironment,
} from "@/lib/nfl-game-environment";
import { teamGameState } from "@/lib/game-day";
import { detectOnBye } from "@/lib/start-sit/load";
import { resolveSeasonClock, type SeasonClock } from "@/lib/start-sit/clock";
import { weekStatus } from "@/lib/start-sit/week-status";
import type {
  BreakdownRead,
  BreakdownExtras,
  BreakdownMarket,
  BreakdownProjection,
  BreakdownReliability,
  ProjectedWeekPoint,
  ReliabilityWeek,
} from "./types";

// Re-exported so every existing importer of resolveSeasonClock and SeasonClock
// keeps resolving through this module after the move to lib/start-sit/clock.ts.
export { resolveSeasonClock, type SeasonClock };

type AnySupabase =
  | SupabaseClient<Database>
  | Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

/** The scoring base name used by the derived tables keyed by base, not format. */
type ScoringBase = "pts_ppr" | "pts_half_ppr" | "pts_std";

/** A player, reduced to what the extras loader needs. */
export type ExtrasSubject = {
  id: string;
  position: string;
  team: string | null;
  injuryStatus: string | null;
  overallRank: number | null;
};

export type ExtrasContext = {
  scoringKey: ScoringKey;
  formatConfigId: string | null;
  valueSource: string | null;
  /** Drives which of Sleeper's ADP flavors we read. */
  isDynasty: boolean;
  isSuperflex: boolean;
  /** Points added per projected reception in a TE-premium format. */
  tePremiumPerReception: number;
  /**
   * A connected league's scoring_settings. When usable it scores the weekly
   * projections and picks the base for accuracy and defense splits. ADP and the
   * reliability weeks stay on `scoringKey`, which reads stored columns.
   */
  leagueScoring?: ScoringSettings | null;
};

/**
 * Sleeper publishes an 18-week regular season. Also the last week the
 * projection loop below walks to; kept here rather than imported from
 * lib/start-sit/clock.ts because that module's copy is a private constant
 * resolveSeasonClock owns for its own currentWeek clamp.
 */
const MAX_WEEK = 18;

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function scoringBaseFor(key: ScoringKey): ScoringBase {
  return key;
}

/**
 * The inverse of lib/player-profile.ts scoringKeyForType, needed because
 * ExtrasContext already carries the resolved ScoringKey (not a format_configs
 * row) and scoringSettingsForFormat wants the format_configs scoring_type
 * shape. No new query: everything scoringSettingsForFormat needs is already on
 * ExtrasContext.
 */
function scoringTypeForKey(key: ScoringKey): string {
  if (key === "pts_half_ppr") return "half_ppr";
  if (key === "pts_std") return "standard";
  return "ppr";
}

/**
 * The scoring map handed to projectPlayerWeek so a PPR reader's WR gets
 * pts_ppr and not pts_std. See scoringSettingsForFormat in
 * lib/league-scoring.ts for why this is deliberately too thin for the exact
 * dot-product path: this page has no league scoring_settings, only a format.
 */
export function scoringSettingsForContext(context: ExtrasContext): ScoringSettings {
  if (context.leagueScoring && isUsableScoring(context.leagueScoring)) return context.leagueScoring;
  return scoringSettingsForFormat({
    scoring_type: scoringTypeForKey(context.scoringKey),
    te_premium_bonus: context.tePremiumPerReception,
  });
}

/** Weekly projections for both players from `fromWeek` on, in one paged read. */
async function loadProjectionRows(
  db: SupabaseClient<Database>,
  playerIds: string[],
  season: number,
  fromWeek: number,
  source: string,
  onReadFailed: (read: BreakdownRead) => void,
  /**
   * Filled with each row's stored availability, keyed player:week. Kept beside
   * the rows: on a ProjectionRow it would also change the injury discount.
   */
  availability: Map<string, string>,
): Promise<Map<string, Map<number, ProjectionRow>>> {
  const out = new Map<string, Map<number, ProjectionRow>>();
  if (playerIds.length === 0) return out;

  // Ordered by id so pages neither overlap nor skip. A failed read shows no
  // projection rather than some weeks of one.
  let rows;
  try {
    rows = await fetchAllRows("breakdown projections", (from, to) =>
      db
        .from("player_weekly_projections")
        .select(
          "player_id, week, team, opponent, stat_line, projected_pts_ppr, projected_pts_half_ppr, projected_pts_std, availability",
        )
        .eq("season", season)
        .eq("season_type", "regular")
        // NOT OPTIONAL: the Map below is keyed (player, week) with no tiebreak,
        // so two sources' rows would silently race to decide the page.
        .eq("source", source)
        .gte("week", fromWeek)
        .in("player_id", playerIds)
        .order("id", { ascending: true })
        .range(from, to),
    );
  } catch (err) {
    console.error("[breakdown] projection read failed", err);
    onReadFailed("projections");
    return out;
  }
  for (const row of rows) {
    if (!row.player_id) continue;
    if (row.availability) availability.set(`${row.player_id}:${Number(row.week)}`, row.availability);
    const byWeek = out.get(row.player_id) ?? new Map<number, ProjectionRow>();
    byWeek.set(Number(row.week), {
      playerId: row.player_id,
      week: Number(row.week),
      opponent: row.opponent,
      team: row.team,
      statLine: (row.stat_line as Record<string, unknown> | null) ?? null,
      ppr: numOrNull(row.projected_pts_ppr),
      halfPpr: numOrNull(row.projected_pts_half_ppr),
      std: numOrNull(row.projected_pts_std),
    });
    out.set(row.player_id, byWeek);
  }
  return out;
}

type AccuracyRecord = {
  shrunkMultiplier: number | null;
  beatRate: number | null;
  availabilityRate: number | null;
  ratioStdev: number | null;
  meanDiff: number | null;
  weeksPlayed: number;
  weeksProjected: number;
};

/** The blended (season IS NULL) reliability row for both players, one read. */
async function loadAccuracyRows(
  db: SupabaseClient<Database>,
  playerIds: string[],
  scoring: ScoringBase,
  source: string,
  onReadFailed: (read: BreakdownRead) => void,
): Promise<Map<string, AccuracyRecord>> {
  const out = new Map<string, AccuracyRecord>();
  if (playerIds.length === 0) return out;

  const { data, error } = await db
    .from("player_projection_accuracy")
    .select(
      "player_id, shrunk_multiplier, beat_rate, availability_rate, ratio_stdev, mean_diff, weeks_played, weeks_projected",
    )
    .eq("scoring", scoring)
    // Scoped to the SAME source the projections are read from. A reliability
    // multiplier measures how one engine's numbers have landed, and applying
    // it to the other engine's numbers is not a smaller error than reading the
    // wrong column: it is the same error with a plausible answer.
    .eq("source", source)
    .is("season", null)
    .in("player_id", playerIds);
  if (error) {
    console.error("[breakdown] reliability read failed", error);
    onReadFailed("reliability");
  }

  for (const row of data ?? []) {
    out.set(row.player_id, {
      shrunkMultiplier: numOrNull(row.shrunk_multiplier),
      beatRate: numOrNull(row.beat_rate),
      availabilityRate: numOrNull(row.availability_rate),
      ratioStdev: numOrNull(row.ratio_stdev),
      meanDiff: numOrNull(row.mean_diff),
      weeksPlayed: Number(row.weeks_played ?? 0),
      weeksProjected: Number(row.weeks_projected ?? 0),
    });
  }
  return out;
}

/** One week of one player while the reliability read is being assembled. */
export type ReliabilityWeekBucket = {
  projected: number | null;
  actual: number | null;
  /** A stats row with a game played. */
  played: boolean;
  /** Any stats row at all for the week, played or not. */
  hasStatRow: boolean;
  /** The team he was projected for. */
  team?: string | null;
};

/**
 * Turn one player's week buckets into the rows the Reliability tab and the
 * recent form chart draw.
 *
 * A WEEK THAT HAS NOT BEEN PLAYED IS NOT A MISSED WEEK. While the graded
 * season is still running, every week still to come has a projection and no
 * stats row, which is also what an absence used to look like here, so the
 * fantasy playoff weeks were listed as "Did not play" before kickoff. Two
 * rules keep them apart, and both match the nightly calculation in
 * lib/calculate-projection-accuracy.ts, which owns the beat rate and the
 * availability rate printed above these rows:
 *
 *   1. A week after `playedThrough` (the last finished week) is dropped
 *      unless the player already has a played game in it. It is a projection,
 *      and the Projections tab is where projections are shown.
 *   2. `missed` needs a stats row that says he did not play, or, since the
 *      feed sends no row for most inactive players, a settled week his team
 *      played in and a stats row in some other week (lib/settled-weeks.ts).
 *      Any other week with no stats row is ungradeable in either direction: it
 *      is kept, with no score, and is never called an absence.
 *
 * `settled` null means it could not be read, or that the season is one whose
 * weeks with no stats row cannot be judged. No week then counts as settled.
 */
export function reliabilityWeekRows(
  weeks: Map<number, ReliabilityWeekBucket>,
  playedThrough: number,
  settled: SettledWeeks | null,
): ReliabilityWeek[] {
  const hasAnyStatRow = [...weeks.values()].some((b) => b.hasStatRow);
  const satOut = (week: number, b: ReliabilityWeekBucket) =>
    b.hasStatRow ? !b.played : hasAnyStatRow && teamWeekIsSettled(settled, week, b.team);
  return (
    [...weeks.entries()]
      .filter(([week, b]) => week <= playedThrough || b.played)
      .map(([week, b]) => ({
        week,
        projected: b.projected,
        actual: b.played ? b.actual : null,
        missed: b.projected != null && b.projected > 0 && satOut(week, b),
      }))
      // A week with neither a projection nor a game is not a data point.
      .filter((r) => r.projected != null || r.actual != null)
      .sort((x, y) => x.week - y.week)
  );
}

/**
 * The last finished week of the graded season. While the graded season is the
 * clock's own season it is still running, and only the weeks before the live
 * one are finished. An older graded season is finished in full.
 */
export function reliabilityPlayedThrough(clock: {
  season: number | null;
  currentWeek: number;
  gradedSeason: number | null;
}): number {
  if (clock.season == null || clock.gradedSeason == null) return Number.POSITIVE_INFINITY;
  return clock.gradedSeason >= clock.season ? clock.currentWeek - 1 : Number.POSITIVE_INFINITY;
}

/**
 * Per-week projected against actual for the newest graded season, for the strip
 * plot on the Reliability tab. A week the player was projected for but did not
 * play is kept with `missed: true` rather than dropped, because a quiet gap in
 * the chart is exactly how an injured stretch disappears from a beat rate.
 * `playedThrough` is the last finished week of that season (see
 * reliabilityWeekRows for why it matters).
 */
export async function loadReliabilityWeeks(
  db: SupabaseClient<Database>,
  subjects: Pick<ExtrasSubject, "id" | "position">[],
  season: number,
  scoringKey: ScoringKey,
  tePremium: number,
  source: string,
  playedThrough: number,
  onReadFailed: (read: BreakdownRead) => void,
): Promise<Map<string, ReliabilityWeek[]>> {
  const out = new Map<string, ReliabilityWeek[]>();
  const playerIds = subjects.map((s) => s.id);
  if (playerIds.length === 0) return out;

  // The TE premium is paid on a tight end's catches and nobody else's.
  const tightEnds = new Set(
    subjects.filter((s) => s.position?.toUpperCase() === "TE").map((s) => s.id),
  );
  const premiumFor = (playerId: string) => (tightEnds.has(playerId) ? tePremium : 0);

  const projCol =
    scoringKey === "pts_half_ppr"
      ? "projected_pts_half_ppr"
      : scoringKey === "pts_std"
        ? "projected_pts_std"
        : "projected_pts_ppr";

  const [projRes, statRes] = await Promise.all([
    db
      .from("player_weekly_projections")
      .select(`player_id, week, team, stat_line, ${projCol}`)
      .eq("season", season)
      .eq("season_type", "regular")
      // The strip plot grades ONE engine's number against what happened, and
      // two rows per week would put two dots on the same week with no way to
      // tell them apart.
      .eq("source", source)
      .in("player_id", playerIds),
    db
      .from("player_stats")
      .select("player_id, week, gp, rec, pts_ppr, pts_half_ppr, pts_std")
      .eq("season", season)
      .eq("season_type", "regular")
      .in("player_id", playerIds),
  ]);

  // Either half alone would draw weeks that look ungraded or never projected.
  const failure = projRes.error ?? statRes.error;
  if (failure) {
    console.error("[breakdown] reliability weeks read failed", failure);
    onReadFailed("reliability");
    return out;
  }

  type WeekBucket = ReliabilityWeekBucket;
  const byPlayer = new Map<string, Map<number, WeekBucket>>();

  const bucket = (playerId: string, week: number): WeekBucket => {
    const weeks = byPlayer.get(playerId) ?? new Map<number, WeekBucket>();
    const existing =
      weeks.get(week) ?? { projected: null, actual: null, played: false, hasStatRow: false };
    weeks.set(week, existing);
    byPlayer.set(playerId, weeks);
    return existing;
  };

  for (const row of (projRes.data ?? []) as unknown as Array<Record<string, unknown>>) {
    const playerId = row.player_id as string | null;
    if (!playerId) continue;
    const base = numOrNull(row[projCol]);
    if (base == null) continue;
    const stats = (row.stat_line as Record<string, unknown> | null) ?? null;
    const projRec = numOrNull(stats?.rec) ?? 0;
    const b = bucket(playerId, Number(row.week));
    b.projected = base + premiumFor(playerId) * projRec;
    b.team = row.team as string | null;
  }

  for (const row of statRes.data ?? []) {
    if (!row.player_id) continue;
    const b = bucket(row.player_id, Number(row.week));
    const gp = Number(row.gp ?? 0);
    b.hasStatRow = true;
    b.played = Number.isFinite(gp) && gp > 0;
    if (!b.played) continue;
    const base =
      scoringKey === "pts_half_ppr"
        ? numOrNull(row.pts_half_ppr)
        : scoringKey === "pts_std"
          ? numOrNull(row.pts_std)
          : numOrNull(row.pts_ppr);
    b.actual = (base ?? 0) + premiumFor(row.player_id) * (numOrNull(row.rec) ?? 0);
  }

  // Read only when a finished week has a projection and no stats row, in a season
  // whose rows can say he missed it. A read that fails twice leaves those weeks
  // without a score and without a reason.
  const hasGap = [...byPlayer.values()].some(
    (weeks) =>
      [...weeks.values()].some((b) => b.hasStatRow) &&
      [...weeks].some(([week, b]) => week <= playedThrough && !b.hasStatRow && (b.projected ?? 0) > 0),
  );
  let settled: SettledWeeks | null = null;
  if (hasGap && season >= RULED_OUT_FROM_SEASON) {
    const liveWeek = Number.isFinite(playedThrough) ? playedThrough + 1 : null;
    const read = () => loadSettledWeeks(db, season, liveWeek);
    try {
      settled = await read().catch(read);
    } catch (err) {
      console.error("[breakdown] settled weeks read failed", err);
    }
  }

  for (const [playerId, weeks] of byPlayer) {
    out.set(playerId, reliabilityWeekRows(weeks, playedThrough, settled));
  }
  return out;
}

/**
 * Sleeper's ADP for both players, from the latest market snapshot.
 *
 * Sleeper publishes every flavor it runs in one `adp` object, keyed WITHOUT a
 * prefix: `ppr`, `half_ppr`, `std`, `2qb`, `dynasty_ppr`, `dynasty_half_ppr`,
 * `dynasty_std`, `dynasty_2qb`, and the IDP variants. We ask for the closest
 * match to the active format first (a dynasty superflex reader should not be
 * shown a redraft one-quarterback draft slot) and fall back through the rest,
 * naming which one we landed on so the footnote can be honest about it.
 *
 * 999 is Sleeper's "no data" sentinel and is treated as absent.
 */
const ADP_SENTINEL = 999;

const ADP_LABEL: Record<string, string> = {
  ppr: "Sleeper PPR ADP",
  half_ppr: "Sleeper half-PPR ADP",
  std: "Sleeper standard ADP",
  "2qb": "Sleeper superflex ADP",
  dynasty_ppr: "Sleeper dynasty PPR ADP",
  dynasty_half_ppr: "Sleeper dynasty half-PPR ADP",
  dynasty_std: "Sleeper dynasty standard ADP",
  dynasty_2qb: "Sleeper dynasty superflex ADP",
};

/** Preference order for one format, most specific first. */
export function adpKeyPreference(
  scoringKey: ScoringKey,
  isDynasty: boolean,
  isSuperflex: boolean,
): string[] {
  const scoring =
    scoringKey === "pts_half_ppr" ? "half_ppr" : scoringKey === "pts_std" ? "std" : "ppr";
  const dynastyKeys = isSuperflex
    ? ["dynasty_2qb", `dynasty_${scoring}`]
    : [`dynasty_${scoring}`, "dynasty_2qb"];
  const redraftKeys = isSuperflex ? ["2qb", scoring] : [scoring, "2qb"];
  const ordered = isDynasty ? [...dynastyKeys, ...redraftKeys] : [...redraftKeys, ...dynastyKeys];
  // Anything left, so a format we have no exact key for still shows something
  // rather than a dash.
  const rest = ["ppr", "half_ppr", "std", "dynasty_ppr", "dynasty_half_ppr", "dynasty_std"];
  return [...new Set([...ordered, ...rest])];
}

async function loadAdp(
  db: SupabaseClient<Database>,
  playerIds: string[],
  scoringKey: ScoringKey,
  isDynasty: boolean,
  isSuperflex: boolean,
  onReadFailed: (read: BreakdownRead) => void,
): Promise<Map<string, { adp: number; basis: string }>> {
  const out = new Map<string, { adp: number; basis: string }>();
  if (playerIds.length === 0) return out;

  const { data, error } = await db
    .from("player_market_latest")
    .select("player_id, adp")
    .in("player_id", playerIds);
  if (error) {
    console.error("[breakdown] draft position read failed", error);
    onReadFailed("adp");
  }

  const preferred = adpKeyPreference(scoringKey, isDynasty, isSuperflex);

  for (const row of data ?? []) {
    if (!row.player_id) continue;
    const adpMap = (row.adp ?? {}) as Record<string, unknown>;
    for (const key of preferred) {
      const v = numOrNull(adpMap[key]);
      if (v != null && v > 0 && v < ADP_SENTINEL) {
        out.set(row.player_id, { adp: v, basis: ADP_LABEL[key] ?? `Sleeper ${key} ADP` });
        break;
      }
    }
  }
  return out;
}

/** Value history for both players over `days`, ascending, in one read. */
async function loadValueSeriesPair(
  db: SupabaseClient<Database>,
  playerIds: string[],
  formatConfigId: string | null,
  source: string | null,
  days: number,
  onReadFailed: (read: BreakdownRead) => void,
): Promise<Map<string, { t: string; value: number }[]>> {
  const out = new Map<string, { t: string; value: number }[]>();
  if (!formatConfigId || !source || playerIds.length === 0) return out;

  const sinceIso = new Date(Date.now() - days * 86_400_000).toISOString();
  // Both players share each captured_at, so id breaks the tie at page edges.
  // A failed read draws no chart rather than a truncated one.
  let rows;
  try {
    rows = await fetchAllRows("breakdown value series", (from, to) =>
      db
        .from("player_value_history")
        .select("player_id, value, formula_offset, captured_at")
        .eq("format_config_id", formatConfigId)
        .eq("source", source)
        .in("player_id", playerIds)
        .gte("captured_at", sinceIso)
        .order("captured_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    );
  } catch (err) {
    console.error("[breakdown] value series read failed", err);
    onReadFailed("value-history");
    return out;
  }
  for (const row of rows) {
    if (!row.player_id) continue;
    const list = out.get(row.player_id) ?? [];
    list.push({
      t: row.captured_at as string,
      // Honor formula_offset so the chart shows the market series, matching
      // the profile's value chart exactly.
      value: Number(row.value) - Number(row.formula_offset ?? 0),
    });
    out.set(row.player_id, list);
  }
  return out;
}

/**
 * Rounds early or late a player is going versus where we rank him.
 *
 * ADP is an overall draft slot and our overall rank is an overall ordering, so
 * the two are directly comparable once both are turned into rounds. Twelve teams
 * is the assumption because it is what the large majority of Sleeper leagues
 * run; the number is stated in the UI so the reader can discount it.
 */
const TEAMS_PER_ROUND = 12;

function adpRoundsLate(adp: number | null, overallRank: number | null): number | null {
  if (adp == null || overallRank == null) return null;
  return (adp - overallRank) / TEAMS_PER_ROUND;
}

/** One projected week, reduced to what the comparison reads. */
function weekPoint(w: ProjectedWeekPoint): ProjectedWeekPoint {
  return {
    week: w.week,
    points: w.points,
    rawPoints: w.rawPoints,
    sigma: w.sigma,
    opponent: w.opponent,
    opponentMultiplier: w.opponentMultiplier,
  };
}

/**
 * Marks each player with no game this week, so the next game rows never set his
 * later game against another player's game this week (see lib/breakdown/metrics.ts).
 *
 * Nothing is marked when no compared player plays this week and none is known
 * to be out or on bye: before the season and late in a game week the current
 * week can have no projection for anyone, and the rows then compare next games.
 *
 * A row is a game when the player is not stored as out and it has an opponent or
 * points above 0. A ruled out player can be stored with an opponent or without. "bye" uses the Start/Sit rule,
 * which trusts a missing game only when the week's slate is complete. A player
 * known to be out or on bye is marked even when nobody else plays, so his later
 * game is never set against theirs as this week's.
 *
 * A player whose game this week has started has no game left in it. When that is
 * everyone, nobody is marked and the rows compare the games after it.
 */
function markIdleThisWeek(
  subjects: ExtrasSubject[],
  extras: Map<string, BreakdownExtras>,
  currentWeek: number,
  availability: ReadonlyMap<string, string>,
  byTeam: Map<string, GameEnvironment>,
): void {

  const isGame = (playerId: string, w: ProjectedWeekPoint) =>
    availability.get(`${playerId}:${w.week}`) !== "out" && (w.opponent !== null || w.points > 0);
  const states = subjects.map((subject) => {
    const projection = extras.get(subject.id)?.projection ?? null;
    const current = projection?.weeks.find((w) => w.week === currentWeek);
    const started = projection?.startedWeek === currentWeek;
    const onBye =
      projection != null &&
      !started &&
      detectOnBye(
        subject.team,
        byTeam,
        current?.opponent && isGame(subject.id, current) ? current.points : null,
      );
    const plays = current !== undefined && isGame(subject.id, current) && !onBye;
    const ruledOut = current !== undefined && !isGame(subject.id, current);
    return { id: subject.id, projection, started, onBye, plays, ruledOut };
  });

  if (!states.some((s) => s.plays || s.onBye || s.ruledOut)) return;

  for (const { id, projection, started, onBye, plays } of states) {
    if (!projection || plays) continue;
    projection.idleThisWeek = started ? "started" : onBye ? "bye" : "no-projection";
    projection.nextWeek =
      projection.weeks.find((w) => w.week > currentWeek && isGame(id, w)) ?? null;
  }
}

/**
 * Everything the Projections, Reliability, and Market tabs need, for both
 * players, keyed by player id.
 *
 * `pulseSettings` is passed in rather than loaded here because the settings row
 * is service-role only and this function runs with the public client. The caller
 * reads it once with an admin client (falling back to code defaults when the row
 * is missing) and hands it down.
 */
export async function loadBreakdownExtras(
  supabase: AnySupabase,
  subjects: ExtrasSubject[],
  context: ExtrasContext,
  pulseSettings: PowerPulseSettings = DEFAULT_POWER_PULSE_SETTINGS,
  /** Told which read failed, so the caller can say so. Never throws for one. */
  onReadFailed: (read: BreakdownRead) => void = () => {},
): Promise<Map<string, BreakdownExtras>> {
  const db = supabase as SupabaseClient<Database>;
  const playerIds = subjects.map((s) => s.id);
  const scoringBase =
    context.leagueScoring && isUsableScoring(context.leagueScoring)
      ? closestScoringBase(context.leagueScoring)
      : scoringBaseFor(context.scoringKey);

  const clock = await resolveSeasonClock(db);
  // The clock does not report its own read errors. A season it could not name
  // skips these reads, which is not the same as their finding nothing.
  if (clock.season == null) onReadFailed("projections");
  if (clock.gradedSeason == null) onReadFailed("reliability");

  // WHICH ENGINE THIS PAGE IS READING, resolved once and handed to all three
  // projection reads below so they cannot end up on different ones. It has to
  // come after the clock, because coverage is checked for a specific window and
  // the clock is what says which window that is. Free while the feature is off:
  // resolveProjectionSourceForWindow makes no query at all in that case.
  const projectionSource =
    clock.season != null
      ? await resolveProjectionSourceForWindow({
          supabase: db,
          season: clock.season,
          fromWeek: clock.currentWeek,
          settings: pulseSettings.beaconProjections,
        })
      : SLEEPER_SOURCE;

  // Power Pulse walks the current season and the two before it, most recent
  // first, and blends the first two that actually have a usable row. Mirrored
  // here so a Breakdown projection and a Power Pulse projection agree.
  const defenseSeasons =
    clock.season != null ? defenseSeasonsFor(clock.season) : [];

  const availability = new Map<string, string>();

  const [projections, accuracy, shownAvailability, defense, adp, series, reliabilityWeeks, slate] = await Promise.all([
    clock.season != null
      ? loadProjectionRows(db, playerIds, clock.season, clock.currentWeek, projectionSource, onReadFailed, availability)
      : Promise.resolve(new Map<string, Map<number, ProjectionRow>>()),
    loadAccuracyRows(db, playerIds, scoringBase, projectionSource, onReadFailed),
    loadShownAvailability(db, playerIds, scoringBase, projectionSource),
    defenseSeasons.length > 0
      ? loadDefenseSplits(db as never, scoringBase, defenseSeasons).catch((err: unknown) => {
          // Every projection is adjusted by these, so without them there is
          // none to show. The rest of the comparison still stands.
          console.error("[breakdown] matchup read failed", err);
          onReadFailed("projections");
          return new Map<string, DefenseRow>();
        })
      : Promise.resolve(new Map<string, DefenseRow>()),
    loadAdp(
      db,
      playerIds,
      context.scoringKey,
      context.isDynasty,
      context.isSuperflex,
      onReadFailed,
    ),
    loadValueSeriesPair(
      db,
      playerIds,
      context.formatConfigId,
      context.valueSource,
      90,
      onReadFailed,
    ),
    clock.gradedSeason != null
      ? loadReliabilityWeeks(
          db,
          subjects,
          clock.gradedSeason,
          context.scoringKey,
          context.tePremiumPerReception,
          projectionSource,
          reliabilityPlayedThrough(clock),
          onReadFailed,
        )
      : Promise.resolve(new Map<string, ReliabilityWeek[]>()),
    clock.season != null
      ? loadGameEnvironment(db, clock.season, clock.currentWeek)
      : Promise.resolve(EMPTY_GAME_ENVIRONMENT),
  ]);

  // Without the week's games there is no telling which projections are of a game
  // still to come, so the totals may count one already played.
  if (slate.failed) onReadFailed("projections");
  const nowMs = Date.now();

  // A failed read of the displayed share is a failed reliability read: the page
  // says so and no leader is named from what is left.
  if ([...shownAvailability.values()].some((v) => v.unread)) onReadFailed("reliability");

  const out = new Map<string, BreakdownExtras>();

  // Same for every subject: the connected league's scoring, or with no league
  // the format's own { rec, bonus_rec_te } map.
  const scoringSettings = scoringSettingsForContext(context);

  for (const subject of subjects) {
    const acc = accuracy.get(subject.id) ?? null;
    const accForEngine = acc
      ? {
          playerId: subject.id,
          shrunkMultiplier: acc.shrunkMultiplier,
          beatRate: acc.beatRate,
          availabilityRate: acc.availabilityRate,
          ratioStdev: acc.ratioStdev,
          weeksPlayed: acc.weeksPlayed,
        }
      : null;

    /* ---- projection ---- */
    let projection: BreakdownProjection | null = null;
    const position = (subject.position ?? "").toUpperCase();
    // The breakdown compares offensive players only (plan R-23, IDP-127).
    const isProjectable = (OFFENSE_POSITIONS as readonly string[]).includes(position);
    const byWeek = projections.get(subject.id);

    if (clock.season != null && isProjectable && byWeek && byWeek.size > 0) {
      const reliability = reliabilityMultiplier(accForEngine, pulseSettings);
      const weeks: ProjectedWeekPoint[] = [];
      // The same weeks as the start/sit card projects them, where a published
      // projection already has the injury priced in. Only for a designated player.
      const ifActiveWeeks: ProjectedWeekPoint[] = [];
      let usedLeagueScoring = false;
      let startedWeek: number | undefined;

      for (let week = clock.currentWeek; week <= MAX_WEEK; week += 1) {
        const row = byWeek.get(week);
        // The live week lasts until its last game, so a game in it may already
        // be under way or over. It is not a game to come.
        if (
          week === clock.currentWeek &&
          row &&
          teamGameState(row.team ?? subject.team, slate.byTeam, nowMs)
        ) {
          startedWeek = week;
          continue;
        }
        const inputs = {
          projection: row,
          subject: {
            position: position as PulsePosition,
            injuryStatus: subject.injuryStatus,
          },
          accuracy: accForEngine,
          reliability,
          // With no league, scoringSettingsForContext hands scoreWithFallback a
          // map too thin for the exact dot product, and the engine reads the
          // stored pts_ppr / pts_half_ppr / pts_std column for the format.
          scoringSettings,
          defense,
          defenseSeasons,
          week,
          currentWeek: clock.currentWeek,
          settings: pulseSettings,
        };
        const projected = projectPlayerWeek(inputs);
        if (!projected) continue;
        usedLeagueScoring = usedLeagueScoring || projected.usedLeagueScoring;
        weeks.push(weekPoint(projected));
        if (subject.injuryStatus && row) {
          const stored = availability.get(`${subject.id}:${week}`);
          const ifActive = projectPlayerWeek({ ...inputs, projection: { ...row, availability: stored } });
          if (ifActive) ifActiveWeeks.push(weekPoint(ifActive));
        }
      }

      if (weeks.length > 0 || startedWeek !== undefined) {
        const totalPoints = weeks.reduce((s, w) => s + w.points, 0);
        // Weeks are treated as independent, so the season spread is the root of
        // the summed variances rather than the sum of the weekly sigmas. Adding
        // sigmas would overstate the band by roughly the square root of the
        // number of weeks.
        const seasonSigma = Math.sqrt(weeks.reduce((s, w) => s + w.sigma * w.sigma, 0));
        const multipliers = weeks
          .map((w) => w.opponentMultiplier)
          .filter((m) => Number.isFinite(m));
        const liveIfActive = ifActiveWeeks.find((w) => w.week === clock.currentWeek);
        const pending =
          liveIfActive !== undefined &&
          weekStatus({
            injuryStatus: subject.injuryStatus,
            availability: availability.get(`${subject.id}:${clock.currentWeek}`),
            points: liveIfActive.points,
            gameStarted: startedWeek !== undefined,
          }) === "pending";
        projection = {
          season: clock.season,
          fromWeek: clock.currentWeek,
          weeks,
          ...(startedWeek !== undefined ? { startedWeek } : {}),
          totalPoints,
          perGame: weeks.length > 0 ? totalPoints / weeks.length : null,
          seasonSigma,
          floorPoints: Math.max(0, totalPoints - seasonSigma),
          ceilingPoints: totalPoints + seasonSigma,
          nextWeek: weeks[0] ?? null,
          ...(pending
            ? {
                ifActive: {
                  nextWeek: liveIfActive,
                  perGame: ifActiveWeeks.reduce((s, w) => s + w.points, 0) / ifActiveWeeks.length,
                },
              }
            : {}),
          scheduleMultiplier:
            multipliers.length > 0
              ? multipliers.reduce((s, m) => s + m, 0) / multipliers.length
              : null,
          usedLeagueScoring,
        };
      }
    }

    /* ---- reliability ---- */
    const weeks = reliabilityWeeks.get(subject.id) ?? [];
    const reliability: BreakdownReliability | null = acc
      ? {
          beatRate: acc.beatRate,
          availabilityRate: shownAvailability.get(subject.id)?.rate ?? null,
          weeksRuledOut: shownAvailability.get(subject.id)?.weeksRuledOut,
          meanDiff: acc.meanDiff,
          ratioStdev: acc.ratioStdev,
          shrunkMultiplier: acc.shrunkMultiplier,
          weeksPlayed: acc.weeksPlayed,
          weeksProjected: acc.weeksProjected,
          weeks,
          season: clock.gradedSeason,
        }
      : weeks.length > 0
        ? {
            beatRate: null,
            availabilityRate: null,
            meanDiff: null,
            ratioStdev: null,
            shrunkMultiplier: null,
            weeksPlayed: weeks.filter((w) => w.actual != null).length,
            weeksProjected: weeks.filter((w) => w.projected != null).length,
            weeks,
            season: clock.gradedSeason,
          }
        : null;

    /* ---- market ---- */
    const adpRow = adp.get(subject.id) ?? null;
    const market: BreakdownMarket = {
      adp: adpRow?.adp ?? null,
      adpBasis: adpRow?.basis ?? null,
      adpRoundsLate: adpRoundsLate(adpRow?.adp ?? null, subject.overallRank),
      series: series.get(subject.id) ?? [],
      high30d: null,
      low30d: null,
      volatility30d: null,
      rankChange30d: null,
      change90dPct: null,
    };

    out.set(subject.id, { projection, reliability, market });
  }

  if (clock.season != null) {
    markIdleThisWeek(subjects, out, clock.currentWeek, availability, slate.byTeam);
  }

  return out;
}
