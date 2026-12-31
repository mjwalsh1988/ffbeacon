import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import { fetchAllRows, fetchAllRowsInChunks } from "@/lib/supabase/fetch-all";
import { readLastKickoffByWeek } from "@/lib/nfl-week";
import { pulseLeagueCore, pulseLeagueDerived } from "@/lib/league-pulse";
import { markPowerPulseOutdated } from "@/lib/league-power-pulse";
import { syncLeagueMatchups, resolveCurrentWeek } from "@/lib/league-matchups";
import { getNflState, type SleeperLeague } from "@/lib/sleeper";
import { loadScheduleBoard, loadMatchupDetail } from "@/lib/league-schedule/data";
import { analyzeLeagueTrades, type LeagueTradeInput } from "@/lib/league-signal-check";
import { SITE } from "@/lib/site";
import type { LeagueRelaySettings } from "./default-settings";
import { loadLeagueRelaySettings } from "./settings";
import {
  easternMoment,
  isPreviewWindow,
  isRecapWindow,
} from "./schedule";
import {
  loadFaabMedian,
  loadPulseRanks,
  loadRelayLeague,
  loadRelayTeams,
  loadWaiverPlayers,
  loadWireFitContext,
  readFaabBid,
  readFaabBudget,
  resolveRelayContext,
} from "./load";
import { fitForMove, type WireFitContext } from "./waiver-fit";
import {
  claimAndSend,
  claimHour,
  readRetryAllowed,
  releaseHour,
  releaseStaleClaims,
  SkipWriteup,
  type SendOutcome,
} from "./post";
import { buildTradeWriteup } from "./trade-writeup";
import { renderWriteup } from "./render";
import {
  buildWaiverDigest,
  buildWaiverWriteup,
  type WaiverDigestInput,
  type WaiverMove,
  type WaiverPlayer,
} from "./waiver-writeup";
import {
  groupIntoRuns,
  runDigestKey,
  runIsDigest,
  RUN_GAP_MS,
  type MoveRun,
  type RunnableMove,
} from "./waiver-run";
import { PROCESSED_ORDER, processedAt, processedAfter } from "./processed-time";
import { buildMatchupPreview, buildMatchupRecap } from "./matchup-writeup";
import { coveredByDigestNote } from "./delivery";
import { evaluateExecutedTrade } from "./trade-impact";
import { orderRecaps, pickMatchups, recapKeyPart } from "./select-matchup";
import type { BuildAsset } from "@/lib/trade-impact/types";
import type { RelayLeague, RelayTeam } from "./types";

type Admin = SupabaseClient<Database>;

/**
 * The relay: sync every community league, then say what changed.
 *
 * WHY THE SYNC IS NOT `pulseLeague(force: true)`. Forcing recomputes the power
 * rankings, Power Pulse and the Positional WAR curve on every call, and those
 * are the three expensive things in a league sync. On a fifteen-minute cadence
 * that is ninety-six full recomputes a day per league, for models whose INPUTS
 * (nightly player values, weekly projections) change at most once a day.
 *
 * So the two halves are called separately:
 *
 *   pulseLeagueCore(force: true)             refetch the league, rosters,
 *                                            members and drafts. Cheap, and the
 *                                            only part that has to be fresh.
 *   pulseLeagueDerived(resynced: true)       sync transactions, and let every
 *                                            derived model keep its OWN TTL
 *                                            gate (24h rankings, 12h Power
 *                                            Pulse or 1h during games, 12h
 *                                            Positional WAR).
 *
 * That is the same contract a page load has, which is exactly the point: a
 * community league is a league somebody is looking at every fifteen minutes
 * instead of once a day. It costs no more per view than a reader would.
 *
 * NOTHING BEFORE THE WATERMARK IS EVER POSTED. A league nominated in November
 * has a season of stored transactions and none of them are news.
 */

export interface RelayRunResult {
  ok: boolean;
  leaguesConsidered: number;
  leaguesSynced: number;
  posted: number;
  skipped: number;
  errors: number;
  /** One line per league, for the cron log and the admin panel. */
  notes: string[];
  /** What failed. The job recorder emails about a run that lists any. */
  failedSteps: string[];
}

/** Said when a run asked for one league found no active row for it. */
export const NOT_RUN_NOTE = "That league is paused or not nominated.";

/** Bounds one run's wall clock, well under the route's maxDuration. */
const RUN_BUDGET_MS = 240_000;

/** Ledger keys per request. Each holds two ids, so a long list is a long URL. */
const LEDGER_CHUNK = 100;

/** How long after a week's last kickoff it still counts as the week just played. */
const RECAP_MAX_AGE_MS = 6 * 24 * 3_600_000;

/** The gap between two cron ticks. */
const TICK_MS = 15 * 60_000;

/** How many weeks of projections a waiver writeup averages over. */
const WAIVER_PROJECTION_WEEKS = 3;

interface CommunityRow {
  id: string;
  league_id: string;
  sleeper_league_id: string;
  watermark_at: string;
}

/**
 * Run the relay.
 *
 * Never throws: a cron that dies on one bad league leaves every other league
 * unsynced until the next tick, which is the failure mode that turns a small
 * outage into a silent day.
 */
export async function runLeagueRelay(
  admin: Admin,
  opts: { now?: Date; leagueId?: string; dryRun?: boolean } = {},
): Promise<RelayRunResult> {
  const now = opts.now ?? new Date();
  const startedAt = Date.now();
  const result: RelayRunResult = {
    ok: true,
    leaguesConsidered: 0,
    leaguesSynced: 0,
    posted: 0,
    skipped: 0,
    errors: 0,
    notes: [],
    failedSteps: [],
  };

  const settings = await loadLeagueRelaySettings(admin);
  if (!settings.enabled) {
    result.notes.push("League Relay is switched off.");
    return result;
  }

  // Claims a dead run left behind, released before anything reads the ledger,
  // so this run's pre-filter sees a never-sent message as unhandled again.
  // Skipped on a dry run, which must not change the ledger.
  if (!opts.dryRun) {
    // The wall clock, not `now`: an admin run may pass a simulated `now`, and
    // a claim's age is a real-time fact.
    const sweep = await releaseStaleClaims(admin, new Date());
    if (sweep.released > 0 || sweep.closed > 0) {
      result.notes.push(
        `Stale claims: ${sweep.released} released for retry, ${sweep.closed} closed without a retry.`,
      );
    }
  }

  let query = admin
    .from("community_leagues")
    .select("id, league_id, sleeper_league_id, watermark_at")
    .eq("is_active", true)
    // Least recently synced first, so a capped run rotates through the list
    // rather than always taking the same head of it.
    .order("last_synced_at", { ascending: true, nullsFirst: true })
    .limit(settings.sync.max_leagues_per_run);
  if (opts.leagueId) query = query.eq("league_id", opts.leagueId);

  const { data: rows, error } = await query;
  if (error) {
    const reason = `Could not read community leagues: ${error.message}`;
    return { ...result, ok: false, notes: [reason], failedSteps: [reason] };
  }
  const leagues = (rows ?? []) as CommunityRow[];
  result.leaguesConsidered = leagues.length;
  if (opts.leagueId && leagues.length === 0) {
    result.notes.push(NOT_RUN_NOTE);
  }
  // Webhooks Discord has told this run to slow down on. Nothing more is sent to
  // one of them until the next run.
  const limited = new Set<string>();

  for (const row of leagues) {
    if (Date.now() - startedAt > RUN_BUDGET_MS) {
      result.notes.push("Ran out of time; the rest go on the next tick.");
      break;
    }
    try {
      const note = await relayOneLeague(
        admin,
        settings,
        row,
        now,
        opts.dryRun ?? false,
        result,
        limited,
      );
      result.notes.push(note);
    } catch (err) {
      result.errors += 1;
      result.ok = false;
      const reason = `${row.sleeper_league_id}: ${err instanceof Error ? err.message : "failed"}`;
      result.notes.push(reason);
      result.failedSteps.push(reason);
    }
  }

  return result;
}

/**
 * Everything about a league that every builder needs, read once.
 *
 * Shared by the live run and by the admin preview, on purpose: a preview that
 * gathered its facts differently would show an admin a message the channel is
 * not going to get, which is worse than having no preview at all.
 */
export interface LeagueFacts {
  league: RelayLeague;
  teams: Map<number, RelayTeam>;
  pulseRanks: Map<number, number>;
  context: Awaited<ReturnType<typeof resolveRelayContext>>;
  sleeperLeague: SleeperLeague;
  playoffWeekStart: number;
  currentWeek: number;
}

export async function gatherLeagueFacts(
  admin: Admin,
  leagueRowId: string,
  watermarkAt: string,
): Promise<LeagueFacts | null> {
  const league = await loadRelayLeague(admin, leagueRowId, watermarkAt);
  if (!league) return null;

  const [teams, pulseRanks, context] = await Promise.all([
    loadRelayTeams(admin, league.id),
    loadPulseRanks(admin, league.id, league.season),
    resolveRelayContext(admin, league),
  ]);

  // THE DENOMINATOR FOR EVERY PULSE RANK A WRITEUP PRINTS, and the only place
  // that has both halves in hand. A rank out of `total_rosters` is wrong the
  // moment Power Pulse skips a roster, and wrong quietly: it reads as a
  // standings position and the numbers are plausible. See RelayLeague.
  league.pulseRankedTeams = pulseRanks.size > 0 ? pulseRanks.size : null;

  const nflState = await getNflState();
  const sleeperLeague = (league.metadata ?? {}) as unknown as SleeperLeague;
  // Sleeper's own setting, defaulted to 15 only when the league object has not
  // been captured. Never guessed from the season length: a 14-week regular
  // season is common and would put two playoff weeks inside the preview run.
  const playoffWeekStart = Number(
    (sleeperLeague as { settings?: { playoff_week_start?: unknown } })?.settings
      ?.playoff_week_start ?? 15,
  );
  // Sleeper's week on purpose, not the calendar week the linked pages show
  // (lib/live-week.ts): the relay syncs matchups and must not settle a week early.
  const currentWeek = resolveCurrentWeek(nflState, league.season, playoffWeekStart);
  // Unknown week (Sleeper's NFL state did not answer): nothing is written
  // against a guess; the next run tries again (LPI-T02).
  if (currentWeek === null) return null;

  return { league, teams, pulseRanks, context, sleeperLeague, playoffWeekStart, currentWeek };
}

async function relayOneLeague(
  admin: Admin,
  settings: LeagueRelaySettings,
  row: CommunityRow,
  now: Date,
  dryRun: boolean,
  result: RelayRunResult,
  limited: Set<string>,
): Promise<string> {
  /* -------------------------------------------------------------- 1. sync */
  const core = await pulseLeagueCore(admin, row.sleeper_league_id, { force: true });
  if (!core.ok) {
    await admin
      .from("community_leagues")
      .update({
        last_synced_at: now.toISOString(),
        sync_status: "error",
        sync_detail: core.error.slice(0, 500),
        updated_at: now.toISOString(),
      })
      .eq("id", row.id);
    result.errors += 1;
    const reason = `${row.sleeper_league_id}: sync failed (${core.error})`;
    result.failedSteps.push(reason);
    return reason;
  }
  // Sleeper answered for the league but not for all of it, or a write failed.
  // The stored rows are old: record it and post nothing from them this run. The
  // next run tries again, and the watermark has not moved.
  if (core.syncFailed) {
    await admin
      .from("community_leagues")
      .update({
        last_synced_at: now.toISOString(),
        sync_status: "error",
        sync_detail: core.syncFailed.slice(0, 500),
        updated_at: now.toISOString(),
      })
      .eq("id", row.id);
    result.errors += 1;
    const reason = `${row.sleeper_league_id}: sync failed (${core.syncFailed})`;
    result.failedSteps.push(reason);
    return reason;
  }
  // Transactions get refreshed; every derived model keeps its own TTL gate.
  const derived = await pulseLeagueDerived(admin, core.leagueRowId, {
    force: false,
    resynced: true,
  });
  result.leaguesSynced += 1;

  // The capture inside that pass records which stages failed. Only the
  // transactions matter here: brackets and drafts post nothing.
  const { data: captured, error: capturedError } = await admin
    .from("leagues")
    .select("capture_error")
    .eq("id", core.leagueRowId)
    .maybeSingle();
  const problems = [
    capturedError
      ? "The league synced, but the relay could not check whether its transactions arrived."
      : /\btransactions\b/.test(captured?.capture_error ?? "")
        ? "The league synced, but its transactions could not be fetched."
        : null,
    derived.scoresFailed
      ? "The league synced, but Sleeper did not return all of its scores."
      : null,
  ].filter((s): s is string => s !== null);

  await admin
    .from("community_leagues")
    .update({
      last_synced_at: now.toISOString(),
      // What is stored is still relayed below; the next run fetches again.
      sync_status: problems.length > 0 ? "error" : "ok",
      sync_detail: problems.length > 0 ? problems.join(" ") : null,
      updated_at: now.toISOString(),
    })
    .eq("id", row.id);

  /* ------------------------------------------------------------- 2. facts */
  const facts = await gatherLeagueFacts(admin, core.leagueRowId, row.watermark_at);
  if (!facts) {
    result.errors += 1;
    const reason = `${row.sleeper_league_id}: the league row disappeared mid-run, or Sleeper did not say what week it is.`;
    result.failedSteps.push(reason);
    return reason;
  }
  const { league, teams, pulseRanks, context, sleeperLeague, playoffWeekStart, currentWeek } =
    facts;

  const url = settings.voice.link_back ? `${SITE.url}/leagues/${league.sleeperLeagueId}` : null;
  const outcomes: SendOutcome[] = [];
  const budget = settings.sync.max_messages_per_league_per_run;

  // A part that fails is reported and the rest still runs: a failed waiver read
  // must not cost the league its recap, and the reverse.
  const failed = (part: string, err: unknown): SendOutcome => ({
    status: "error",
    dedupeKey: `${part}:${league.id}`,
    reason: err instanceof Error ? err.message : String(err),
  });

  /* ------------------------------------------------- 3. transaction stream */
  if (outcomes.length < budget) {
    try {
      const txOutcomes = await relayTransactions(admin, {
        settings,
        league,
        teams,
        pulseRanks,
        context,
        currentWeek,
        playoffWeekStart,
        sleeperLeague,
        url,
        now,
        dryRun,
        budget: budget - outcomes.length,
        limited,
      });
      outcomes.push(...txOutcomes);
    } catch (err) {
      outcomes.push(failed("transactions", err));
    }
  }

  /* ------------------------------------------------------- 4. the matchups */
  const wantsPreview =
    settings.channels.matchup_preview.enabled &&
    isPreviewWindow(now, settings.matchups);
  const wantsRecap =
    settings.channels.matchup_recap.enabled && isRecapWindow(now, settings.matchups);

  if (wantsPreview || wantsRecap) {
    try {
      // The schedule has to be current before either can be written. The
      // derived pass now syncs matchups on every tick that pulls, so this second
      // call is the check: it stops a post from being built on a failed sync. It
      // stays behind the two windows because the other ticks post nothing that
      // needs it.
      const synced = await syncLeagueMatchups(
        admin,
        league.id,
        league.sleeperLeagueId,
        league.season,
        currentWeek,
      );
      if (synced.finalWeeksChanged?.length) await markPowerPulseOutdated(admin, league.id);
      // A schedule that did not sync would preview last week's slate or miss a
      // final, so both wait for a later run.
      if (!synced.ok) {
        throw new Error(`matchup sync failed (${synced.error ?? "Sleeper did not answer"})`);
      }

      const board = await loadScheduleBoard(admin, {
        leagueRowId: league.id,
        season: league.season,
        playoffWeekStart,
        currentWeek,
      });
      const matchup: MatchupParams = {
        settings,
        league,
        teams,
        board,
        currentWeek,
        playoffWeekStart,
        url,
        now,
        dryRun,
        limited,
      };

      if (wantsPreview) outcomes.push(...(await relayPreviews(admin, matchup)));
      if (wantsRecap) outcomes.push(...(await relayRecaps(admin, matchup)));
    } catch (err) {
      outcomes.push(failed("matchups", err));
    }
  }

  for (const o of outcomes) {
    if (o.status === "posted") result.posted += 1;
    else if (o.status === "skipped") result.skipped += 1;
    else if (o.status === "error") {
      result.errors += 1;
      result.failedSteps.push(`${row.sleeper_league_id}: ${o.dedupeKey}: ${o.reason}`);
    }
  }

  const posted = outcomes.filter((o) => o.status === "posted").length;
  const retrying = outcomes.filter((o) => o.status === "retry").length;
  const retryNote = retrying > 0 ? ` ${retrying} to try again on a later run.` : "";
  // Run now reads this note out, so what did not arrive is said here too.
  const problemNote = problems.map((p) => ` ${p}`).join("");
  return `${league.name}: synced, ${posted} posted, ${outcomes.length - posted} not.${retryNote}${problemNote}`;
}

/* -------------------------------------------------------------------------- */
/* Transactions                                                               */
/* -------------------------------------------------------------------------- */

export interface TxParams {
  settings: LeagueRelaySettings;
  league: RelayLeague;
  teams: Map<number, RelayTeam>;
  pulseRanks: Map<number, number>;
  context: Awaited<ReturnType<typeof resolveRelayContext>>;
  currentWeek: number;
  /** The first playoff week, so the waiver roster comparison stops at the regular season. */
  playoffWeekStart: number;
  sleeperLeague: SleeperLeague;
  url: string | null;
  now: Date;
  dryRun: boolean;
  budget: number;
  /** Webhooks told to slow down in this run. */
  limited?: Set<string>;
}

/** Note a webhook that answered 429, so this run sends it nothing more. */
function noteRateLimit(
  limited: Set<string> | undefined,
  channel: { webhook_id: string | null },
  outcome: SendOutcome,
): void {
  if ("rateLimited" in outcome && outcome.rateLimited) limited?.add(channel.webhook_id ?? "");
}

function isLimited(
  limited: Set<string> | undefined,
  channel: { webhook_id: string | null },
): boolean {
  return limited?.has(channel.webhook_id ?? "") ?? false;
}

/**
 * Every transaction since the watermark that has not already been written up.
 *
 * THE AGE CAP IS NOT THE WATERMARK. The watermark stops a newly nominated
 * league replaying its season. This stops an OUTAGE doing the same thing: four
 * hours of failed crons should post the four hours of moves that happened, not
 * forty. Anything older is passed over silently.
 */
async function relayTransactions(admin: Admin, p: TxParams): Promise<SendOutcome[]> {
  const wantTrade = p.settings.channels.trade.enabled;
  const wantWaiver = p.settings.channels.waiver.enabled;
  if (!wantTrade && !wantWaiver) return [];

  const types = [wantTrade ? "trade" : null, ...(wantWaiver ? ["waiver", "free_agent"] : [])].filter(
    (t): t is string => t !== null,
  );

  const ageFloor = new Date(
    p.now.getTime() - p.settings.sync.max_transaction_age_hours * 3_600_000,
  ).toISOString();
  const floor = ageFloor > p.league.watermarkAt ? ageFloor : p.league.watermarkAt;

  // THE WHOLE WINDOW, IN PAGES. A limit taken here, before the handled moves are
  // removed, hides every newer move once enough handled ones are in the window.
  // What goes out in one run is bounded by the message budget instead.
  const pending = await fetchAllRows("relay transactions", (from, to) =>
    admin
      .from("league_transactions")
      .select(
        "id, sleeper_transaction_id, type, status, week, season, adds, drops, draft_picks, waiver_budget, roster_ids, metadata, created_at_sleeper",
      )
      .eq("league_id", p.league.id)
      .eq("season", p.league.season)
      .in("type", types)
      .eq("status", "complete")
      // By when the move went through, not when it was placed or offered.
      .or(processedAfter(floor))
      // Oldest first, so a burst of eleven claims is written up in the order it
      // happened across however many ticks it takes. id last, so two pages
      // never skip or repeat a move.
      .order(PROCESSED_ORDER, { ascending: true })
      .order("created_at_sleeper", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (pending.length === 0) return [];

  // Which of these have already been handled. Read for the batch: asking per
  // transaction would be one round trip per move to learn there is nothing to
  // do, which is the common case on every tick.
  const keys = pending.map((t) => dedupeKeyFor(t.type, p.league.id, t.sleeper_transaction_id));
  const existing = await fetchAllRowsInChunks(
    "relay ledger",
    keys,
    (chunk, from, to) =>
      admin
        .from("league_relay_posts")
        .select("dedupe_key")
        .in("dedupe_key", chunk)
        .order("id", { ascending: true })
        .range(from, to),
    LEDGER_CHUNK,
  );
  const handled = new Set(existing.map((e) => e.dedupe_key));

  const fresh = pending.filter(
    (t) => !handled.has(dedupeKeyFor(t.type, p.league.id, t.sleeper_transaction_id)),
  );
  if (fresh.length === 0) return [];

  const outcomes: SendOutcome[] = [];
  const trades = fresh.filter((t) => t.type === "trade") as unknown as TxRow[];
  const wireMoves = fresh.filter((t) => t.type !== "trade") as unknown as TxRow[];
  let budget = p.budget;

  /* ------------------------------------------------------------- the wire */
  // Caught on its own, so a failed read for a waiver does not hold up a trade.
  try {
    const windowMoves = pending.filter((t) => t.type !== "trade") as unknown as TxRow[];
    budget = await relayWire(admin, p, { fresh: wireMoves, all: windowMoves, floor }, outcomes);
  } catch (err) {
    budget -= outcomes.length;
    outcomes.push({
      status: "error",
      dedupeKey: `waiver:${p.league.id}`,
      reason: err instanceof Error ? err.message : String(err),
    });
  }

  /* ----------------------------------------------------------- the trades */
  // Trades come last only because the wire has already been grouped; they are
  // one message each either way, and a trade is never folded into a digest.
  for (const tx of trades) {
    if (budget <= 0 || isLimited(p.limited, p.settings.channels.trade)) break;
    const dedupeKey = dedupeKeyFor("trade", p.league.id, tx.sleeper_transaction_id);
    if (p.dryRun) {
      outcomes.push({ status: "skipped", dedupeKey, reason: "dry run" });
      continue;
    }
    const outcome = await claimAndSend(admin, {
      leagueId: p.league.id,
      messageType: "trade",
      dedupeKey,
      season: tx.season,
      week: tx.week,
      channel: p.settings.channels.trade,
      build: () => buildTradeFor(admin, p, tx, dedupeKey),
      retryReadFailure: readRetryAllowed(
        processedAt(tx),
        p.settings.sync.max_transaction_age_hours,
        p.now,
      ),
    });
    outcomes.push(outcome);
    noteRateLimit(p.limited, p.settings.channels.trade, outcome);
    budget -= 1;
  }

  return outcomes;
}

/**
 * The waiver and free agent half of the transaction stream. Pushes what it sends
 * onto `outcomes`, and returns the budget left for trades.
 */
async function relayWire(
  admin: Admin,
  p: TxParams,
  moves: {
    /** The moves with no ledger row of their own. */
    fresh: TxRow[];
    /** Every wire move in the window, handled ones included. */
    all: TxRow[];
    floor: string;
  },
  outcomes: SendOutcome[],
): Promise<number> {
  let budget = p.budget;
  if (moves.fresh.length === 0) return budget;
  const runType = (t: TxRow) =>
    t.type === "waiver" ? ("waiver" as const) : ("free_agent" as const);

  // THE DIGESTS ON FILE FIRST. A row lists its moves, so what it covers is
  // known however the run has changed since. A finished row's moves are marked
  // covered. A 'claimed' row's moves may yet be sent, or released and tried
  // again, so they are left out of this run and not marked.
  const filed = await fetchAllRows("relay digest ledger", (from, to) =>
    admin
      .from("league_relay_posts")
      .select("dedupe_key, status, payload")
      .eq("league_id", p.league.id)
      .like("dedupe_key", "%-digest:%")
      .gte("created_at", moves.floor)
      .order("id", { ascending: true })
      .range(from, to),
  );
  // Rows with no list are found by their first move instead.
  const onFile = new Map<string, DigestRow>();
  const listed = new Set<unknown>();
  let wireMoves = moves.fresh;
  for (const row of filed) {
    const list = (row.payload as { moves?: unknown } | null)?.moves;
    if (!Array.isArray(list)) {
      onFile.set(row.dedupe_key, row);
      continue;
    }
    const ids = new Set<unknown>(list);
    ids.forEach((id) => listed.add(id));
    const covered = wireMoves.filter((t) => ids.has(t.sleeper_transaction_id));
    if (row.status !== "claimed" && !p.dryRun) {
      await markCoveredByDigest(admin, p.league.id, covered, row.dedupe_key);
    }
    wireMoves = wireMoves.filter((t) => !ids.has(t.sleeper_transaction_id));
  }
  if (wireMoves.length === 0) return budget;

  // When a digest already listed moves, so what is left of its run is not
  // announced as the whole of it.
  const listedTimes = moves.all
    .filter((t) => listed.has(t.sleeper_transaction_id))
    .map((t) => ({ type: runType(t), at: Date.parse(processedAt(t) ?? "") }));

  // Grouped BEFORE anything is loaded or built, because the grouping decides
  // how many messages there are and therefore how much of the budget the wire
  // needs. A run of eleven claims is one message, not eleven.
  const runs = groupIntoRuns(
    wireMoves.map((t) => ({
      sleeperTransactionId: t.sleeper_transaction_id,
      type: runType(t),
      processedAt: processedAt(t),
      week: t.week,
      row: t,
    })),
  );
  const byId = new Map(wireMoves.map((t) => [t.sleeper_transaction_id, t]));

  // Player and roster facts for every wire move in the tick, read ONCE.
  const facts = await loadWireFacts(admin, p, wireMoves);
  const { players, faabMedian, faabBudget, fitContext } = facts;
  const channel = p.settings.channels.waiver;
  const retryAllowed = (tx: TxRow) =>
    readRetryAllowed(processedAt(tx), p.settings.sync.max_transaction_age_hours, p.now);

  for (const run of runs) {
    if (budget <= 0 || isLimited(p.limited, channel)) break;
    let rows = run.moves
      .map((m) => byId.get(m.sleeperTransactionId))
      .filter((r): r is TxRow => Boolean(r));
    const isDigest = runIsDigest(run, p.settings.waivers.digest_threshold);

    const leftover = run.moves.some((m) => {
      const at = Date.parse(m.processedAt ?? "");
      return listedTimes.some((t) => t.type === run.type && Math.abs(t.at - at) <= RUN_GAP_MS);
    });

    // A row with no list: one written before digests had parts, or one where
    // nothing was built.
    let onRecord = onFile.get(runDigestKey(p.league.id, run));
    while (onRecord && onRecord.status !== "claimed") {
      const covered = coveredBy(onRecord, rows, () =>
        digestParts(p, run, rows, facts)[0].rows,
      );
      if (covered.length === 0) break;
      if (!p.dryRun) {
        await markCoveredByDigest(admin, p.league.id, covered, onRecord.dedupe_key);
      }
      rows = rows.filter((r) => !covered.includes(r));
      if (rows.length === 0) break;
      onRecord = onFile.get(
        runDigestKey(p.league.id, { ...run, anchorId: rows[0].sleeper_transaction_id }),
      );
    }
    if (onRecord?.status === "claimed" || rows.length === 0) continue;

    if (!isDigest) {
      // A quiet run: every claim gets its own review.
      for (const tx of rows) {
        if (budget <= 0 || isLimited(p.limited, channel)) break;
        const dedupeKey = dedupeKeyFor(tx.type, p.league.id, tx.sleeper_transaction_id);
        if (p.dryRun) {
          outcomes.push({ status: "skipped", dedupeKey, reason: "dry run" });
          continue;
        }
        const outcome = await claimAndSend(admin, {
          leagueId: p.league.id,
          messageType: "waiver",
          dedupeKey,
          season: tx.season,
          week: tx.week,
          channel,
          build: async () => {
            if (unknownPlayers(tx, players) > 0) {
              throw new SkipWriteup(
                "A player in this move is not on file, so no review was written.",
              );
            }
            return buildWaiverFor(p, tx, players, faabBudget, faabMedian, dedupeKey, fitContext);
          },
          retryReadFailure: retryAllowed(tx),
        });
        outcomes.push(outcome);
        noteRateLimit(p.limited, channel, outcome);
        budget -= 1;
      }
      continue;
    }

    // A busy run: one message for the lot, or numbered parts when the list is
    // too long for one. Parts started together all go in this tick, so their
    // numbering holds.
    for (const part of digestParts(p, run, rows, facts, leftover)) {
      if (p.dryRun) {
        outcomes.push({ status: "skipped", dedupeKey: part.key, reason: "dry run" });
        continue;
      }
      const outcome = await claimAndSend(admin, {
        leagueId: p.league.id,
        messageType: "waiver",
        dedupeKey: part.key,
        season: p.league.season,
        week: run.week,
        channel,
        build: async () => part.build(),
        retryReadFailure: retryAllowed(part.rows[0]),
        record: { moves: part.rows.map((r) => r.sleeper_transaction_id) },
      });
      outcomes.push(outcome);
      noteRateLimit(p.limited, channel, outcome);
      budget -= 1;

      // MARKED ONLY WHEN THE LEDGER SHOWS A FINISHED ROW. A claim that failed,
      // a lost send lease or a released claim sent nothing, and marking its
      // moves would lose them. Later parts wait, so the order holds.
      const sent = await readDigest(admin, part.key);
      if (!sent || sent.status === "claimed") break;
      // Only what the row lists: another run may have sent it from a shorter
      // list, and the rest then wait for the next run.
      const covered = coveredBy(sent, part.rows, () => part.rows);
      await markCoveredByDigest(admin, p.league.id, covered, part.key);
      if (covered.length < part.rows.length || isLimited(p.limited, channel)) break;
    }
  }

  return budget;
}

/** A digest's ledger row, as far as covering its moves goes. */
interface DigestRow {
  dedupe_key: string;
  status: string;
  payload: Json | null;
}

async function readDigest(admin: Admin, dedupeKey: string): Promise<DigestRow | undefined> {
  const { data, error } = await admin
    .from("league_relay_posts")
    .select("dedupe_key, status, payload")
    .eq("dedupe_key", dedupeKey)
    .maybeSingle();
  if (error) throw new Error(`relay ledger read: ${error.message}`);
  return data ?? undefined;
}

/**
 * Which of these moves a finished digest row accounts for.
 *
 * The row lists them. A payload with no list was written before digests had
 * parts, when one row stood for the whole run. No payload at all means nothing
 * was built (a webhook off, nothing to say), which is final for one part.
 */
function coveredBy(row: DigestRow, rows: TxRow[], firstPart: () => TxRow[]): TxRow[] {
  const payload = row.payload as { moves?: unknown } | null;
  if (!payload) return firstPart();
  if (!Array.isArray(payload.moves)) return rows;
  const listed = new Set(payload.moves);
  return rows.filter((r) => listed.has(r.sleeper_transaction_id));
}

export interface DigestPart {
  key: string;
  rows: TxRow[];
  build: () => ReturnType<typeof buildWaiverDigest>;
}

/**
 * A busy run as the messages it goes out as. One, unless the list is longer than
 * Discord takes, and then as many as it needs with every move in exactly one.
 *
 * Each part is keyed by its first move. The first part's key is therefore the
 * run's own, and once it is marked covered the moves left over start at the
 * second part's key, so a part is found again on any later tick.
 */
export function digestParts(
  p: TxParams,
  run: MoveRun<RunnableMove>,
  rows: TxRow[],
  facts: Awaited<ReturnType<typeof loadWireFacts>>,
  /** True when an earlier digest already listed other moves of this run. */
  leftover = false,
): DigestPart[] {
  const moveOf = new Map(
    rows.map((tx) => [tx, toWaiverMove(p, tx, facts.players, facts.fitContext)]),
  );
  const movesIn = (list: TxRow[]) =>
    list.map((tx) => moveOf.get(tx)).filter((m): m is WaiverMove => Boolean(m));
  const all = movesIn(rows);
  const keyOf = (list: TxRow[]) =>
    runDigestKey(p.league.id, { ...run, anchorId: list[0].sleeper_transaction_id });
  const input = (list: TxRow[], part?: WaiverDigestInput["part"]): WaiverDigestInput => ({
    league: p.league,
    moves: all,
    kind: run.type,
    week: run.week,
    faabBudget: facts.faabBudget,
    faabMedian: facts.faabMedian,
    snark: p.settings.voice.snark,
    showNumbers: p.settings.voice.show_numbers,
    url: p.url,
    seedKey: keyOf(list),
    part,
    leftover,
  });
  const fits = (list: TxRow[], part?: WaiverDigestInput["part"]) => {
    const writeup = buildWaiverDigest(input(list, part));
    return !writeup || renderWriteup(writeup, { mentionRoleIds: [], pollHours: null }) !== null;
  };

  const chunks: TxRow[][] = [];
  if (fits(rows)) {
    chunks.push(rows);
  } else {
    let current: TxRow[] = [];
    for (const tx of rows) {
      const next = [...current, tx];
      // 99 parts is the longest wording a part number can take.
      const trial = { number: chunks.length + 1, total: 99, moves: movesIn(next) };
      if (current.length > 0 && !fits(next, trial)) {
        chunks.push(current);
        current = [tx];
      } else {
        current = next;
      }
    }
    chunks.push(current);
  }

  return chunks.map((list, i) => ({
    key: keyOf(list),
    rows: list,
    build: () =>
      buildWaiverDigest(
        input(
          list,
          chunks.length > 1
            ? { number: i + 1, total: chunks.length, moves: movesIn(list) }
            : undefined,
        ),
      ),
  }));
}

/**
 * File every move in a digested run as covered, so nothing is posted twice.
 *
 * Written as 'skipped' with the digest named in `error`, which is the honest
 * description: no message went out for this transaction on its own, and the
 * reason is not a failure. The admin panel shows the sentence rather than an
 * empty row.
 *
 * `upsert` with `ignoreDuplicates`, because a row may already exist (this tick
 * may have raced another, or an earlier tick may have reviewed the move before
 * the run grew past the threshold). An existing row is already the record we
 * want and must not be overwritten: it may say 'posted'.
 */
async function markCoveredByDigest(
  admin: Admin,
  leagueId: string,
  rows: TxRow[],
  digestKey: string,
): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await admin.from("league_relay_posts").upsert(
    rows.map((tx) => ({
      league_id: leagueId,
      message_type: "waiver",
      dedupe_key: dedupeKeyFor(tx.type, leagueId, tx.sleeper_transaction_id),
      season: tx.season,
      week: tx.week,
      status: "skipped",
      error: coveredByDigestNote(digestKey),
    })),
    { onConflict: "dedupe_key", ignoreDuplicates: true },
  );
  if (error) throw new Error(`relay ledger write: ${error.message}`);
}

export function dedupeKeyFor(type: string, leagueId: string, sleeperTransactionId: string): string {
  const prefix = type === "trade" ? "trade" : "waiver";
  return `${prefix}:${leagueId}:${sleeperTransactionId}`;
}

export type TxRow = {
  id: string;
  sleeper_transaction_id: string;
  created_at_sleeper: string | null;
  type: string;
  week: number | null;
  season: number | null;
  adds: unknown;
  drops: unknown;
  draft_picks: unknown;
  waiver_budget: unknown;
  metadata: unknown;
};

/** The two rosters in a trade, lowest Sleeper roster id first. */
function tradeRosterPair(adds: unknown, picks: unknown[]): [number, number] | null {
  const set = new Set<number>();
  for (const rid of Object.values((adds ?? {}) as Record<string, unknown>)) {
    const n = Number(rid);
    if (Number.isFinite(n)) set.add(n);
  }
  for (const pick of picks) {
    const owner = Number((pick as { owner_id?: unknown })?.owner_id);
    if (Number.isFinite(owner)) set.add(owner);
  }
  const ids = Array.from(set).sort((x, y) => x - y);
  return ids.length === 2 ? [ids[0], ids[1]] : null;
}

export async function buildTradeFor(admin: Admin, p: TxParams, tx: TxRow, seedKey: string) {
  const picks = Array.isArray(tx.draft_picks) ? (tx.draft_picks as unknown[]) : [];
  const pair = tradeRosterPair(tx.adds, picks);
  // Three-team trades and one-sided salary dumps are not written up. Signal
  // Check orders exactly two sides, and a writeup that names two of three
  // participants describes a trade nobody made.
  if (!pair) return null;

  const [rosterA, rosterB] = pair;
  const teamA = p.teams.get(rosterA);
  const teamB = p.teams.get(rosterB);
  if (!teamA || !teamB) return null;

  const tradeInput: LeagueTradeInput = {
    sleeperTransactionId: tx.sleeper_transaction_id,
    adds: (tx.adds ?? {}) as Record<string, number>,
    draftPicks: picks,
    createdAtSleeper: tx.created_at_sleeper,
  };

  const analysis = await analyzeLeagueTrades(admin, {
    sleeperLeague: p.sleeperLeague,
    trades: [tradeInput],
    rosterLabels: { [rosterA]: teamA.name, [rosterB]: teamB.name },
    leagueRowId: p.league.id,
    // A posted verdict stays posted, so a failed read throws and is retried.
    throwOnReadError: true,
  });
  const graded = analysis.results.get(tx.sleeper_transaction_id);
  // A trade Signal Check cannot grade has no verdict, and a trade writeup with
  // no verdict is a list of names. Left unposted rather than half-written.
  if (!graded) return null;

  // The season impact, from the same model the Trade Ideas builder uses. Null
  // when an asset has already moved on; the writeup then runs on values alone
  // and says so.
  const impact = await evaluateExecutedTrade(admin, {
    sleeperLeagueId: p.league.sleeperLeagueId,
    sourceSlug: p.context.sourceSlug,
    rosterA,
    rosterB,
    aReceived: buildAssetsFor(graded.assetMeta.a),
    bReceived: buildAssetsFor(graded.assetMeta.b),
  });

  return buildTradeWriteup({
    league: p.league,
    teamA,
    teamB,
    view: graded.view,
    assetMeta: graded.assetMeta,
    impact: impact.ok ? impact.impact : null,
    week: tx.week,
    snark: p.settings.voice.snark,
    showNumbers: p.settings.voice.show_numbers,
    url: p.url,
    seedKey,
  });
}

/**
 * Signal Check's asset metadata, turned into the impact model's input.
 *
 * The mapping already exists: `analyzeLeagueTrades` resolved every Sleeper id
 * to an FF Beacon player id and every pick to its season, round and slot, so
 * doing it again here would be a second, divergent resolution of the same
 * trade. An asset it could not resolve is dropped, which is safe because the
 * impact model re-derives ownership anyway and would reject a bad one.
 */
function buildAssetsFor(meta: Array<{ kind: string; playerId?: string | null; season?: number | null; round?: number | null; pickPosition?: string | null }>): BuildAsset[] {
  const out: BuildAsset[] = [];
  for (const m of meta) {
    if (m.kind === "player" && m.playerId) {
      out.push({ kind: "player", playerId: m.playerId });
    } else if (m.kind === "pick" && m.season && m.round) {
      const slot = m.pickPosition;
      out.push({
        kind: "pick",
        season: m.season,
        round: m.round,
        pickPosition:
          slot === "early" || slot === "mid" || slot === "late" ? slot : "unknown",
      });
    }
  }
  return out;
}

/**
 * One stored transaction, resolved into the shape both wire writeups read.
 *
 * Shared by the single review and by the digest, so the two can never disagree
 * about who moved what. Null when the row is not a wire move this feature knows
 * how to describe.
 */
/**
 * Every fact the wire writeups need for a batch of moves, read once.
 *
 * Shared by the live tick and the admin preview so the two build the same
 * message from the same reads. The roster comparison (./waiver-fit.ts) covers
 * the regular season only: after it there is no lineup to improve, and the
 * review falls back to judging the player alone.
 */
export async function loadWireFacts(
  admin: Admin,
  p: TxParams,
  wireMoves: TxRow[],
): Promise<{
  players: Map<string, WaiverPlayer>;
  faabMedian: number | null;
  faabBudget: number | null;
  fitContext: WireFitContext | null;
}> {
  const playerIds = new Set<string>();
  const rosterIds = new Set<number>();
  for (const t of wireMoves) {
    const adds = (t.adds ?? {}) as Record<string, unknown>;
    const drops = (t.drops ?? {}) as Record<string, unknown>;
    for (const id of Object.keys(adds)) playerIds.add(id);
    for (const id of Object.keys(drops)) playerIds.add(id);
    for (const rid of [...Object.values(adds), ...Object.values(drops)]) {
      const n = Number(rid);
      if (Number.isFinite(n)) rosterIds.add(n);
    }
  }
  const weeks = Array.from({ length: WAIVER_PROJECTION_WEEKS }, (_, i) => p.currentWeek + i).filter(
    (w) => w >= 1 && w <= 18,
  );
  // The roster comparison only runs inside the regular season. A playoff week
  // is a lineup for the teams still playing, and a claim by an eliminated team
  // would be graded against games it is not in.
  const fitWeeks = weeks.filter((w) => w < p.playoffWeekStart);
  const scoring =
    (p.sleeperLeague as { scoring_settings?: Record<string, number> })?.scoring_settings ?? null;

  const [players, faabMedian, fitContext] = await Promise.all([
    playerIds.size > 0
      ? loadWaiverPlayers(admin, {
          sleeperPlayerIds: Array.from(playerIds),
          season: p.league.season,
          weeks,
          scoring,
          formatConfigId: p.context.formatConfigId,
          sourceSlug: p.context.sourceSlug,
        })
      : Promise.resolve(new Map<string, WaiverPlayer>()),
    wireMoves.length > 0
      ? loadFaabMedian(admin, p.league.id, p.league.season)
      : Promise.resolve(null),
    // Never fatal. A post without roster context is still a post; one that
    // failed because a projection read did is not.
    loadWireFitContext(admin, {
      leagueRowId: p.league.id,
      season: p.league.season,
      rosterPositions: p.league.rosterPositions,
      scoring,
      weeks: fitWeeks,
      rosterIds: Array.from(rosterIds),
      extraSleeperIds: Array.from(playerIds),
    }).catch((err) => {
      console.warn(
        `[league-relay] roster context unavailable for ${p.league.id}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return null;
    }),
  ]);
  return { players, faabMedian, faabBudget: readFaabBudget(p.sleeperLeague), fitContext };
}

/** The player ids on one side of a move. "0" is Sleeper's empty slot. */
function idsOf(side: unknown): string[] {
  return Object.keys((side ?? {}) as Record<string, unknown>).filter((id) => id !== "0");
}

/** How many players in a move have no row on the site. */
function unknownPlayers(tx: TxRow, players: Map<string, WaiverPlayer>): number {
  return [...idsOf(tx.adds), ...idsOf(tx.drops)].filter((id) => !players.has(id)).length;
}

export function toWaiverMove(
  p: TxParams,
  tx: TxRow,
  players: Map<string, WaiverPlayer>,
  fitContext: WireFitContext | null = null,
): WaiverMove | null {
  const adds = (tx.adds ?? {}) as Record<string, number>;
  const drops = (tx.drops ?? {}) as Record<string, number>;

  // A wire move belongs to ONE roster. Sleeper occasionally writes a
  // multi-roster row (a commissioner action, say); those are not waiver claims
  // and are left alone rather than attributed to whoever appears first.
  const rosterIds = new Set<number>([
    ...Object.values(adds).map(Number),
    ...Object.values(drops).map(Number),
  ]);
  if (rosterIds.size !== 1) return null;
  const rosterId = Array.from(rosterIds)[0];
  const team = p.teams.get(rosterId);
  if (!team) return null;

  const added = Object.keys(adds)
    .map((id) => players.get(id))
    .filter((x): x is WaiverPlayer => Boolean(x));
  const dropped = Object.keys(drops)
    .map((id) => players.get(id))
    .filter((x): x is WaiverPlayer => Boolean(x));

  const unknownAdded = idsOf(adds).filter((id) => !players.has(id)).length;
  const unknownDropped = idsOf(drops).filter((id) => !players.has(id)).length;
  // No verdict on the lineup when part of the move is unknown.
  const { fit, parked } =
    unknownAdded + unknownDropped > 0
      ? { fit: null, parked: [] }
      : fitForMove(fitContext, rosterId, Object.keys(adds), Object.keys(drops));

  return {
    team,
    pulseRank: p.pulseRanks.get(rosterId) ?? null,
    kind: tx.type === "waiver" ? "waiver" : "free_agent",
    added,
    dropped,
    unknownAdded,
    unknownDropped,
    faabSpent: readFaabBid(tx.metadata as never, tx.waiver_budget as never),
    week: tx.week,
    seedKey: dedupeKeyFor(tx.type, p.league.id, tx.sleeper_transaction_id),
    fit,
    parked,
  };
}

export function buildWaiverFor(
  p: TxParams,
  tx: TxRow,
  players: Map<string, WaiverPlayer>,
  faabBudget: number | null,
  faabMedian: number | null,
  seedKey: string,
  fitContext: WireFitContext | null = null,
) {
  // A review that leaves a player out says something untrue about the move.
  if (unknownPlayers(tx, players) > 0) return null;
  const move = toWaiverMove(p, tx, players, fitContext);
  if (!move) return null;

  // A move that drops somebody and adds nobody. Settings decide whether that is
  // news; it is by default, now that a busy run is digested rather than posted
  // one message at a time.
  if (move.added.length === 0 && !p.settings.waivers.include_bare_drops) return null;

  return buildWaiverWriteup({
    ...move,
    league: p.league,
    faabBudget,
    faabMedian,
    isDynasty: p.context.isDynasty,
    // Not measured here. The roster comparison in `move.fit` says whether the
    // claim actually changes the lineup, which is the question this field was
    // standing in for; naming a weakest position we have not measured would be
    // an invented fact.
    weakestPosition: null,
    snark: p.settings.voice.snark,
    showNumbers: p.settings.voice.show_numbers,
    url: p.url,
    seedKey,
  });
}

/* -------------------------------------------------------------------------- */
/* Matchups                                                                   */
/* -------------------------------------------------------------------------- */

interface MatchupParams {
  settings: LeagueRelaySettings;
  league: RelayLeague;
  /** Every roster, for the table position each writeup prints beside a record. */
  teams: Map<number, RelayTeam>;
  board: Awaited<ReturnType<typeof loadScheduleBoard>>;
  currentWeek: number;
  playoffWeekStart: number;
  url: string | null;
  now: Date;
  dryRun: boolean;
  limited: Set<string>;
}

/**
 * The Wednesday previews.
 *
 * REGULAR SEASON ONLY, and that gate is the whole reason the week is checked
 * rather than simply taken. A preview posted in July describes a slate nobody
 * has set a lineup for, and a preview posted in the playoffs describes a game
 * half the league is not in.
 */
async function relayPreviews(admin: Admin, p: MatchupParams): Promise<SendOutcome[]> {
  if (p.currentWeek < 1 || p.currentWeek >= p.playoffWeekStart) return [];
  if (p.board.noScheduleYet) return [];

  const week = p.board.weeks.find((w) => w.week === p.currentWeek);
  if (!week || week.isPlayoffWeek) return [];

  const picks = pickMatchups(week, p.league.totalRosters, {
    headline: p.settings.matchups.preview_headline,
    undercard: p.settings.matchups.preview_undercard,
  });

  // A claim given back with no later tick in the hour would leave no record.
  const retryAllowed = isPreviewWindow(
    new Date(p.now.getTime() + TICK_MS),
    p.settings.matchups,
  );

  const outcomes: SendOutcome[] = [];
  for (const pick of picks) {
    if (isLimited(p.limited, p.settings.channels.matchup_preview)) break;
    const dedupeKey = `preview:${p.league.id}:${p.league.season}:${week.week}:${pick.slot}`;
    if (p.dryRun) {
      outcomes.push({ status: "skipped", dedupeKey, reason: "dry run" });
      continue;
    }
    const outcome = await claimAndSend(admin, {
        leagueId: p.league.id,
        messageType: "matchup_preview",
        dedupeKey,
        season: p.league.season,
        week: week.week,
        channel: p.settings.channels.matchup_preview,
        retryReadFailure: retryAllowed,
        build: async () => {
          const detail = await loadMatchupDetail(admin, admin, {
            leagueRowId: p.league.id,
            season: p.league.season,
            week: week.week,
            sleeperRosterId: pick.matchup.home.sleeperRosterId,
            currentWeek: p.currentWeek,
          });
          if (!detail.ok) return null;
          return buildMatchupPreview({
            league: p.league,
            teams: p.teams,
            view: detail.view,
            slot: pick.slot,
            snark: p.settings.voice.snark,
            showNumbers: p.settings.voice.show_numbers,
            url: p.url,
            seedKey: dedupeKey,
          });
        },
      });
    outcomes.push(outcome);
    noteRateLimit(p.limited, p.settings.channels.matchup_preview, outcome);
  }
  return outcomes;
}

/**
 * The Tuesday recaps: one game an hour.
 *
 * TWO CLAIMS, AND BOTH ARE NEEDED. The HOUR claim stops all four ticks inside
 * one Eastern hour from each picking the next uncovered game; the GAME claim
 * stops the same fixture being written twice across hours. Either alone leaves
 * a hole: without the hour claim a Tuesday posts the whole slate at eleven, and
 * without the game claim an hour that fails halfway posts a duplicate later.
 *
 * The reads come first and claim nothing, so a failed one costs no hour. The
 * hour is then claimed before any work, and is given back only when its recap
 * was not sent and will be tried again. With no game left to write it stays
 * claimed, so the next three ticks do not discover the same thing.
 *
 * ONLY THE WEEK JUST PLAYED. A league added late, or recaps switched on late,
 * would otherwise be sent games that are weeks old, or played before the
 * league's watermark.
 */
async function relayRecaps(admin: Admin, p: MatchupParams): Promise<SendOutcome[]> {
  // The week that just finished: the LAST week our own rows mark final, not
  // arithmetic on Sleeper's live week. Sleeper advances that at its own pace on
  // a Tuesday morning, and a recap run keyed to it would cover the wrong week
  // for whichever hours fell on the wrong side.
  const finalWeeks = p.board.weeks.filter((w) => w.isFinal && !w.isPlayoffWeek);
  const week = finalWeeks[finalWeeks.length - 1];
  if (!week) return [];

  // By the stored calendar, not Sleeper's live week (see above). A week with no
  // stored kickoff cannot be shown to be recent, so nothing is claimed for it.
  const kickoffs = await readLastKickoffByWeek(admin, p.league.season);
  const lastKickoff = Date.parse(kickoffs.get(week.week) ?? "");
  const age = p.now.getTime() - lastKickoff;
  if (!(age >= 0 && age <= RECAP_MAX_AGE_MS)) return [];
  if (lastKickoff <= Date.parse(p.league.watermarkAt)) return [];

  const moment = easternMoment(p.now);
  const hourKey = `recap-hour:${p.league.id}:${moment.hourKey}`;
  if (p.dryRun) return [{ status: "skipped", dedupeKey: hourKey, reason: "dry run" }];

  const games = orderRecaps(week);
  if (games.length === 0) return [];

  const keys = games.map(
    (m) => `recap:${p.league.id}:${p.league.season}:${week.week}:${recapKeyPart(m)}`,
  );
  const { data: existing, error } = await admin
    .from("league_relay_posts")
    .select("dedupe_key")
    .in("dedupe_key", keys);
  if (error) throw new Error(`relay recap ledger read: ${error.message}`);
  const handled = new Set((existing ?? []).map((e) => e.dedupe_key));

  if (isLimited(p.limited, p.settings.channels.matchup_recap)) return [];

  // The hour, before any work. A claim taken after the work is a claim that
  // does not stop the work.
  if (!(await claimHour(admin, p.league.id, hourKey))) {
    return [{ status: "duplicate", dedupeKey: hourKey }];
  }

  const index = keys.findIndex((k) => !handled.has(k));
  // Everything covered. The hour claim stays taken, which is correct: the run
  // is finished for this week and re-checking three more times this hour would
  // learn nothing.
  if (index === -1) return [];

  const game = games[index];
  const dedupeKey = keys[index];

  const outcome = await claimAndSend(admin, {
      leagueId: p.league.id,
      messageType: "matchup_recap",
      dedupeKey,
      season: p.league.season,
      week: week.week,
      channel: p.settings.channels.matchup_recap,
      retryReadFailure: isRecapWindow(new Date(p.now.getTime() + TICK_MS), p.settings.matchups),
      build: async () => {
        const detail = await loadMatchupDetail(admin, admin, {
          leagueRowId: p.league.id,
          season: p.league.season,
          week: week.week,
          sleeperRosterId: game.home.sleeperRosterId,
          currentWeek: p.currentWeek,
        });
        if (!detail.ok) return null;
        return buildMatchupRecap({
          league: p.league,
          teams: p.teams,
          view: detail.view,
          slot: null,
          snark: p.settings.voice.snark,
          showNumbers: p.settings.voice.show_numbers,
          url: p.url,
          seedKey: dedupeKey,
        });
      },
    });
  noteRateLimit(p.limited, p.settings.channels.matchup_recap, outcome);
  if (outcome.status === "retry") await releaseHour(admin, hourKey);
  return [outcome];
}
