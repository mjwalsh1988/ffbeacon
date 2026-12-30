/**
 * Sleeper head-to-head schedule sync.
 *
 * Sleeper generates a league's full season schedule at creation time, so weeks
 * far in the future already return populated pairings during the preseason.
 * That is what lets Power Pulse compute strength of schedule and playoff odds
 * before a single game is played.
 *
 * Fetch policy matters here, because a naive implementation costs 18 HTTP calls
 * per league load. The schedule itself never changes once created, so:
 *   - A league with no stored weeks gets the full slate fetched once, in
 *     parallel batches rather than one blocking request at a time.
 *   - Before that full slate, one probe week decides whether there is anything
 *     to fetch at all. Sleeper publishes the whole schedule at once, so a probe
 *     that answers "no games" means the league has no slate yet and the other
 *     17 requests would all come back empty.
 *   - After that we refresh only the weeks that can still move: the current
 *     week and the next two (lineups change), plus any week that is missing,
 *     plus any PAST week that has not settled yet. See `weeksToFetch`.
 *   - A settled week is rechecked in a normal sync when it may have changed.
 *     See `weeksOwedRecheck`: (1) it was last fetched inside the 72 hour stat
 *     correction window, (2) in a bracket league the stored points do not add
 *     up to Sleeper's season points, or (3) scoring was edited since the fetch.
 *     A recheck never makes a good week worse: a failed request, an empty
 *     answer or one with no score keeps the stored rows.
 *   - `force` refetches everything.
 *
 * `syncLeagueSlate` is the whole step for one league: it resolves the NFL week
 * and syncs once, for the derived pass to share with Power Pulse.
 *
 * The stored `points` is the score Sleeper counts, a commissioner's override
 * included (lib/matchup-score.ts). `metadata` keeps both figures.
 *
 * A week whose games are done is marked `is_final` so the engine can treat it as
 * a settled result rather than something to project.
 *
 * WHY PAST WEEKS ARE REFETCHED AT ALL
 *   The window used to run forward only, from the current week to two ahead. A
 *   week was therefore last written while it WAS the current week, which for a
 *   league last opened on Sunday afternoon means a row full of half-played
 *   scores, is_final false, and no further chance to correct itself: once
 *   Sleeper advanced the week it fell out of the window forever. Everything
 *   built on settled results (the retrospective on the Schedule page, the
 *   Manager Ledger) would then be reading a Sunday-afternoon snapshot and
 *   calling it a final score.
 *
 *   So an unsettled past week is refetched until it settles. The cost is
 *   bounded on both sides: a week that HAS points refetches until is_final
 *   flips, which happens on the first sync after Sleeper advances. A week with
 *   no points stored is one of two things. Sleeper publishes the slate early,
 *   so it can be a week written before it was played, in a league nobody opened
 *   since: between the league's start_week and last_scored_leg it is asked for
 *   once more, however old, until it has been asked for after its games. Or it
 *   is a week the league never played, which outside those bounds is chased
 *   only inside SETTLE_LOOKBACK_WEEKS, so an abandoned league does not pay for
 *   eighteen requests on every load forever.
 *
 * Failures are reported, never swallowed. `failedWeeks` lists weeks whose
 * request did not come back, which means the stored slate is incomplete and a
 * caller must not conclude anything from its shape.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import {
  getNflState,
  getSleeperMatchups,
  mapLimit,
  SLEEPER_BATCH_SIZE,
  type SleeperMatchup,
} from "@/lib/sleeper";
import { loadLastKickoffByWeek } from "@/lib/nfl-week";
import { matchupScore } from "@/lib/matchup-score";

type ServiceClient = SupabaseClient<Database>;

/** Regular season plus the deepest playoff week any league runs. */
export const MAX_MATCHUP_WEEK = 18;

/** How many upcoming weeks past the current one get their lineups refreshed. */
const LOOKAHEAD_WEEKS = 2;

/**
 * How far back an unsettled, never-scored week is chased when the league's own
 * last scored week does not show it was played. A week that DID score is chased
 * regardless of age, because that one is a real result waiting to be finalized.
 */
const SETTLE_LOOKBACK_WEEKS = 3;

/**
 * How long after a week's last kickoff its scores must be on Sleeper. An answer
 * fetched later than this with no points means the week has none.
 */
const PLAYED_GRACE_MS = 12 * 60 * 60 * 1000;

/**
 * How long after a week's last kickoff stat corrections and commissioner edits
 * still arrive.
 */
export const STAT_CORRECTION_MS = 72 * 60 * 60 * 1000;
/** The shortest gap between two looks at a week inside that window. */
const RECHECK_IN_WINDOW_MS = 12 * 60 * 60 * 1000;
/** The shortest gap between two looks at a week over a season points mismatch. */
const MISMATCH_RECHECK_MS = 24 * 60 * 60 * 1000;
/** Float drift in season points stays under this; a real correction does not. */
const SEASON_POINTS_TOLERANCE = 0.05;

export type MatchupSyncResult = {
  ok: boolean;
  weeksFetched: number[];
  rowsWritten: number;
  /**
   * Weeks whose Sleeper request failed outright. Non-empty means the stored
   * schedule may be missing games that do exist, so "this league has no
   * schedule" is not a conclusion anyone may draw from it.
   */
  failedWeeks: number[];
  /** True when Sleeper answered for the probe week and published no games. */
  noScheduleYet: boolean;
  /**
   * Settled weeks whose recheck request did not come back. The stored rows are
   * still good, so these are not in failedWeeks and do not clear `ok`.
   */
  recheckFailedWeeks: number[];
  /**
   * Weeks where this run wrote at least one final row that was not final
   * before, or whose points changed.
   */
  finalWeeksChanged: number[];
  error?: string;
};

/**
 * Sleeper's starters array is POSITIONAL, and it is stored that way.
 *
 * `starters[i]` is the player in the i-th startable slot of the league's
 * `roster_positions`, and an unfilled slot is the string "0". This used to be
 * filtered on the way in, which removed the placeholder and shifted every slot
 * below it up by one.
 *
 * The reason that matters is `starters_points`, which was never filtered. The
 * two arrays are only meaningful paired, and filtering one of them made them
 * disagree with each other about which slot every entry after the first gap
 * belongs to. Storing both verbatim is what puts them back in step.
 *
 * The Schedule page is NOT the reason. It reads `metadata.starters`, the
 * verbatim Sleeper object, and falls back to this column only for rows written
 * while the filter was live: see lib/league-schedule/lineups.ts, which explains
 * why it prefers the metadata copy. On anything synced since, that fallback
 * never fires.
 *
 * So both go in verbatim, and every reader filters. `asStringArray` in
 * lib/power-pulse/load.ts already does, which is why this change moves no Power
 * Pulse number; lib/power-pulse/load.test.ts holds that line.
 */
export function normalizeIdList(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return ids.map((id) => (typeof id === "string" ? id : ""));
}

/** What we already hold for one week, as the fetch window reads it. */
export type StoredWeekState = {
  week: number;
  /** True when every stored row for the week is marked final. */
  settled: boolean;
  /** True when at least one roster has a non-zero score stored for the week. */
  scored: boolean;
  /**
   * True when the stored answer was fetched after the week had been played (see
   * askedAfterPlayed below). Absent means unknown, which is read as not asked.
   */
  askedAfterPlayed?: boolean;
  /** True when a settled week is owed a recheck (see weeksOwedRecheck). */
  recheck?: boolean;
};

/**
 * The span of weeks the league has really played, from its own Sleeper
 * settings. Both may be missing: without a last scored week nothing is known to
 * have been played, and without a start week the league started in week 1.
 */
export type SlateBounds = {
  lastScoredLeg?: number | null;
  startWeek?: number | null;
};

function readBounds(bounds: SlateBounds): { leg: number | null; start: number } {
  const leg = Number(bounds.lastScoredLeg);
  const start = Number(bounds.startWeek);
  return {
    leg: Number.isInteger(leg) && leg > 0 ? Math.min(leg, MAX_MATCHUP_WEEK) : null,
    start: Number.isInteger(start) && start > 0 ? start : 1,
  };
}

/** Whether the league's own settings say this week has been played. */
function isPlayedLeagueWeek(week: number, bounds: SlateBounds): boolean {
  const { leg, start } = readBounds(bounds);
  return leg !== null && week >= start && week <= leg;
}

/** The later of two timestamps, ignoring one that cannot be read. */
function laterOf(a: string | null, b: unknown): string | null {
  if (typeof b !== "string" || !Number.isFinite(Date.parse(b))) return a;
  return a === null || Date.parse(b) > Date.parse(a) ? b : a;
}

/** False whenever either time is unknown, so the week is asked for. */
function askedAfterPlayed(syncedAt: string | null, lastKickoff: string | undefined): boolean {
  return Date.parse(syncedAt ?? "") > Date.parse(lastKickoff ?? "") + PLAYED_GRACE_MS;
}

/**
 * THE SETTLED RULE, shared by weeksToFetch and matchupSlateIsSettled: whether a
 * week before the current one still waits for its score. `recentFrom` is the
 * first week of the lookback window.
 */
function weekAwaitsScore(state: StoredWeekState, recentFrom: number, bounds: SlateBounds): boolean {
  if (state.settled) return false;
  if (state.scored || state.week >= recentFrom) return true;
  return isPlayedLeagueWeek(state.week, bounds) && !state.askedAfterPlayed;
}

/**
 * Which weeks need a Sleeper call. Returns every week when the league has no
 * stored schedule, otherwise the volatile window, any gap, any past week that
 * has not settled yet, and any settled past week marked for a recheck.
 *
 * Exported so the policy can be tested without a database or a network. The
 * first three rules, in order:
 *
 *   1. The volatile window. currentWeek through currentWeek + LOOKAHEAD_WEEKS,
 *      because lineups still move there.
 *   2. Gaps. Any week of the season we hold no row for at all.
 *   3. The settle pass. Any week before currentWeek whose stored rows are not
 *      all final. Chased indefinitely when the week has points on the board
 *      (a real result caught mid-play). One with none is chased within
 *      SETTLE_LOOKBACK_WEEKS, and at any age when the league has played it
 *      (`bounds`) and it has not been asked for since its games.
 */
export function weeksToFetch(
  stored: StoredWeekState[],
  currentWeek: number,
  force: boolean,
  bounds: SlateBounds = {},
): number[] {
  const all = Array.from({ length: MAX_MATCHUP_WEEK }, (_, i) => i + 1);
  if (force || stored.length === 0) return all;

  const byWeek = new Map(stored.map((s) => [s.week, s]));
  const wanted = new Set<number>();

  for (let w = currentWeek; w <= Math.min(MAX_MATCHUP_WEEK, currentWeek + LOOKAHEAD_WEEKS); w += 1) {
    wanted.add(w);
  }
  for (const w of all) {
    if (!byWeek.has(w)) wanted.add(w);
  }
  for (const state of stored) {
    if (state.week >= currentWeek) continue;
    if (
      (state.settled && state.recheck) ||
      weekAwaitsScore(state, currentWeek - SETTLE_LOOKBACK_WEEKS, bounds)
    ) {
      wanted.add(state.week);
    }
  }

  return [...wanted].sort((a, b) => a - b);
}

/** What we hold for one week, as the recheck rules read it. */
export type RecheckWeek = {
  week: number;
  settled: boolean;
  /** When the week was last fetched. */
  syncedAt: string | null;
  pointsByRoster: ReadonlyMap<number, number>;
};

export type RecheckInput = {
  now: number;
  currentWeek: number;
  weeks: RecheckWeek[];
  /** The last kickoff of each week. */
  kickoffs: ReadonlyMap<number, string>;
  bounds: SlateBounds;
  playoffWeekStart: number | null;
  /** Sleeper's season points (rosters.points_for), by roster id. */
  seasonPoints: ReadonlyMap<number, number>;
  /** When the league's scoring was last seen to change. */
  scoringChangedAt: string | null;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The regular season weeks whose stored points disagree with Sleeper's season
 * points, or none. Needs a playoff bracket (season points cover the regular
 * season only) and every week of the span stored and final.
 */
function mismatchedSpan(input: RecheckInput): number[] {
  const { leg, start } = readBounds(input.bounds);
  const playoffs = Number(input.playoffWeekStart);
  if (leg === null || !Number.isInteger(playoffs) || playoffs <= 0) return [];
  const last = Math.min(leg, playoffs - 1, input.currentWeek - 1);

  const byWeek = new Map(input.weeks.map((w) => [w.week, w]));
  const span: RecheckWeek[] = [];
  for (let week = start; week <= last; week += 1) {
    const state = byWeek.get(week);
    if (!state?.settled) return [];
    span.push(state);
  }

  const differs = [...input.seasonPoints].some(([rosterId, total]) => {
    if (!Number.isFinite(total) || total <= 0) return false;
    const stored = round2(span.reduce((sum, w) => sum + (w.pointsByRoster.get(rosterId) ?? 0), 0));
    return round2(Math.abs(stored - total)) > SEASON_POINTS_TOLERANCE;
  });
  return differs ? span.map((w) => w.week) : [];
}

/**
 * The settled weeks before the current one that a normal sync must look at
 * again. Each rule turns itself off once the week has been fetched: the fetch
 * moves syncedAt. An unknown time never makes a week owed.
 */
export function weeksOwedRecheck(input: RecheckInput): number[] {
  const { now, currentWeek, kickoffs, scoringChangedAt } = input;
  const mismatched = new Set(mismatchedSpan(input));
  const scoringChanged = Date.parse(scoringChangedAt ?? "");

  return input.weeks
    .filter((state) => {
      if (state.week >= currentWeek || !state.settled) return false;
      const synced = Date.parse(state.syncedAt ?? "");
      const kickoff = Date.parse(kickoffs.get(state.week) ?? "");
      // Stat corrections: last fetched inside the window.
      if (
        synced - kickoff < STAT_CORRECTION_MS &&
        (now - kickoff >= STAT_CORRECTION_MS || now - synced >= RECHECK_IN_WINDOW_MS)
      ) {
        return true;
      }
      if (mismatched.has(state.week) && now - synced >= MISMATCH_RECHECK_MS) return true;
      return scoringChanged > synced;
    })
    .map((state) => state.week)
    .sort((a, b) => a - b);
}

/**
 * Whether the stored slate of a league that has stopped playing holds no week
 * still waiting for its final score. A week up to `lastScoredLeg` is waiting
 * when a row is not final and the week has points (a score caught mid-play), or
 * has none and has not been asked for since its games were played. Weeks after
 * the league's last scored week never settle and are ignored, and so are weeks
 * before its start week. A week Sleeper answered with no points after its games
 * counts as settled however recent: it has no score to wait for. With
 * `beforeWeek`, weeks from it on are ignored too: a sync cannot finalize them
 * yet. A failed read answers false, so the caller keeps checking.
 */
export async function matchupSlateIsSettled(
  supabase: ServiceClient,
  leagueRowId: string,
  season: number,
  lastScoredLeg: number | null,
  startWeek: number | null = null,
  beforeWeek: number | null = null,
): Promise<boolean> {
  const bounds: SlateBounds = { lastScoredLeg, startWeek };
  const { leg, start } = readBounds(bounds);
  // At most 18 weeks of one league's rosters, well under the row cap.
  const { data, error } = await supabase
    .from("league_matchups")
    .select("week, points, synced_at")
    .eq("league_id", leagueRowId)
    .eq("season", season)
    .eq("is_final", false)
    .lte("week", leg ?? MAX_MATCHUP_WEEK);
  if (error || !data) return false;

  // One state per week, from the rows that are not final.
  const byWeek = new Map<number, { scored: boolean; syncedAt: string | null }>();
  for (const row of data) {
    const week = Number(row.week);
    if (beforeWeek !== null && week >= beforeWeek) continue;
    const prior = byWeek.get(week);
    byWeek.set(week, {
      scored: (prior?.scored ?? false) || Number(row.points ?? 0) > 0,
      syncedAt: laterOf(prior?.syncedAt ?? null, row.synced_at),
    });
  }

  // The calendar is read only when it could excuse a week.
  const needsCalendar = [...byWeek].some(
    ([week, s]) => !s.scored && s.syncedAt !== null && isPlayedLeagueWeek(week, bounds),
  );
  const kickoffs = needsCalendar
    ? await loadLastKickoffByWeek(supabase, season)
    : new Map<number, string>();

  // Without a last scored week there is no lookback window to apply.
  const recentFrom = leg === null ? Number.POSITIVE_INFINITY : leg - SETTLE_LOOKBACK_WEEKS + 1;
  return ![...byWeek].some(([week, s]) => {
    const asked = askedAfterPlayed(s.syncedAt, kickoffs.get(week));
    // A week before the league started is excused even inside the lookback.
    if (!s.scored && (asked || (leg !== null && week < start))) return false;
    return weekAwaitsScore(
      { week, settled: false, scored: s.scored, askedAfterPlayed: asked },
      recentFrom,
      bounds,
    );
  });
}

/**
 * Whether a week the league has played, by its own start and last scored week,
 * has no score stored and has not been asked for since its games. A week with
 * no rows at all counts. A failed read answers true: the slate cannot be called
 * complete without seeing it.
 */
export async function playedWeekIsMissing(
  supabase: ServiceClient,
  leagueRowId: string,
  season: number,
  bounds: SlateBounds,
): Promise<boolean> {
  const { leg, start } = readBounds(bounds);
  if (leg === null || start > leg) return false;
  // At most 18 weeks of one league's rosters, well under the row cap.
  const { data, error } = await supabase
    .from("league_matchups")
    .select("week, points, is_final, synced_at")
    .eq("league_id", leagueRowId)
    .eq("season", season)
    .lte("week", leg);
  if (error || !data) return true;

  const byWeek = new Map<number, { scored: boolean; syncedAt: string | null }>();
  for (const row of data) {
    const week = Number(row.week);
    const prior = byWeek.get(week);
    byWeek.set(week, {
      scored: (prior?.scored ?? false) || Boolean(row.is_final) || Number(row.points ?? 0) > 0,
      syncedAt: laterOf(prior?.syncedAt ?? null, row.synced_at),
    });
  }

  const unscored: number[] = [];
  for (let week = start; week <= leg; week += 1) {
    const state = byWeek.get(week);
    if (!state) return true;
    if (!state.scored) unscored.push(week);
  }
  if (unscored.length === 0) return false;
  const kickoffs = await loadLastKickoffByWeek(supabase, season);
  return unscored.some(
    (week) => !askedAfterPlayed(byWeek.get(week)?.syncedAt ?? null, kickoffs.get(week)),
  );
}

export async function syncLeagueMatchups(
  supabase: ServiceClient,
  leagueRowId: string,
  sleeperLeagueId: string,
  season: number,
  currentWeek: number,
  options: { force?: boolean } = {},
): Promise<MatchupSyncResult> {
  const { force = false } = options;

  // A frozen league (a past season fully captured; isPastSeason in
  // lib/league-pulse.ts) is a snapshot: no Sleeper request for it ever again,
  // whoever asks.
  const [{ data: existing, error: existingErr }, { data: leagueRow, error: leagueErr }] =
    await Promise.all([
      supabase
        .from("league_matchups")
        .select("week, sleeper_roster_id, is_final, points, synced_at")
        .eq("league_id", leagueRowId)
        .eq("season", season),
      supabase
        .from("leagues")
        .select(
          "frozen_at, last_scored_leg:metadata->settings->last_scored_leg, start_week:metadata->settings->start_week, playoff_week_start:metadata->settings->playoff_week_start",
        )
        .eq("id", leagueRowId)
        .maybeSingle(),
    ]);
  if (existingErr || leagueErr) {
    return {
      ok: false,
      weeksFetched: [],
      rowsWritten: 0,
      failedWeeks: [],
      noScheduleYet: false,
      recheckFailedWeeks: [],
      finalWeeksChanged: [],
      error: (existingErr ?? leagueErr)?.message,
    };
  }
  const nothingToFetch = (): MatchupSyncResult => ({
    ok: true,
    weeksFetched: [],
    rowsWritten: 0,
    failedWeeks: [],
    noScheduleYet: false,
    recheckFailedWeeks: [],
    finalWeeksChanged: [],
  });
  if (leagueRow?.frozen_at) return nothingToFetch();

  // Collapse the per-roster rows into one state per week: settled when every
  // row for it is final, scored when any roster has points on the board. The
  // rows already final are remembered one by one, because a final row is never
  // written back as unfinished (see the upsert below).
  const stateByWeek = new Map<
    number,
    {
      settled: boolean;
      scored: boolean;
      syncedAt: string | null;
      pointsByRoster: Map<number, number>;
    }
  >();
  const storedFinal = new Set<string>();
  const storedPoints = new Map<string, number>();
  for (const row of existing ?? []) {
    const week = Number(row.week);
    if (!Number.isFinite(week)) continue;
    if (row.is_final) storedFinal.add(`${week}:${Number(row.sleeper_roster_id)}`);
    const points = Number(row.points ?? 0);
    storedPoints.set(`${week}:${Number(row.sleeper_roster_id)}`, points);
    const prior = stateByWeek.get(week);
    const pointsByRoster = prior?.pointsByRoster ?? new Map<number, number>();
    pointsByRoster.set(Number(row.sleeper_roster_id), points);
    stateByWeek.set(week, {
      settled: (prior?.settled ?? true) && Boolean(row.is_final),
      scored: (prior?.scored ?? false) || (Number.isFinite(points) && points > 0),
      syncedAt: laterOf(prior?.syncedAt ?? null, row.synced_at),
      pointsByRoster,
    });
  }

  const bounds: SlateBounds = {
    lastScoredLeg: Number(leagueRow?.last_scored_leg),
    startWeek: Number(leagueRow?.start_week),
  };
  // A forced sync fetches everything, so only a normal one asks which settled
  // weeks are owed another look.
  const canRecheck =
    !force && [...stateByWeek].some(([week, s]) => s.settled && week < currentWeek);
  let kickoffs = new Map<number, string>();
  let recheck = new Set<number>();
  if (canRecheck) {
    const [calendar, rosterRead, scoringRead] = await Promise.all([
      loadLastKickoffByWeek(supabase, season),
      // One row per roster of one league, well under the row cap.
      supabase.from("rosters").select("sleeper_roster_id, points_for").eq("league_id", leagueRowId),
      supabase
        .from("league_activity")
        .select("occurred_at")
        .eq("league_id", leagueRowId)
        .eq("kind", "scoring_change")
        .order("occurred_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    // A failed read skips its own rule and never fails the sync.
    if (rosterRead.error) {
      console.warn(
        `[syncLeagueMatchups] season points read failed for ${leagueRowId}: ${rosterRead.error.message}`,
      );
    }
    if (scoringRead.error) {
      console.warn(
        `[syncLeagueMatchups] scoring change read failed for ${leagueRowId}: ${scoringRead.error.message}`,
      );
    }
    kickoffs = calendar;
    recheck = new Set(
      weeksOwedRecheck({
        now: Date.now(),
        currentWeek,
        weeks: [...stateByWeek].map(([week, s]) => ({ week, ...s })),
        kickoffs,
        bounds,
        playoffWeekStart: Number(leagueRow?.playoff_week_start),
        seasonPoints: new Map(
          (rosterRead.error ? [] : (rosterRead.data ?? [])).map((r) => [
            Number(r.sleeper_roster_id),
            Number(r.points_for),
          ]),
        ),
        scoringChangedAt: scoringRead.error ? null : (scoringRead.data?.occurred_at ?? null),
      }),
    );
  } else if (
    // The calendar is read only when it could excuse a week: an old, played,
    // unscored one.
    !force &&
    [...stateByWeek].some(
      ([week, s]) =>
        !s.settled &&
        !s.scored &&
        week < currentWeek - SETTLE_LOOKBACK_WEEKS &&
        isPlayedLeagueWeek(week, bounds),
    )
  ) {
    kickoffs = await loadLastKickoffByWeek(supabase, season);
  }
  const storedState: StoredWeekState[] = [...stateByWeek.entries()]
    .map(([week, { settled, scored, syncedAt }]) => ({
      week,
      settled,
      scored,
      askedAfterPlayed: askedAfterPlayed(syncedAt, kickoffs.get(week)),
      recheck: recheck.has(week),
    }))
    .sort((a, b) => a.week - b.week);

  let targets = weeksToFetch(storedState, currentWeek, force, bounds);
  if (targets.length === 0) return nothingToFetch();

  const nowIso = new Date().toISOString();
  const rows: Database["public"]["Tables"]["league_matchups"]["Insert"][] = [];
  const fetched: number[] = [];
  const failed: number[] = [];
  const recheckFailed: number[] = [];
  const collected = new Map<number, SleeperMatchup[]>();

  // Probe before committing to the full slate. Only for a league with nothing
  // stored: a forced fetch or a repair of many old weeks also asks for more
  // than a batch, and an empty first answer there must not read as "this league
  // has no schedule", which makes the caller delete its Power Pulse rows. A
  // league with stored weeks has one, whatever a single week answers.
  let noScheduleYet = false;
  if (targets.length > SLEEPER_BATCH_SIZE && storedState.length === 0) {
    const probeWeek = targets[0];
    const probe = await getSleeperMatchups(sleeperLeagueId, probeWeek);
    if (probe === null) {
      failed.push(probeWeek);
    } else if (probe.length === 0) {
      // Sleeper answered and has nothing. The rest of the season is the same
      // answer, so stop here instead of spending 17 more requests on it.
      noScheduleYet = true;
      targets = [];
    } else {
      collected.set(probeWeek, probe);
      fetched.push(probeWeek);
    }
    targets = targets.filter((w) => w !== probeWeek);
  }

  const results = await mapLimit(targets, SLEEPER_BATCH_SIZE, (week) =>
    getSleeperMatchups(sleeperLeagueId, week),
  );
  // Played past weeks we hold rows for that Sleeper now answers with nothing.
  const emptyPlayedWeeks: number[] = [];
  targets.forEach((week, i) => {
    const matchups = results[i];
    if (matchups === null) {
      // A failed recheck leaves a good week stored, and its synced_at alone, so
      // it is asked again.
      (recheck.has(week) ? recheckFailed : failed).push(week);
      return;
    }
    if (matchups.length === 0) {
      if (
        recheck.has(week) ||
        (week < currentWeek && stateByWeek.has(week) && isPlayedLeagueWeek(week, bounds))
      ) {
        emptyPlayedWeeks.push(week);
      }
      return;
    }
    collected.set(week, matchups);
    fetched.push(week);
  });

  const changedFinal = new Set<number>();
  for (const [week, matchups] of [...collected.entries()].sort((a, b) => a[0] - b[0])) {
    // Whether the week was PLAYED is a fact about the week, not about one
    // roster. It used to be tested per row as `points > 0`, which read a
    // legitimate zero as "not played yet": a roster on a playoff bye, or one
    // whose every starter was on bye, never settled and was re-fetched for the
    // rest of the season while every other roster in the same week was final.
    const weekHasScoring = matchups.some((m) => (matchupScore(m) ?? 0) > 0);
    // An answer with no score at all never overwrites a week being rechecked,
    // or a scored final week (in the offseason weeks 1 to 3 of a finished
    // season are asked for again). Only the time of asking is recorded.
    const stored = stateByWeek.get(week);
    if (!weekHasScoring && (recheck.has(week) || (stored?.settled && stored.scored))) {
      emptyPlayedWeeks.push(week);
      continue;
    }
    const weekIsFinal = week < currentWeek && weekHasScoring;

    for (const m of matchups) {
      const rosterId = Number(m.roster_id);
      if (!Number.isFinite(rosterId)) continue;
      const points = matchupScore(m) ?? 0;
      const key = `${week}:${rosterId}`;
      // A row already stored as final stays final: a week settles once, and a
      // later answer never reopens it.
      const isFinal = weekIsFinal || storedFinal.has(key);
      if (
        isFinal &&
        (!storedFinal.has(key) || Math.abs(points - (storedPoints.get(key) ?? 0)) >= 0.005)
      ) {
        changedFinal.add(week);
      }
      rows.push({
        league_id: leagueRowId,
        season,
        week,
        sleeper_roster_id: rosterId,
        matchup_id:
          m.matchup_id === null || m.matchup_id === undefined ? null : Number(m.matchup_id),
        points,
        // Verbatim, placeholders included. See normalizeIdList above.
        starter_ids: normalizeIdList(m.starters) as unknown as JsonColumn,
        starter_points: (m.starters_points ?? []) as unknown as JsonColumn,
        player_ids: normalizeIdList(m.players) as unknown as JsonColumn,
        player_points: (m.players_points ?? {}) as unknown as JsonColumn,
        // A past week with points on the board is settled, for every roster in
        // it. A past week with no points anywhere is a league that has not
        // started yet, which stays projectable. See weekHasScoring above.
        is_final: isFinal,
        metadata: m as unknown as Json,
        synced_at: nowIso,
      });
    }
  }

  fetched.sort((a, b) => a - b);
  failed.sort((a, b) => a - b);
  recheckFailed.sort((a, b) => a - b);

  // An empty answer writes no row, so only the time of asking is recorded.
  // Without it askedAfterPlayed never turns true and the week is asked forever.
  if (emptyPlayedWeeks.length > 0) {
    const { error } = await supabase
      .from("league_matchups")
      .update({ synced_at: nowIso })
      .eq("league_id", leagueRowId)
      .eq("season", season)
      .in("week", emptyPlayedWeeks);
    if (error) {
      return {
        ok: false,
        weeksFetched: fetched,
        rowsWritten: 0,
        failedWeeks: failed,
        noScheduleYet,
        recheckFailedWeeks: recheckFailed,
        finalWeeksChanged: [],
        error: error.message,
      };
    }
  }

  if (rows.length === 0) {
    return {
      ok: failed.length === 0,
      weeksFetched: fetched,
      rowsWritten: 0,
      failedWeeks: failed,
      noScheduleYet,
      recheckFailedWeeks: recheckFailed,
      finalWeeksChanged: [],
      error: failed.length > 0 ? `Sleeper did not answer for weeks ${failed.join(", ")}` : undefined,
    };
  }

  const CHUNK = 500;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await supabase
      .from("league_matchups")
      .upsert(rows.slice(i, i + CHUNK), { onConflict: "league_id,week,sleeper_roster_id" });
    if (error) {
      return {
        ok: false,
        weeksFetched: fetched,
        rowsWritten: i,
        failedWeeks: failed,
        noScheduleYet,
        recheckFailedWeeks: recheckFailed,
        // An earlier chunk is stored, so what it may have changed still has to
        // reach Power Pulse.
        finalWeeksChanged: i > 0 ? [...changedFinal].sort((a, b) => a - b) : [],
        error: error.message,
      };
    }
  }

  return {
    ok: failed.length === 0,
    weeksFetched: fetched,
    rowsWritten: rows.length,
    failedWeeks: failed,
    noScheduleYet,
    recheckFailedWeeks: recheckFailed,
    finalWeeksChanged: [...changedFinal].sort((a, b) => a - b),
    error: failed.length > 0 ? `Sleeper did not answer for weeks ${failed.join(", ")}` : undefined,
  };
}

/** One sync of a league's slate, and the week it was made against. */
export type LeagueSlateSync = MatchupSyncResult & { currentWeek: number | null };

/**
 * Resolve the NFL week and sync the league's slate. Never throws: an unknown
 * week (no request made) and a thrown error both come back as `ok: false`.
 * `past` is a finished season: every week of it is played, and Sleeper's NFL
 * state is not asked.
 */
export async function syncLeagueSlate(
  supabase: ServiceClient,
  league: { leagueRowId: string; sleeperLeagueId: string; season: number },
  options: { force?: boolean; past?: boolean } = {},
): Promise<LeagueSlateSync> {
  const failed = (currentWeek: number | null, error: string): LeagueSlateSync => ({
    ok: false,
    weeksFetched: [],
    rowsWritten: 0,
    failedWeeks: [],
    noScheduleYet: false,
    recheckFailedWeeks: [],
    finalWeeksChanged: [],
    currentWeek,
    error,
  });
  let currentWeek: number | null = null;
  try {
    currentWeek = options.past
      ? MAX_MATCHUP_WEEK + 1
      : resolveCurrentWeek(await getNflState(), league.season, MAX_MATCHUP_WEEK + 1);
    if (currentWeek === null) return failed(null, "NFL week unknown (Sleeper state did not answer)");
    const sync = await syncLeagueMatchups(
      supabase,
      league.leagueRowId,
      league.sleeperLeagueId,
      league.season,
      currentWeek,
      { force: options.force },
    );
    return { ...sync, currentWeek };
  } catch (err) {
    const message = (err as Error).message;
    console.warn(`[syncLeagueSlate] failed for ${league.leagueRowId}: ${message}`);
    return failed(currentWeek, message);
  }
}

/**
 * The first week that has not been played yet, or null when it is unknown.
 *
 * NULL MEANS "SKIP", NEVER "WEEK 1". A null NFL state is a Sleeper request that
 * did not come back. Reading it as week 1 told every caller that nothing had
 * been played: the matchup sync stopped treating past weeks as settled, and the
 * engines projected a whole season that was half over and cached the result.
 * A caller that gets null skips its sync and its compute and serves what is
 * stored.
 *
 * Sleeper's NFL state reports week 0 during the preseason, which would make
 * every projection loop empty, so the preseason and offseason both resolve to
 * week 1. In the NFL postseason every fantasy week has been played (no league
 * runs past week 18), so it resolves past the last matchup week, the same
 * answer a past season gets.
 *
 * `_playoffWeekStart` is no longer read. It stays in the signature so the
 * callers do not all change at once.
 */
export function resolveCurrentWeek(
  state: { week?: number; season_type?: string; season?: string } | null,
  season: number,
  _playoffWeekStart: number,
): number | null {
  if (!state) return null;
  const stateSeason = Number(state.season);
  if (Number.isFinite(stateSeason) && stateSeason !== season) {
    // Looking at a past season: everything is played.
    return stateSeason > season ? MAX_MATCHUP_WEEK + 1 : 1;
  }
  if (state.season_type === "regular") {
    return Math.max(1, Math.min(MAX_MATCHUP_WEEK, Number(state.week) || 1));
  }
  if (state.season_type === "post") return MAX_MATCHUP_WEEK + 1;
  // "pre" and "off" both mean nothing has been played.
  return 1;
}
