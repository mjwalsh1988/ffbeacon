/**
 * NO `import "server-only"` HERE, DELIBERATELY.
 *
 * This module is reached from `lib/league-pulse.ts`, which is imported by CLI
 * scripts (`npm run pulse:league`, the relay runner, the power-rankings recalc)
 * that run under tsx with no Next.js resolver. `server-only` does not resolve
 * there, so adding the guard breaks every one of those scripts at import time
 * rather than protecting anything. league-pulse itself omits it for the same
 * reason. The service-role client is passed in by the caller, so nothing here
 * can reach a secret on its own.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { normalizeDraftPicks } from "@/lib/sleeper-draft-picks";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { writeActivity } from "./record";
import type { ActivityKind, ActivityPickRef, PendingActivity } from "./types";

/**
 * Turning what we already store into activity.
 *
 * Two of the five categories need no detection at all, because the facts are
 * already on disk with timestamps we can stand behind:
 *
 *   TRANSACTIONS carry Sleeper's own `created_at_sleeper`, to the second. Those
 *   events are marked `exact` and the card prints the time.
 *
 *   RESULTS are settled scores in `league_matchups`. What we do NOT have is the
 *   moment the game ended, so the timestamp is derived from the NFL week (see
 *   `nflWeekEndUtc`) and the card leads with "Week 6, final" instead of a clock
 *   time nobody measured.
 *
 * WHY PROJECT AT ALL RATHER THAN READING THOSE TABLES IN THE FEED. One ordering
 * and one cursor. A feed that mixes three sources has three cursors and no
 * stable sort, and "the next twenty things" stops being expressible. The cost
 * is one bounded insert per sync, and the unique index makes a repeat free.
 *
 * BACK HISTORY IS FILLED IN FULL, on purpose, and this is where the on-site log
 * deliberately differs from League Relay. The relay has a watermark because
 * replaying September into a Discord channel in November would be spam. A page
 * a reader scrolls has the opposite need: they want the season.
 */

type ServiceClient = SupabaseClient<Database>;

/**
 * How far back a routine resync re-reads.
 *
 * Sleeper backfills. A transaction can land in our table carrying a
 * `created_at_sleeper` EARLIER than one we have already projected, because the
 * week it belongs to was refetched. The sync looks back three weeks from the
 * newest stored one, four league weeks in all; five weeks here covers that. The
 * unique dedupe key makes the overlap free. Trades have no window at all.
 */
const TRANSACTION_OVERLAP_MS = 35 * 24 * 60 * 60 * 1000;

/** Sleeper's own ceiling. Matches MAX_MATCHUP_WEEK in lib/league-matchups.ts. */
const MAX_PROJECTED_WEEK = 18;

/**
 * The two halves of the projection. They are separate because they wait on
 * different writers: moves on the transaction capture, results on the matchup
 * refresh (see runSharedDerivedPass in lib/league-pulse.ts). Neither one ever
 * fails the caller.
 */
export async function projectTransactionActivity(
  supabase: ServiceClient,
  leagueRowId: string,
  /** `force` (a Refresh) reads every stored move, not just the recent ones. */
  options: { force?: boolean } = {},
): Promise<number> {
  return projectTransactions(supabase, leagueRowId, options.force ?? false).catch((err: Error) => {
    console.warn(`[league-activity] transaction projection failed: ${err.message}`);
    return 0;
  });
}

export async function projectResultActivity(
  supabase: ServiceClient,
  leagueRowId: string,
  season: number,
  /**
   * The league's own current week, from Sleeper's `settings.leg`.
   *
   * Required, and not optional, because it is what decides whether a game has
   * been played. Null means we do not know, and results are skipped rather
   * than guessed at.
   */
  currentWeek: number | null,
  /**
   * `force` (a Refresh) reads every week, so an old correction is picked up.
   * `compareAll` also reads a recorded week whose stored scores have changed.
   */
  options: { force?: boolean; compareAll?: boolean } = {},
): Promise<number> {
  return projectMatchupResults(supabase, leagueRowId, season, currentWeek, options).catch((err: Error) => {
    console.warn(`[league-activity] result projection failed: ${err.message}`);
    return 0;
  });
}

/* -------------------------------------------------------------------------- */
/* Transactions                                                               */
/* -------------------------------------------------------------------------- */

async function projectTransactions(
  supabase: ServiceClient,
  leagueRowId: string,
  force: boolean,
): Promise<number> {
  // The gate. One indexed row: the newest transaction already recorded. Without
  // it every sync would re-read and re-upsert the league's entire history to
  // discover that all of it is already there.
  const { data: newest } = await supabase
    .from("league_activity")
    .select("occurred_at")
    .eq("league_id", leagueRowId)
    .eq("category", "transaction")
    .order("occurred_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // Trades are read with no date window: one is dated by its offer and can go
  // through months later, in the offseason above all. A league has few. A
  // forced pass reads every move.
  const windowStart =
    !force && newest?.occurred_at
      ? new Date(new Date(newest.occurred_at).getTime() - TRANSACTION_OVERLAP_MS).toISOString()
      : null;

  // Paged: a first backfill of a busy league reads more than 1000 rows, and a
  // single capped read silently dropped the oldest ones.
  const readTransactions = () =>
    fetchAllRows("league activity transactions", (from, to) => {
      let page = supabase
        .from("league_transactions")
        // NOT `metadata`. That column holds the FULL raw Sleeper transaction, and
        // the only thing this needs out of it is one number. Selecting the whole
        // object made a routine resync pull a couple of hundred kilobytes of JSON
        // to discover that every row was already recorded. PostgREST can project
        // the single field instead, so the row comes back with a scalar on it.
        .select(
          "sleeper_transaction_id, type, status, week, season, adds, drops, draft_picks, waiver_budget, roster_ids, created_at_sleeper, waiver_bid:metadata->settings->waiver_bid",
        )
        .eq("league_id", leagueRowId)
        .not("created_at_sleeper", "is", null);
      if (windowStart) page = page.or(`type.eq.trade,created_at_sleeper.gte.${windowStart}`);
      return page
        .order("created_at_sleeper", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to);
    });

  // THE KEYS WE ALREADY HOLD FOR THOSE SAME ROWS, read in the same wave.
  //
  // Without this the steady state was an `INSERT ... ON CONFLICT DO NOTHING`
  // for a window of rows that all already existed, on every sync, forever. That
  // is not free: Postgres speculatively inserts each row, detects the conflict
  // and kills the tuple, which dirties heap pages, writes WAL and leaves work
  // for autovacuum. The index-scan counter told the story plainly, 641 probes
  // against 119 stored rows. Reading the keys costs about what the write cost,
  // and in the common case there is then nothing to write at all.
  //
  // Paged: five weeks of a busy league can pass 1000 rows. A failed read is
  // harmless, because the unique key ignores a repeat.
  const readKeys = async (): Promise<Array<{ dedupe_key: string }>> => {
    if (!newest?.occurred_at) return [];
    return fetchAllRows("league activity transaction keys", (from, to) => {
      let page = supabase
        .from("league_activity")
        .select("dedupe_key")
        .eq("league_id", leagueRowId)
        .eq("category", "transaction");
      if (windowStart) page = page.or(`kind.eq.trade,occurred_at.gte.${windowStart}`);
      return page.order("id", { ascending: true }).range(from, to);
    }).catch((err: Error) => {
      console.warn(`[league-activity] ${err.message}`);
      return [];
    });
  };

  const [rows, keys] = await Promise.all([readTransactions(), readKeys()]);
  if (rows.length === 0) return 0;

  const known = new Set(keys.map((r) => r.dedupe_key));
  const events: PendingActivity[] = [];
  for (const row of rows) {
    const built = buildTransactionEvent(row);
    // `writeActivity` prefixes the league id onto the key, so compare against
    // the prefixed form rather than the builder's.
    if (built && !known.has(`${leagueRowId}:${built.dedupeKey}`)) events.push(built);
  }

  return writeActivity(supabase, leagueRowId, events);
}

type TransactionRow = {
  sleeper_transaction_id: string;
  type: string;
  status: string | null;
  week: number | null;
  season: number | null;
  adds: Json;
  drops: Json;
  draft_picks: Json;
  waiver_budget: Json;
  roster_ids: Json;
  created_at_sleeper: string | null;
  /** Projected out of `metadata.settings.waiver_bid`. See the select above. */
  waiver_bid?: unknown;
};

/**
 * One transaction becomes one event.
 *
 * A FAILED waiver claim is not activity. Sleeper records every losing bid with
 * `status: 'failed'`, and a league of twelve managers bidding on one running
 * back would produce eleven cards about a player who did not move.
 */
export function buildTransactionEvent(row: TransactionRow): PendingActivity | null {
  if (!row.created_at_sleeper) return null;
  const status = (row.status ?? "").toLowerCase();
  if (status && status !== "complete") return null;

  const kind = transactionKind(row.type);
  if (!kind) return null;

  const adds = asIdMap(row.adds);
  const drops = asIdMap(row.drops);
  const rosterIds = asNumberList(row.roster_ids);
  const picks = readPicks(row.draft_picks);
  const budget = asBudget(row.waiver_budget);

  // A transaction that moves nothing at all is Sleeper bookkeeping, not news.
  if (
    Object.keys(adds).length === 0 &&
    Object.keys(drops).length === 0 &&
    picks.length === 0 &&
    budget.length === 0
  ) {
    return null;
  }

  const playerIds = [...new Set([...Object.keys(adds), ...Object.keys(drops)])];

  // A MOVE THAT TOUCHES TWO ROSTERS NEEDS TWO SIDES, whatever Sleeper calls it.
  //
  // The flat `{rosterId, adds, drops}` shape throws away the per-player roster
  // mapping `asIdMap` just built, which is fine for a waiver claim (one team)
  // and wrong for a commissioner-executed trade: with `adds = {X: 3}` and
  // `drops = {Y: 5}` the card said "Team 3 swapped X in for Y" when it was Team
  // 5 who gave Y up, and nothing in the stored payload could recover that.
  const involved = new Set<number>([
    ...rosterIds,
    ...Object.values(adds).map(Number),
    ...Object.values(drops).map(Number),
  ]);
  const twoSided = kind === "trade" || involved.size > 1;

  const payload = twoSided
    ? { sides: tradeSides(rosterIds, adds, drops, picks, budget) }
    : {
        rosterId: rosterIds[0] ?? null,
        adds: Object.keys(adds),
        drops: Object.keys(drops),
        bid: readWaiverBid(row.waiver_bid),
        status: row.status ?? null,
        // Sleeper's own word for this move, kept so the card's deep link can
        // filter the transactions page by the type that page actually stores.
        sleeperType: row.type ?? null,
      };

  return {
    kind,
    // The Sleeper transaction id is already unique and already stable, so the
    // key needs nothing else. A resync of the same week re-derives the same key
    // and the insert is a no-op.
    dedupeKey: `tx:${row.sleeper_transaction_id}`,
    occurredAt: row.created_at_sleeper,
    precision: "exact",
    observedFrom: null,
    season: row.season == null ? null : Number(row.season),
    week: row.week == null ? null : Number(row.week),
    rosterIds,
    playerIds,
    payload,
  };
}

function transactionKind(type: string): ActivityKind | null {
  switch ((type ?? "").toLowerCase()) {
    case "trade":
      return "trade";
    case "waiver":
      return "waiver";
    case "free_agent":
      return "free_agent";
    case "commissioner":
      return "commissioner_move";
    default:
      // An unknown Sleeper type is filed as a commissioner move rather than
      // dropped: it happened, and a card that names the assets is better than
      // silence even when we cannot name the mechanism. `sleeperType` on the
      // payload keeps the original word so the deep link still lands on rows.
      return "commissioner_move";
  }
}

/**
 * Who got what.
 *
 * Sleeper describes a trade as one flat set of adds and drops keyed by roster,
 * which is correct and unreadable. A card needs two columns, so the flat form
 * is regrouped per roster here, once, at write time.
 */
function tradeSides(
  rosterIds: number[],
  adds: Record<string, number>,
  drops: Record<string, number>,
  picks: Array<ActivityPickRef & { ownerRosterId: number | null }>,
  budget: Array<{ sender: number; receiver: number; amount: number }>,
): Array<{
  rosterId: number;
  players: string[];
  picks: ActivityPickRef[];
  faab: number;
}> {
  // Every roster the trade touches, including one that only sent something.
  const involved = new Set<number>(rosterIds);
  for (const rid of Object.values(adds)) involved.add(Number(rid));
  for (const rid of Object.values(drops)) involved.add(Number(rid));
  for (const p of picks) if (p.ownerRosterId != null) involved.add(p.ownerRosterId);
  for (const b of budget) {
    involved.add(b.receiver);
    involved.add(b.sender);
  }

  return [...involved]
    .filter((r) => Number.isFinite(r))
    .sort((a, b) => a - b)
    .map((rosterId) => ({
      rosterId,
      players: Object.entries(adds)
        .filter(([, rid]) => Number(rid) === rosterId)
        .map(([pid]) => pid),
      picks: picks
        .filter((p) => p.ownerRosterId === rosterId)
        .map(({ season, round, originalRosterId }) => ({
          season,
          round,
          originalRosterId,
        })),
      faab: budget
        .filter((b) => b.receiver === rosterId)
        .reduce((sum, b) => sum + (Number.isFinite(b.amount) ? b.amount : 0), 0),
    }));
}

/* -------------------------------------------------------------------------- */
/* Results                                                                    */
/* -------------------------------------------------------------------------- */

async function projectMatchupResults(
  supabase: ServiceClient,
  leagueRowId: string,
  season: number,
  currentWeek: number | null,
  options: { force?: boolean; compareAll?: boolean },
): Promise<number> {
  const { force = false, compareAll = false } = options;
  if (!Number.isFinite(season) || season <= 0) return 0;
  // We cannot tell a played week from an unplayed one without knowing where the
  // league is. Skipping beats guessing: a wrong answer here invents results.
  if (currentWeek == null || !Number.isFinite(currentWeek) || currentWeek <= 1) return 0;

  // WHICH WEEKS STILL NEED READING.
  //
  // The gate used to be "the furthest week already recorded, and everything
  // after it", which permanently skipped any earlier week that became readable
  // late. `syncLeagueMatchups` tolerates and reports `failedWeeks`, so a
  // throttled fetch for week 5 while week 6 succeeded is a normal Tuesday, and
  // week 5 would then never have been looked at again. Keying on which weeks
  // are MISSING has no such hole.
  //
  // The most recently played week is re-read even when it is recorded, because
  // its scores can be corrected after we first recorded them. A forced pass
  // refetched every week, so it compares every week. With `compareAll`, an
  // older week is read too when its stored scores differ from what was recorded.
  //
  // The current week is asked for too: a finished league's leg stays on its last
  // week, usually the title game. An unfinished week is turned away below.
  const { data: recordedRows, error: recordedErr } = await supabase
    .from("league_activity")
    .select("week, dedupe_key, payload")
    .eq("league_id", leagueRowId)
    .eq("kind", "matchup_result")
    .eq("season", season);
  if (recordedErr) throw new Error(recordedErr.message);

  const recorded = new Set((recordedRows ?? []).map((r) => Number(r.week)));
  const targets: number[] = [];
  for (let week = 1; week <= Math.min(currentWeek, MAX_PROJECTED_WEEK); week += 1) {
    if (force || !recorded.has(week) || week >= currentWeek - 1) targets.push(week);
  }
  if (compareAll && !force) {
    const changedWeeks = await changedRecordedWeeks(supabase, leagueRowId, season, recordedRows ?? []);
    for (const week of changedWeeks) {
      if (week <= Math.min(currentWeek, MAX_PROJECTED_WEEK) && !targets.includes(week)) {
        targets.push(week);
      }
    }
    targets.sort((a, b) => a - b);
  }
  if (targets.length === 0) return 0;

  const { data: rows, error } = await supabase
    .from("league_matchups")
    .select("week, matchup_id, sleeper_roster_id, points, starter_ids, player_points, is_final")
    .eq("league_id", leagueRowId)
    .eq("season", season)
    .in("week", targets)
    .not("matchup_id", "is", null);
  if (error) throw new Error(error.message);
  if (!rows || rows.length === 0) return 0;

  // Only weeks whose scores are settled. Judged by the week, not the row: a
  // final row settles it, so a roster that scored nothing cannot hold back the
  // game it played in. An unfinished row with points keeps it open, because a
  // write split in two can leave a week part old and part new. An unsettled week
  // stays unrecorded, so it is retried.
  const open = new Set(
    rows.filter((r) => !r.is_final && Number(r.points ?? 0) > 0).map((r) => Number(r.week)),
  );
  const finalWeeks = new Set(
    rows.filter((r) => r.is_final && !open.has(Number(r.week))).map((r) => Number(r.week)),
  );
  const events = buildMatchupResultEvents(
    season,
    rows.filter((r) => finalWeeks.has(Number(r.week))),
  );

  const stored = new Map((recordedRows ?? []).map((r) => [r.dedupe_key, r.payload]));
  const fresh: PendingActivity[] = [];
  const changed: PendingActivity[] = [];
  for (const event of events) {
    const key = `${leagueRowId}:${event.dedupeKey}`;
    if (!stored.has(key)) fresh.push(event);
    else if (scoreLine(stored.get(key)) !== scoreLine(event.payload)) changed.push(event);
  }

  const [written, corrected] = await Promise.all([
    writeActivity(supabase, leagueRowId, fresh),
    correctResults(supabase, leagueRowId, changed),
  ]);
  return written + corrected;
}

/**
 * The recorded weeks where a game's stored final score no longer matches what
 * was recorded. A thin read of the season's scores, at most 18 weeks of one
 * league's rosters, well under the row cap. A failed read finds nothing.
 */
async function changedRecordedWeeks(
  supabase: ServiceClient,
  leagueRowId: string,
  season: number,
  recordedRows: Array<{ week: number | null; payload: unknown }>,
): Promise<number[]> {
  if (recordedRows.length === 0) return [];
  const { data, error } = await supabase
    .from("league_matchups")
    .select("week, sleeper_roster_id, points")
    .eq("league_id", leagueRowId)
    .eq("season", season)
    .eq("is_final", true);
  if (error) {
    console.warn(`[league-activity] score comparison read failed: ${error.message}`);
    return [];
  }

  const points = new Map(
    (data ?? []).map((r) => [`${r.week}:${r.sleeper_roster_id}`, round2(Number(r.points ?? 0))]),
  );
  const changed = new Set<number>();
  for (const recorded of recordedRows) {
    const sides = (recorded.payload as { sides?: unknown } | null)?.sides;
    if (!Array.isArray(sides)) continue;
    const differs = (sides as Array<{ rosterId?: unknown; points?: unknown }>).some((side) => {
      const now = points.get(`${recorded.week}:${side.rosterId}`);
      return now !== undefined && now !== side.points;
    });
    if (differs) changed.add(Number(recorded.week));
  }
  return [...changed];
}

/** The scores a stored or rebuilt result states, in a comparable form. */
function scoreLine(payload: unknown): string {
  const sides = (payload as { sides?: unknown } | null)?.sides;
  if (!Array.isArray(sides)) return "";
  return (sides as Array<{ rosterId?: unknown; points?: unknown; benchPoints?: unknown }>)
    .map((s) => `${s.rosterId}:${s.points}:${s.benchPoints}`)
    .sort()
    .join("|");
}

/**
 * Rewrite results already recorded with other scores. `writeActivity` ignores a
 * key it has seen, which is right for every other kind of event, so a changed
 * result has its own write path.
 */
async function correctResults(
  supabase: ServiceClient,
  leagueRowId: string,
  events: PendingActivity[],
): Promise<number> {
  let corrected = 0;
  for (const event of events) {
    const { error } = await supabase
      .from("league_activity")
      .update({
        payload: event.payload as unknown as JsonColumn,
        roster_ids: event.rosterIds,
      })
      .eq("league_id", leagueRowId)
      .eq("dedupe_key", `${leagueRowId}:${event.dedupeKey}`);
    if (error) {
      console.warn(`[league-activity] result correction failed: ${error.message}`);
    } else {
      corrected += 1;
    }
  }
  return corrected;
}

/** One row of `league_matchups` as the grouper needs it. */
export interface MatchupRow {
  week: number;
  matchup_id: number | null;
  sleeper_roster_id: number;
  points: number | null;
  starter_ids: Json;
  player_points: Json;
}

/**
 * Rows into games, and games into events. Pure, so the rules below are testable.
 *
 * ONE CARD PER MATCHUP, carrying both the win and the loss. The two rosters in a
 * game arrive as two rows, and emitting an event per row is exactly the double
 * post this feature must not do.
 *
 * The caller passes only settled weeks (see projectMatchupResults). Within one,
 * a game counts as played when SOMEBODY scored: a manager who starts nobody
 * scores 0.0, and that must not swallow their opponent's win.
 */
export function buildMatchupResultEvents(
  season: number,
  rows: MatchupRow[],
): PendingActivity[] {
  const games = new Map<string, MatchupRow[]>();
  for (const row of rows) {
    if (row.matchup_id == null) continue;
    const key = `${row.week}:${row.matchup_id}`;
    const bucket = games.get(key);
    if (bucket) bucket.push(row);
    else games.set(key, [row]);
  }

  const events: PendingActivity[] = [];
  for (const [, sidesRows] of games) {
    // A game with one row is a roster Sleeper left unpaired. There is no
    // opponent, so there is no result to report.
    if (sidesRows.length !== 2) continue;

    const week = Number(sidesRows[0].week);
    const sides = sidesRows
      .map((r) => ({
        rosterId: Number(r.sleeper_roster_id),
        points: round2(Number(r.points ?? 0)),
        benchPoints: benchPointsOf(r.starter_ids, r.player_points),
      }))
      .sort((a, b) => b.points - a.points || a.rosterId - b.rosterId);

    if (sides[0].points <= 0) continue;

    const margin = round2(sides[0].points - sides[1].points);

    events.push({
      kind: "matchup_result",
      // Keyed on the LOWEST roster id in the game, matching how the relay's
      // recap key is built, so the two features can never disagree about what
      // counts as one game.
      dedupeKey: `game:${season}:${week}:${Math.min(...sides.map((s) => s.rosterId))}`,
      occurredAt: nflWeekEndUtc(season, week),
      // Settled facts, unsettled clock. See the header.
      precision: "observed",
      observedFrom: null,
      season,
      week,
      rosterIds: sides.map((s) => s.rosterId),
      playerIds: [],
      payload: {
        matchupId: Number(sidesRows[0].matchup_id),
        sides,
        margin,
        tie: margin === 0,
      },
    });
  }

  return events;
}

/**
 * What the bench scored.
 *
 * The single most quoted number in fantasy football and the one Sleeper does
 * not publish: it is every player on the roster who was not in the lineup. A
 * null here is honest (Sleeper sent no per-player points for that week) and the
 * card omits the stat rather than printing a zero, which would read as "your
 * bench did nothing" when it means "we do not know".
 */
export function benchPointsOf(starterIds: Json, playerPoints: Json): number | null {
  if (!playerPoints || typeof playerPoints !== "object" || Array.isArray(playerPoints)) {
    return null;
  }
  const points = playerPoints as Record<string, unknown>;
  if (Object.keys(points).length === 0) return null;

  const starters = new Set(
    Array.isArray(starterIds)
      ? (starterIds as unknown[]).filter((v): v is string => typeof v === "string")
      : [],
  );

  let total = 0;
  for (const [pid, value] of Object.entries(points)) {
    if (starters.has(pid)) continue;
    const n = Number(value);
    if (Number.isFinite(n)) total += n;
  }
  return round2(total);
}

/**
 * When an NFL week ended, near enough to sort a feed by.
 *
 * The problem this solves is ORDERING, not display. A result has no timestamp
 * anywhere in our data, and using the row's `synced_at` would drop an entire
 * backfilled season onto one instant at the top of the feed, above transactions
 * that happened months earlier. So the week itself supplies the position.
 *
 * THE RULE: week 1 ends on the first Tuesday on or after September 9, and every
 * later week ends seven days after the one before it. That lands on the real
 * Tuesday after Monday Night Football for every season from 2020 through 2026,
 * because the NFL opens on the Thursday after Labor Day and Labor Day is the
 * first Monday of September. 09:00 UTC is 5am Eastern, comfortably after the
 * last snap of Monday night and before anybody's Tuesday waivers.
 *
 * The card never prints this as a clock time. It says "Week 6, final" and the
 * date, which is what we actually know.
 */
export function nflWeekEndUtc(season: number, week: number): string {
  const sept9 = new Date(Date.UTC(season, 8, 9, 9, 0, 0));
  // getUTCDay: 0 Sunday, 2 Tuesday. Walk forward to the first Tuesday.
  const daysToTuesday = (2 - sept9.getUTCDay() + 7) % 7;
  const anchor = sept9.getTime() + daysToTuesday * 86_400_000;
  const safeWeek = Number.isFinite(week) && week > 0 ? week : 1;
  return new Date(anchor + (safeWeek - 1) * 7 * 86_400_000).toISOString();
}

/* -------------------------------------------------------------------------- */
/* Readers                                                                    */
/* -------------------------------------------------------------------------- */

function asIdMap(value: Json): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, number> = {};
  for (const [pid, rid] of Object.entries(value as Record<string, unknown>)) {
    // "0" is Sleeper's empty-slot placeholder, never a player.
    if (!pid || pid === "0") continue;
    const n = Number(rid);
    if (Number.isFinite(n)) out[pid] = n;
  }
  return out;
}

function asNumberList(value: Json): number[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => Number(v)).filter((n) => Number.isFinite(n));
}

function asBudget(value: Json): Array<{ sender: number; receiver: number; amount: number }> {
  if (!Array.isArray(value)) return [];
  return value
    .map((raw) => {
      const r = (raw ?? {}) as Record<string, unknown>;
      return {
        sender: Number(r.sender),
        receiver: Number(r.receiver),
        amount: Number(r.amount),
      };
    })
    .filter((b) => Number.isFinite(b.sender) && Number.isFinite(b.receiver));
}

/**
 * The picks a transaction moved.
 *
 * Sleeper sends `draft_picks` as an array, an object, a JSON string, or null,
 * which is why `normalizeDraftPicks` exists and why it is used here rather than
 * a fresh `Array.isArray` check.
 */
function readPicks(value: Json): Array<ActivityPickRef & { ownerRosterId: number | null }> {
  return normalizeDraftPicks(value)
    .map((raw) => {
      const p = (raw ?? {}) as Record<string, unknown>;
      const season = Number(p.season);
      const round = Number(p.round);
      if (!Number.isFinite(season) || !Number.isFinite(round)) return null;
      const owner = Number(p.owner_id);
      // `roster_id` is the IMMUTABLE original owner, which is how a pick is
      // named ("Team 4's 2027 first"). `owner_id` is who holds it now.
      const original = Number(p.roster_id);
      return {
        season,
        round,
        originalRosterId: Number.isFinite(original) ? original : null,
        ownerRosterId: Number.isFinite(owner) ? owner : null,
      };
    })
    .filter((p): p is ActivityPickRef & { ownerRosterId: number | null } => p !== null);
}

/**
 * What a waiver claim cost.
 *
 * Sleeper puts the winning bid in `settings.waiver_bid` ON THE TRANSACTION, and
 * the query above projects exactly that field, so this receives the value
 * rather than the object.
 *
 * `waiver_budget` is a different thing entirely: FAAB moving between two
 * managers as part of a trade. Reading the second as the first would report
 * every claim as free, which is why it is nowhere near this function.
 *
 * `lib/league-relay/load.ts readFaabBid` makes the same distinction for
 * Discord. It is deliberately not imported: this runs inside the league sync,
 * and the sync must not take a dependency on a downstream feature to coerce one
 * number. If a third caller appears, promote it to a shared leaf the way
 * `normalizeDraftPicks` was promoted.
 */
function readWaiverBid(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const bid = Number(value);
  return Number.isFinite(bid) ? bid : null;
}

function round2(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}
