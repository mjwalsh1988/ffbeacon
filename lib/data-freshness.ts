/**
 * Is the data actually current, and how would anyone know?
 *
 * WHY THIS EXISTS
 * The cron ledger answers "did the job run". It cannot answer "is the table it
 * writes still moving", and those come apart in two ways that both happened
 * here.
 *
 * A job that was never scheduled writes no ledger row and no failure. The
 * Sleeper player dimension sat untouched from 2026-05-18 to 2026-08-25 because
 * nothing ever ran it, and the ledger was correct and silent the whole time.
 * The only visible symptom was 104 players on IR reading as healthy, and 4
 * healthy starters reading as out for the season, which is not something anyone
 * spots by browsing.
 *
 * The reverse also happens: a job that runs, succeeds, and quietly stops
 * refreshing part of its subject. The weekly projections sync ran green every
 * night while Ricky Pearsall's numbers stayed frozen at 2026-08-01, because a
 * player Sleeper withholds points for was skipped rather than written.
 *
 * So freshness is measured on the TABLES, not on the jobs. Every check here
 * starts from "what is the newest row" and compares that to how often the table
 * is supposed to move. A stale table is reported whether or not a job exists,
 * whether or not it ran, and whether or not it said it succeeded.
 *
 * WHAT A STALE TABLE IS NOT
 * A table can also sit still because the SOURCE has nothing new, and calling
 * that a failure is how an alert stops being read. On 2026-08-30 Sleeper flipped
 * its live state from preseason week 3 to regular season week 1, nine days
 * before the first regular season game. The stats sync kept running green and
 * kept writing nothing, correctly, because no regular season game had been
 * played, and player_stats crossed the 48-hour line and mailed an alert that
 * would have repeated every night until kickoff. `kickoffGated` is the narrow
 * exemption for that window: only while Sleeper says "regular" and its own
 * published season start date is still in the future. Preseason is judged
 * normally, so a real preseason stats failure is still reported.
 *
 * Pure functions first; the one that touches rows is at the bottom.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { PROJECTION_SOURCES, projectionSourceDisplay } from "./projections/source-constants";
import { getNflState } from "./sleeper";

const HOUR_MS = 60 * 60 * 1000;

export type FreshnessLevel = "fresh" | "stale" | "unknown";

/**
 * One table we expect to keep moving.
 *
 * `maxAgeHours` is the silence that means something, not the cadence. A nightly
 * table gets 48 hours so a single missed window is not an alarm, which is the
 * same reasoning behind the cron watchdog's 26-hour daily grace: an alert that
 * fires on ordinary jitter gets ignored, and then it is not an alert.
 */
export type FreshnessSpec = {
  table: keyof Database["public"]["Tables"];
  /** Column holding the row's write time. */
  column: string;
  label: string;
  maxAgeHours: number;
  /** What breaks downstream when this goes stale. Shown with the warning. */
  matters: string;
  /** Only check inside these months (1-12). Seasonal tables are idle by design. */
  months?: number[];
  /**
   * Exempt while the live phase says "regular" and the first regular season
   * game has not been played. Nothing writes a stat line in that window, so
   * silence is the correct behavior rather than a symptom.
   */
  kickoffGated?: boolean;
  /**
   * Exempt while the live phase says "post" or "off": nothing is written once
   * the regular season is over.
   */
  regularSeasonOnly?: boolean;
  /**
   * Judge only the rows where this column equals this value. For a table
   * several jobs write, where one job going quiet is hidden by the others.
   * player_value_history is the case: KTC wrote nothing from 2026-09-08 to
   * 2026-09-25 while FantasyCalc, DynastyProcess and FF Beacon kept the table
   * as a whole fresh, so the table-wide check never fired.
   */
  match?: { column: string; value: string };
};

export type FreshnessResult = {
  label: string;
  table: string;
  level: FreshnessLevel;
  /** Newest row's timestamp, or null when the table is empty. */
  newestAt: string | null;
  ageHours: number | null;
  maxAgeHours: number;
  matters: string;
  /** True when the table is out of season and was therefore not judged. */
  outOfSeason: boolean;
  /**
   * Why the table was exempted from judgment, or null when it was judged.
   * Shown instead of a status so a reader is told which reason applies rather
   * than being left to infer it from a green badge.
   */
  idleReason: string | null;
  /**
   * The newest-row read failed, so nothing is known about this table. Set apart
   * from the "unknown" level, which an empty table also gets on purpose.
   */
  readFailed?: true;
};

/**
 * The tables whose staleness changes what a reader is shown.
 *
 * Deliberately not "every table". A table nobody reads for a live answer does
 * not need a watchdog, and a watchdog on a table that legitimately sits still
 * teaches people to ignore the panel.
 */
export const FRESHNESS_SPECS: readonly FreshnessSpec[] = [
  {
    table: "players",
    column: "updated_at",
    label: "Player dimension",
    maxAgeHours: 48,
    matters:
      "Injury designations live here. When this stops moving, players on IR project as healthy and players who have recovered stay projected at zero, in both directions at once.",
  },
  // One entry per projection source (see `match`). The FF Beacon build failed
  // three days running in December 2026 while Sleeper's sync kept the table as a
  // whole fresh. Each reads the (source, updated_at desc) index.
  ...PROJECTION_SOURCES.map(
    (source): FreshnessSpec => ({
      table: "player_weekly_projections",
      column: "updated_at",
      label: `Weekly projections (${projectionSourceDisplay(source)})`,
      maxAgeHours: 48,
      // Both projection jobs write nothing once the last regular week is over in
      // early January, and publishing for the next season has no fixed date. The
      // FF Beacon build is also skipped, on purpose, while there is no Sleeper
      // row to build on. January stays in, for weeks 17 and 18.
      months: [1, 8, 9, 10, 11, 12],
      regularSeasonOnly: true,
      match: { column: "source", value: source },
      matters:
        "Power Pulse, playoff odds, Trade Ideas and the Matchups board all read these. Stale rows do not look stale; they look like this week's numbers. Idle by design once the regular season is over.",
    }),
  ),
  // One entry per value source rather than one for the table (see `match`).
  // Each reads the (source, captured_at desc) index, so it is one index probe.
  ...(
    // DynastyProcess publishes about weekly and its rows carry ITS scrape date
    // (lib/sync-dynastyprocess.ts), so its newest row is routinely 3 to 7 days
    // old and 48 hours would email a false alarm most days: nine days is one
    // missed weekly release plus slack. The other three write every night.
    [
      ["ktc", "KeepTradeCut", 48],
      ["fantasycalc", "FantasyCalc", 48],
      ["dynastyprocess", "DynastyProcess", 216],
      ["ffbeacon", "FF Beacon", 48],
    ] as const
  ).map(
    ([source, name, maxAgeHours]): FreshnessSpec => ({
      table: "player_value_history",
      column: "captured_at",
      label: `Player values (${name})`,
      maxAgeHours,
      match: { column: "source", value: source },
      matters: `Trade values, rankings and every trade evaluation read under ${name} are built on these snapshots. Another source writing on schedule keeps the table looking fresh, which is why each is checked on its own.`,
    }),
  ),
  {
    table: "player_value_trends",
    column: "updated_at",
    label: "Value trends",
    maxAgeHours: 48,
    matters: "The derived table the player pages and trade analyzer read instead of raw history.",
  },
  {
    table: "player_market_snapshots",
    column: "created_at",
    label: "Draft-market ADP",
    maxAgeHours: 48,
    matters: "Draft guides and the Beacon Steals board compare our values against this ADP.",
  },
  {
    table: "player_stats",
    column: "updated_at",
    label: "Player stats",
    maxAgeHours: 48,
    months: [1, 2, 8, 9, 10, 11, 12],
    kickoffGated: true,
    matters:
      "Actual production, which feeds projection accuracy and opponent strength. Idle by design outside the season.",
  },
  {
    table: "player_idp_seasons",
    column: "computed_at",
    label: "Defender season totals",
    maxAgeHours: 48,
    months: [1, 2, 8, 9, 10, 11, 12],
    kickoffGated: true,
    matters:
      "The defender search gate and the defender career tables read these. Rebuilt nightly from the stats job; idle by design outside the season.",
  },
  // The two stats-derived calcs chained onto sync-sleeper-stats. Both hit the
  // statement timeout on several nights in late September 2026 inside runs the
  // ledger recorded as a success, and neither was watched here, so nothing
  // reported it. Both tables are small
  // (about 17,000 and 2,000 rows), so ordering by computed_at without an index
  // is a cheap sort rather than the full-table scan the header warns about.
  {
    table: "player_projection_accuracy",
    column: "computed_at",
    label: "Projection accuracy",
    maxAgeHours: 48,
    months: [1, 2, 8, 9, 10, 11, 12],
    kickoffGated: true,
    matters:
      "Beat rates and the reliability figures Power Pulse applies to projections. Stale rows keep grading the current season on old evidence. Rebuilt nightly by the stats job; idle by design outside the season.",
  },
  {
    table: "nfl_defense_vs_position",
    column: "computed_at",
    label: "Opponent strength",
    maxAgeHours: 48,
    months: [1, 2, 8, 9, 10, 11, 12],
    kickoffGated: true,
    matters:
      "Strength of schedule and every matchup adjustment read these multipliers. When this stops moving, the current season's games never enter the measurement. Rebuilt nightly by the stats job; idle by design outside the season.",
  },
];

/** Whether a seasonal spec should be judged at this moment. */
export function isInSeason(spec: FreshnessSpec, nowMs: number): boolean {
  if (!spec.months || spec.months.length === 0) return true;
  const month = new Date(nowMs).getUTCMonth() + 1;
  return spec.months.includes(month);
}

/** The part of Sleeper's live state the kickoff gate reads. */
export type SeasonPhase = {
  season_type: string;
  season_start_date?: string | null;
};

/**
 * True when the live phase is the regular season and its first game has not
 * been played yet.
 *
 * Sleeper advances `season_type` to "regular" as soon as the preseason ends,
 * which in 2026 was nine days before the opener. Both endpoints are honest in
 * that window and both return nothing: there is no regular season week 1 stat
 * line on 2026-08-31. Anything reading regular season stats is therefore idle
 * by construction, not broken.
 *
 * The gate is deliberately narrow. Preseason is NOT covered, because preseason
 * games do produce stat lines and a sync that stopped writing them during
 * August is a genuine failure worth an email. An unavailable or unparseable
 * state returns false, so a Sleeper outage makes the watchdog stricter rather
 * than quieter: losing an alert is worse than sending one.
 */
export function isBeforeKickoff(state: SeasonPhase | null | undefined, nowMs: number): boolean {
  if (!state || state.season_type !== "regular") return false;
  const start = state.season_start_date;
  if (!start) return false;
  // Sleeper publishes a bare date. Treat it as UTC midnight, which is earlier
  // than any kickoff in any US zone, so the gate lifts before the first game
  // rather than after it.
  const startMs = Date.parse(`${start}T00:00:00Z`);
  if (!Number.isFinite(startMs)) return false;
  return nowMs < startMs;
}

/** Grade one table from its newest row. Pure, so the thresholds are testable. */
export function gradeFreshness(
  spec: FreshnessSpec,
  newestAt: string | null,
  nowMs: number,
  state: SeasonPhase | null = null,
): FreshnessResult {
  const outOfSeason = !isInSeason(spec, nowMs);
  const beforeKickoff = spec.kickoffGated === true && isBeforeKickoff(state, nowMs);
  // A null state leaves the table judged, as with the kickoff gate.
  const seasonOver =
    spec.regularSeasonOnly === true && (state?.season_type === "post" || state?.season_type === "off");
  const idleReason = outOfSeason
    ? "Out of season this month."
    : beforeKickoff
      ? "The regular season has not kicked off yet, so there is nothing to write."
      : seasonOver
        ? "The regular season is over, so there is nothing to write."
        : null;
  const base = {
    label: spec.label,
    table: spec.table as string,
    newestAt,
    maxAgeHours: spec.maxAgeHours,
    matters: spec.matters,
    outOfSeason,
    idleReason,
  };

  if (newestAt === null) {
    // An empty table is not evidence of staleness, it is an absence of
    // evidence. Saying "stale" would put a red mark on a table that may simply
    // not be in use yet.
    return { ...base, level: "unknown", ageHours: null };
  }

  const writtenMs = new Date(newestAt).getTime();
  if (!Number.isFinite(writtenMs)) {
    return { ...base, level: "unknown", ageHours: null };
  }

  const ageHours = Math.max(0, (nowMs - writtenMs) / HOUR_MS);
  if (idleReason !== null) return { ...base, level: "fresh", ageHours };
  return { ...base, level: ageHours > spec.maxAgeHours ? "stale" : "fresh", ageHours };
}

/** The stale ones, worst first. What an alert would actually say. */
export function staleOnly(results: readonly FreshnessResult[]): FreshnessResult[] {
  return results
    .filter((r) => r.level === "stale")
    .sort((a, b) => (b.ageHours ?? 0) - (a.ageHours ?? 0));
}

/** The tables whose newest row could not be read. */
export function unreadOnly(results: readonly FreshnessResult[]): FreshnessResult[] {
  return results.filter((r) => r.readFailed === true);
}

/* ------------------------------------------------------------------ *
 * The part that reads rows.
 * ------------------------------------------------------------------ */

/**
 * Newest write per watched table.
 *
 * One `order by <column> desc limit 1` per spec, which has to be an INDEX SCAN
 * and not a sort. Two of these tables run to hundreds of thousands of rows and
 * one to millions, so a sort blows the 8-second statement timeout, and the
 * failure is silent by design: the catch below grades a failed read as
 * "unknown", so a watchdog whose own queries time out would sit there reporting
 * nothing wrong about the two most important tables on the site. It did exactly
 * that on the first run of this file.
 *
 * The cause was the ordering, not the volume. Passing nullsFirst:false emits
 * `desc nulls last`, while a plain `... DESC` index is `desc nulls first`, so
 * the planner could not use idx_player_value_history_captured_at and sorted the
 * whole table instead. Every column here is NOT NULL, so the default ordering
 * is both correct and index-friendly, and the hint is simply left off.
 *
 * A failed lookup still grades as "unknown" rather than "stale": a query that
 * errored tells us nothing about the data, and crying wolf costs more than
 * staying quiet. But it is logged loudly, because "unknown" on a table that
 * should be readable is itself a defect.
 */
export async function checkDataFreshness(
  admin: SupabaseClient<Database>,
  nowMs: number = Date.now(),
  specs: readonly FreshnessSpec[] = FRESHNESS_SPECS,
): Promise<FreshnessResult[]> {
  // One memoised call, and only when a spec actually asks for it. A failure
  // returns null, which grades every table strictly rather than quietly.
  const state = specs.some((s) => s.kickoffGated || s.regularSeasonOnly) ? await getNflState() : null;

  const results = await Promise.all(
    specs.map(async (spec) => {
      try {
        let query = admin.from(spec.table).select(spec.column);
        if (spec.match) query = query.eq(spec.match.column, spec.match.value);
        const { data, error } = await query
          .order(spec.column, { ascending: false })
          .limit(1)
          .maybeSingle()
          .overrideTypes<Record<string, string | null>>();
        if (error) throw error;
        const newestAt = data ? ((data as Record<string, string | null>)[spec.column] ?? null) : null;
        return gradeFreshness(spec, newestAt, nowMs, state);
      } catch (err) {
        console.error(
          `[data-freshness] could not read ${spec.table}, so its freshness is unknown:`,
          err instanceof Error ? err.message : JSON.stringify(err),
        );
        return { ...gradeFreshness(spec, null, nowMs, state), readFailed: true as const };
      }
    }),
  );
  return results;
}
