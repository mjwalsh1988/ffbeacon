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
 *   - `force` refetches everything.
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
import { getSleeperMatchups, mapLimit, SLEEPER_BATCH_SIZE, type SleeperMatchup } from "@/lib/sleeper";
import { loadLastKickoffByWeek } from "@/lib/nfl-week";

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
 * stored schedule, otherwise the volatile window, any gap, and any past week
 * that has not settled yet.
 *
 * Exported so the policy can be tested without a database or a network. The
 * three rules, in order:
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
    if (weekAwaitsScore(state, currentWeek - SETTLE_LOOKBACK_WEEKS, bounds)) {
      wanted.add(state.week);
    }
  }

  return [...wanted].sort((a, b) => a - b);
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
          "frozen_at, last_scored_leg:metadata->settings->last_scored_leg, start_week:metadata->settings->start_week",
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
      error: (existingErr ?? leagueErr)?.message,
    };
  }
  if (leagueRow?.frozen_at) {
    return { ok: true, weeksFetched: [], rowsWritten: 0, failedWeeks: [], noScheduleYet: false };
  }

  // Collapse the per-roster rows into one state per week: settled when every
  // row for it is final, scored when any roster has points on the board. The
  // rows already final are remembered one by one, because a final row is never
  // written back as unfinished (see the upsert below).
  const stateByWeek = new Map<
    number,
    { settled: boolean; scored: boolean; syncedAt: string | null }
  >();
  const storedFinal = new Set<string>();
  for (const row of existing ?? []) {
    const week = Number(row.week);
    if (!Number.isFinite(week)) continue;
    if (row.is_final) storedFinal.add(`${week}:${Number(row.sleeper_roster_id)}`);
    const points = Number(row.points ?? 0);
    const prior = stateByWeek.get(week);
    stateByWeek.set(week, {
      settled: (prior?.settled ?? true) && Boolean(row.is_final),
      scored: (prior?.scored ?? false) || (Number.isFinite(points) && points > 0),
      syncedAt: laterOf(prior?.syncedAt ?? null, row.synced_at),
    });
  }

  const bounds: SlateBounds = {
    lastScoredLeg: Number(leagueRow?.last_scored_leg),
    startWeek: Number(leagueRow?.start_week),
  };
  // The calendar is read only when it could excuse a week: an old, played,
  // unscored one.
  const needsCalendar =
    !force &&
    [...stateByWeek].some(
      ([week, s]) =>
        !s.settled &&
        !s.scored &&
        week < currentWeek - SETTLE_LOOKBACK_WEEKS &&
        isPlayedLeagueWeek(week, bounds),
    );
  const kickoffs = needsCalendar
    ? await loadLastKickoffByWeek(supabase, season)
    : new Map<number, string>();
  const storedState: StoredWeekState[] = [...stateByWeek.entries()]
    .map(([week, { settled, scored, syncedAt }]) => ({
      week,
      settled,
      scored,
      askedAfterPlayed: askedAfterPlayed(syncedAt, kickoffs.get(week)),
    }))
    .sort((a, b) => a.week - b.week);

  let targets = weeksToFetch(storedState, currentWeek, force, bounds);
  if (targets.length === 0) {
    return { ok: true, weeksFetched: [], rowsWritten: 0, failedWeeks: [], noScheduleYet: false };
  }

  const nowIso = new Date().toISOString();
  const rows: Database["public"]["Tables"]["league_matchups"]["Insert"][] = [];
  const fetched: number[] = [];
  const failed: number[] = [];
  const collected = new Map<number, SleeperMatchup[]>();

  // Probe before committing to the full slate. Only for a league with nothing
  // stored, or a forced fetch: a repair of many old weeks also asks for more
  // than a batch, and an empty first answer there must not read as "this league
  // has no schedule", which makes the caller delete its Power Pulse rows.
  let noScheduleYet = false;
  if (targets.length > SLEEPER_BATCH_SIZE && (force || storedState.length === 0)) {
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
      failed.push(week);
      return;
    }
    if (matchups.length === 0) {
      if (week < currentWeek && stateByWeek.has(week) && isPlayedLeagueWeek(week, bounds)) {
        emptyPlayedWeeks.push(week);
      }
      return;
    }
    collected.set(week, matchups);
    fetched.push(week);
  });

  for (const [week, matchups] of [...collected.entries()].sort((a, b) => a[0] - b[0])) {
    // Whether the week was PLAYED is a fact about the week, not about one
    // roster. It used to be tested per row as `points > 0`, which read a
    // legitimate zero as "not played yet": a roster on a playoff bye, or one
    // whose every starter was on bye, never settled and was re-fetched for the
    // rest of the season while every other roster in the same week was final.
    const weekHasScoring = matchups.some((m) => {
      const p = Number(m.points ?? 0);
      return Number.isFinite(p) && p > 0;
    });
    const weekIsFinal = week < currentWeek && weekHasScoring;

    for (const m of matchups) {
      const rosterId = Number(m.roster_id);
      if (!Number.isFinite(rosterId)) continue;
      const points = Number(m.points ?? 0);
      rows.push({
        league_id: leagueRowId,
        season,
        week,
        sleeper_roster_id: rosterId,
        matchup_id:
          m.matchup_id === null || m.matchup_id === undefined ? null : Number(m.matchup_id),
        points: Number.isFinite(points) ? points : 0,
        // Verbatim, placeholders included. See normalizeIdList above.
        starter_ids: normalizeIdList(m.starters) as unknown as JsonColumn,
        starter_points: (m.starters_points ?? []) as unknown as JsonColumn,
        player_ids: normalizeIdList(m.players) as unknown as JsonColumn,
        player_points: (m.players_points ?? {}) as unknown as JsonColumn,
        // A past week with points on the board is settled, for every roster in
        // it. A past week with no points anywhere is a league that has not
        // started yet, which stays projectable. See weekHasScoring above.
        // A row already stored as final stays final: a week settles once, and
        // a later answer (a stat correction caught mid-week, a currentWeek
        // that resolved lower than before) never reopens it.
        is_final: weekIsFinal || storedFinal.has(`${week}:${rosterId}`),
        metadata: m as unknown as Json,
        synced_at: nowIso,
      });
    }
  }

  fetched.sort((a, b) => a - b);
  failed.sort((a, b) => a - b);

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
    error: failed.length > 0 ? `Sleeper did not answer for weeks ${failed.join(", ")}` : undefined,
  };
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
