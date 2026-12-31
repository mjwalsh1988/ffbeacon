/**
 * Coverage for lib/league-pulse.ts pulseLeagueFootprint: the lighter capture
 * a Manager Pulse run queues instead of a full pulse.
 *
 * The whole point of this function is what it does NOT run: trade-value
 * power rankings, Power Pulse, Positional WAR and the Manager Ledger are all
 * mocked here so a call into any of them fails the test, the same way
 * lib/league-positional-war.test.ts mocks its neighbors to isolate one
 * orchestrator's own branches.
 *
 * Mirrors the fake-Supabase-client pattern in lib/league-positional-war.test.ts:
 * a `from(table)` dispatcher returning small chainable builders, recording
 * every operation in order in `calls` so write-ordering assertions do not
 * depend on inspecting timestamps.
 *
 * Since MPS-T015/T016, everything beyond the core rows runs through the
 * capture set (captureLeagueRawData): transactions, brackets, draft
 * selections and (for the footprint path only) the matchup slate. Draft
 * selections and the matchup slate are mocked out wholesale here (their own
 * modules have their own tests); this file only needs to prove the capture
 * set is called, that an incomplete set fails the footprint job, and that a
 * cached core skips the set entirely.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sleeper", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/sleeper")>();
  return {
    ...actual,
    lookupSleeperLeague: vi.fn(),
    getSleeperRostersOrNull: vi.fn(),
    getSleeperLeagueUsersOrNull: vi.fn(),
    getSleeperTradedPicksOrNull: vi.fn(),
    getSleeperLeagueDraftsOrNull: vi.fn(),
    getSleeperDraft: vi.fn(),
    getAllSleeperTransactions: vi.fn(),
    getSleeperWinnersBracket: vi.fn(),
    getSleeperLosersBracket: vi.fn(),
    getNflState: vi.fn(),
  };
});

vi.mock("@/lib/sleeper-to-format", () => ({
  deriveFormatSlug: vi.fn(() => null),
  deriveLeagueFormat: vi.fn(() => ({})),
}));

// The whole point of pulseLeagueFootprint is that it never reaches these.
vi.mock("@/lib/league-power-rankings", () => ({
  calculateLeaguePowerRankings: vi.fn(),
}));
vi.mock("@/lib/league-power-pulse", () => ({
  refreshPowerPulse: vi.fn(),
  markPowerPulseOutdated: vi.fn(),
}));
vi.mock("@/lib/league-positional-war", () => ({
  refreshPositionalWar: vi.fn(),
}));
vi.mock("@/lib/league-manager-ledger", () => ({
  refreshManagerLedger: vi.fn(),
}));

// Draft selections have their own test file; here it is just a stage inside
// the capture set that must be called and whose result feeds `complete`.
vi.mock("@/lib/league-draft-selections", () => ({
  captureLeagueDraftSelections: vi.fn(),
}));

// The matchup slate is fetched on the footprint path (includeMatchups: true)
// and by the derived pass (syncLeagueSlate). resolveCurrentWeek stays real (it
// is pure); only the Sleeper-touching syncs are mocked.
vi.mock("@/lib/league-matchups", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/league-matchups")>();
  return {
    ...actual,
    syncLeagueMatchups: vi.fn(),
    syncLeagueSlate: vi.fn(),
  };
});

import {
  pulseLeagueFootprint,
  pulseLeagueCore,
  pulseLeagueDerived,
  scoresAreMissing,
  captureLeagueRawData,
  bracketStartWeekOf,
  isLeagueSettled,
} from "./league-pulse";
import { currentNflSeason } from "@/lib/nfl-season";
import {
  lookupSleeperLeague,
  getSleeperDraft,
  getSleeperRostersOrNull,
  getSleeperLeagueUsersOrNull,
  getSleeperTradedPicksOrNull,
  getSleeperLeagueDraftsOrNull,
  getAllSleeperTransactions,
  getSleeperWinnersBracket,
  getSleeperLosersBracket,
  getNflState,
} from "@/lib/sleeper";
import { calculateLeaguePowerRankings } from "@/lib/league-power-rankings";
import { markPowerPulseOutdated, refreshPowerPulse } from "@/lib/league-power-pulse";
import { refreshPositionalWar } from "@/lib/league-positional-war";
import { refreshManagerLedger } from "@/lib/league-manager-ledger";
import { captureLeagueDraftSelections } from "@/lib/league-draft-selections";
import { syncLeagueMatchups, syncLeagueSlate, type LeagueSlateSync } from "@/lib/league-matchups";

/* ---------------------------------------------------------------------- */
/* Fixtures                                                                */
/* ---------------------------------------------------------------------- */

const LEAGUE_ROW_ID = "league-row-1";
const SLEEPER_LEAGUE_ID = "sleeper-1";

function fakeSleeperLeague(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    league_id: SLEEPER_LEAGUE_ID,
    name: "Test League",
    season: "2026",
    sport: "nfl",
    status: "in_season",
    // No teams, because the default roster answer below is empty: an empty list
    // for a league that has teams is a failed request (#1329).
    total_rosters: 0,
    scoring_settings: { rec: 1 },
    roster_positions: ["QB", "RB", "RB", "WR", "WR", "WR", "TE", "FLEX", "BN", "BN"],
    settings: { leg: 3 },
    ...overrides,
  };
}

/* ---------------------------------------------------------------------- */
/* Fake Supabase client                                                    */
/* ---------------------------------------------------------------------- */

/**
 * A generic builder for the three simple upsert-and-prune tables
 * (rosters, league_users, league_drafts). All three share the same shape in
 * lib/league-pulse.ts: select().eq() as either a head count (when a Sleeper
 * cache hit needs to report existing counts) or a list read (the post-upsert
 * prune), upsert(), and delete().in().
 */
function rowTableBuilder(
  table: string,
  calls: string[],
  opts: {
    count?: number;
    listRows?: Array<Record<string, unknown>>;
    upsertError?: string;
    onUpsert?: (rows: Array<Record<string, unknown>>) => void;
  },
) {
  return () => ({
    select: (_cols: string, selOpts?: { count?: string; head?: boolean }) => ({
      eq: () => {
        if (selOpts?.count) {
          calls.push(`${table}.count`);
          return Promise.resolve({ count: opts.count ?? 0, error: null });
        }
        calls.push(`${table}.select.prune`);
        return Promise.resolve({ data: opts.listRows ?? [], error: null });
      },
    }),
    upsert: (rows: Array<Record<string, unknown>>) => {
      calls.push(`${table}.upsert`);
      opts.onUpsert?.(rows);
      return Promise.resolve({ error: opts.upsertError ? { message: opts.upsertError } : null });
    },
    delete: () => ({
      in: () => {
        calls.push(`${table}.delete`);
        return Promise.resolve({ error: null });
      },
    }),
  });
}

function transactionsBuilder(
  calls: string[],
  opts: { latestWeekRow?: Record<string, unknown> | null; count?: number },
) {
  return () => ({
    select: (_cols: string, selOpts?: { count?: string; head?: boolean }) => {
      if (selOpts?.count) {
        return {
          eq: () => {
            calls.push("transactions.count");
            return Promise.resolve({ count: opts.count ?? 0, error: null });
          },
        };
      }
      // The "resume from the newest stored week" lookup:
      // select("week").eq().eq().not().order().limit().maybeSingle()
      return {
        eq: () => ({
          eq: () => ({
            not: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: () => {
                    calls.push("transactions.latestWeek");
                    return Promise.resolve({
                      data: opts.latestWeekRow ?? null,
                      error: null,
                    });
                  },
                }),
              }),
            }),
          }),
        }),
      };
    },
    upsert: () => {
      calls.push("transactions.upsert");
      return Promise.resolve({ error: null });
    },
  });
}

function makeFakeClient(
  opts: {
    cacheRow?: Record<string, unknown> | null;
    rosterCount?: number;
    userCount?: number;
    storedRosterRows?: Array<Record<string, unknown>>;
    storedUserRows?: Array<Record<string, unknown>>;
    storedDraftRows?: Array<Record<string, unknown>>;
    latestWeekRow?: Record<string, unknown> | null;
    transactionCount?: number;
    existingMetadata?: Record<string, unknown>;
    /**
     * What captureLeagueRawData's own read of `leagues` (status, leg,
     * playoff_week_start, last_scored_leg) returns. Defaults to a settled
     * league (status: "complete"), which makes playoffsStarted true without
     * needing leg/playoff_week_start set, matching the old unconditional
     * bracket-fetch behavior most of these tests were written against.
     */
    captureRow?: Record<string, unknown> | null;
    /**
     * What pulseLeagueFootprint's own read of `leagues.capture_completed_at`
     * returns when the core is a cache hit (the only case that read runs at
     * all). Defaults to an already-complete timestamp so tests that do not
     * care about this keep the pre-fix "cached core skips the capture set"
     * behavior; a test proving MPS's F8 fix passes null here.
     */
    captureCompletedAt?: string | null;
    /**
     * The `head: true` count captureLeagueRawData reads against
     * `league_matchups` when `includeMatchups: false` (the derived path),
     * to confirm a slate genuinely exists before trusting the skip.
     */
    matchupRowCount?: number;
    /** Rows not marked final, as the settled check reads them. */
    openMatchupRows?: Array<{ week: number; points: number }>;
    /** Kickoffs the settled check reads from nfl_game_odds. */
    kickoffRows?: Array<{ week: number; kickoff_at: string }>;
    /** Makes the rosters upsert fail with this message. */
    rosterUpsertError?: string;
    /** Makes the league_users upsert fail with this message. */
    userUpsertError?: string;
    /** Every row of the season up to the last scored week, as the gap check reads them. */
    seasonMatchupRows?: Array<Record<string, unknown>>;
  } = {},
) {
  const calls: string[] = [];
  const leagueUpdates: Array<Record<string, unknown>> = [];
  const leagueUpserts: Array<Record<string, unknown>> = [];
  const userUpserts: Array<Record<string, unknown>> = [];

  const leaguesBuilder = () => ({
    select: (cols: string) => {
      if (cols === "metadata") {
        return {
          eq: () => ({
            maybeSingle: () => {
              calls.push("leagues.select.metadata");
              return Promise.resolve({
                data: { metadata: opts.existingMetadata ?? {} },
                error: null,
              });
            },
          }),
        };
      }
      if (cols === "capture_completed_at") {
        return {
          eq: () => ({
            maybeSingle: () => {
              calls.push("leagues.select.captureCompletedAt");
              return Promise.resolve({
                data: {
                  capture_completed_at:
                    opts.captureCompletedAt === undefined
                      ? "2020-01-01T00:00:00.000Z"
                      : opts.captureCompletedAt,
                },
                error: null,
              });
            },
          }),
        };
      }
      if (cols.includes("last_scored_leg")) {
        return {
          eq: () => ({
            maybeSingle: () => {
              calls.push("leagues.select.captureStatus");
              return Promise.resolve({
                // A real bracket start week, because a league with none (0 or
                // missing) has no bracket stage at all.
                data: opts.captureRow ?? { status: "complete", playoff_week_start: 15 },
                error: null,
              });
            },
          }),
        };
      }
      return {
        eq: () => ({
          maybeSingle: () => {
            calls.push("leagues.select.cache");
            return Promise.resolve({ data: opts.cacheRow ?? null, error: null });
          },
        }),
      };
    },
    upsert: (row: Record<string, unknown>) => {
      leagueUpserts.push(row);
      return {
        select: () => ({
          single: () => {
            calls.push("leagues.upsert");
            return Promise.resolve({ data: { id: LEAGUE_ROW_ID }, error: null });
          },
        }),
      };
    },
    update: (payload: Record<string, unknown>) => {
      let label = "leagues.update.other";
      if (payload.pulse_status === "syncing") label = "leagues.update.syncing";
      else if (payload.pulse_status === "complete") label = "leagues.update.stamp";
      else if ("metadata" in payload) label = "leagues.update.brackets";
      else if ("capture_completed_at" in payload || "capture_error" in payload)
        label = "leagues.update.capture";
      calls.push(label);
      leagueUpdates.push(payload);
      return { eq: () => Promise.resolve({ error: null }) };
    },
  });

  const client = {
    from: (table: string) => {
      if (table === "leagues") return leaguesBuilder();
      if (table === "rosters")
        return rowTableBuilder("rosters", calls, {
          count: opts.rosterCount,
          listRows: opts.storedRosterRows,
          upsertError: opts.rosterUpsertError,
        })();
      if (table === "league_users")
        return rowTableBuilder("league_users", calls, {
          count: opts.userCount,
          listRows: opts.storedUserRows,
          upsertError: opts.userUpsertError,
          onUpsert: (rows) => userUpserts.push(...rows),
        })();
      if (table === "league_drafts")
        return rowTableBuilder("league_drafts", calls, {
          listRows: opts.storedDraftRows,
        })();
      if (table === "league_transactions")
        return transactionsBuilder(calls, {
          latestWeekRow: opts.latestWeekRow,
          count: opts.transactionCount,
        })();
      if (table === "league_matchups") {
        return {
          select: (_cols: string, selOpts?: { count?: string; head?: boolean }) => ({
            eq: () => ({
              eq: () => {
                if (!selOpts?.count) {
                  return {
                    eq: () => ({
                      lte: async () => ({ data: opts.openMatchupRows ?? [], error: null }),
                    }),
                    lte: async () => ({ data: opts.seasonMatchupRows ?? [], error: null }),
                  };
                }
                calls.push("league_matchups.count");
                return Promise.resolve({ count: opts.matchupRowCount ?? 0, error: null });
              },
            }),
          }),
        };
      }
      if (table === "nfl_game_odds") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          not: async () => ({ data: opts.kickoffRows ?? [], error: null }),
        };
        return chain;
      }
      throw new Error(`unexpected table in test stub: ${table}`);
    },
  };

  return { client: client as never, calls, leagueUpdates, leagueUpserts, userUpserts };
}

/** A slate sync that fetched everything it asked for. */
function slateResult(over: Partial<LeagueSlateSync> = {}): LeagueSlateSync {
  return {
    ok: true,
    weeksFetched: [],
    rowsWritten: 0,
    failedWeeks: [],
    noScheduleYet: false,
    recheckFailedWeeks: [],
    finalWeeksChanged: [],
    currentWeek: 3,
    ...over,
  };
}

/** Wires the Sleeper mocks to a clean, empty-roster first sync. */
function wireFirstSyncPipeline(overrides: { league?: Partial<Record<string, unknown>> } = {}) {
  vi.mocked(lookupSleeperLeague).mockResolvedValue({
    status: "found",
    league: fakeSleeperLeague(overrides.league) as never,
  });
  vi.mocked(getSleeperRostersOrNull).mockResolvedValue([]);
  vi.mocked(getSleeperLeagueUsersOrNull).mockResolvedValue([]);
  vi.mocked(getSleeperTradedPicksOrNull).mockResolvedValue([]);
  vi.mocked(getSleeperLeagueDraftsOrNull).mockResolvedValue([]);
  vi.mocked(getAllSleeperTransactions).mockResolvedValue([]);
  vi.mocked(getSleeperWinnersBracket).mockResolvedValue([]);
  vi.mocked(getSleeperLosersBracket).mockResolvedValue([]);
  // A real answer: a null NFL state now means "week unknown", which fails the
  // matchup stage on purpose (LPI-T02). One test below covers that case.
  vi.mocked(getNflState).mockResolvedValue({ season: "2026", season_type: "regular", week: 3 } as never);
  vi.mocked(syncLeagueMatchups).mockResolvedValue({
    ok: true,
    weeksFetched: [],
    rowsWritten: 0,
    failedWeeks: [],
    noScheduleYet: false,
    recheckFailedWeeks: [],
    finalWeeksChanged: [],
  } as never);
  vi.mocked(syncLeagueSlate).mockResolvedValue(slateResult());
  vi.mocked(captureLeagueDraftSelections).mockResolvedValue({
    draftsConsidered: 0,
    draftsCaptured: 0,
    picksWritten: 0,
    fetchFailures: 0,
    saveFailures: 0,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

/* ---------------------------------------------------------------------- */
/* What it runs, and what it deliberately does not                        */
/* ---------------------------------------------------------------------- */

describe("pulseLeagueFootprint: scope", () => {
  it("captures the league, its transactions, and its brackets, and never touches the expensive per-league computes", async () => {
    wireFirstSyncPipeline();
    vi.mocked(getAllSleeperTransactions).mockResolvedValue([
      {
        transaction_id: "t1",
        type: "waiver",
        status: "complete",
        adds: {},
        drops: {},
        draft_picks: [],
        waiver_budget: [],
        roster_ids: [1],
        created: Date.now(),
        leg: 3,
      } as never,
    ]);
    vi.mocked(getSleeperWinnersBracket).mockResolvedValue([
      { m: 1, r: 1, t1: 1, t2: 2, w: 1, l: 2, p: 1 },
    ] as never);
    vi.mocked(getSleeperLosersBracket).mockResolvedValue([]);

    const { client } = makeFakeClient({ cacheRow: null, transactionCount: 1 });

    const result = await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cached).toBe(false);
    expect(result.counts.transactions).toBe(1);

    // What it runs.
    expect(lookupSleeperLeague).toHaveBeenCalledWith(SLEEPER_LEAGUE_ID);
    expect(getAllSleeperTransactions).toHaveBeenCalled();
    expect(getSleeperWinnersBracket).toHaveBeenCalledWith(SLEEPER_LEAGUE_ID);
    expect(getSleeperLosersBracket).toHaveBeenCalledWith(SLEEPER_LEAGUE_ID);
    expect(captureLeagueDraftSelections).toHaveBeenCalled();
    expect(syncLeagueMatchups).toHaveBeenCalled();

    // What it must never run. This is the whole point of the function: a
    // full pulseLeague also computes these, and Manager Pulse queuing forty
    // of them would spend most of an hour of compute nobody asked for.
    expect(calculateLeaguePowerRankings).not.toHaveBeenCalled();
    expect(refreshPowerPulse).not.toHaveBeenCalled();
    expect(refreshPositionalWar).not.toHaveBeenCalled();
    expect(refreshManagerLedger).not.toHaveBeenCalled();
  });
});

/* ---------------------------------------------------------------------- */
/* Cache hit: no Sleeper fetch at all                                      */
/* ---------------------------------------------------------------------- */

describe("pulseLeagueFootprint: fresh within the TTL", () => {
  it("short-circuits without contacting Sleeper, and skips the capture set entirely", async () => {
    wireFirstSyncPipeline();
    const { client } = makeFakeClient({
      cacheRow: {
        id: LEAGUE_ROW_ID,
        season: 2026,
        last_pulsed_at: new Date().toISOString(),
        pulse_status: "complete",
      },
      rosterCount: 10,
      userCount: 10,
      transactionCount: 5,
    });

    const result = await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cached).toBe(true);
    expect(result.counts.transactions).toBe(5);

    expect(lookupSleeperLeague).not.toHaveBeenCalled();
    expect(getSleeperRostersOrNull).not.toHaveBeenCalled();
    expect(getAllSleeperTransactions).not.toHaveBeenCalled();
    expect(getSleeperWinnersBracket).not.toHaveBeenCalled();
    expect(getSleeperLosersBracket).not.toHaveBeenCalled();
    // The whole capture set is skipped on a cache hit, not just the
    // transaction and bracket stages: neither the draft-selection capture
    // nor the matchup slate (and the NFL-state read it needs) ever run.
    expect(captureLeagueDraftSelections).not.toHaveBeenCalled();
    expect(getNflState).not.toHaveBeenCalled();
    expect(syncLeagueMatchups).not.toHaveBeenCalled();
    expect(calculateLeaguePowerRankings).not.toHaveBeenCalled();
    expect(refreshPowerPulse).not.toHaveBeenCalled();
    expect(refreshPositionalWar).not.toHaveBeenCalled();
    expect(refreshManagerLedger).not.toHaveBeenCalled();
  });
});

/* ---------------------------------------------------------------------- */
/* F8: a cached core does not excuse a capture set that never completed   */
/* ---------------------------------------------------------------------- */

describe("pulseLeagueFootprint: cached core, incomplete capture set (F8)", () => {
  it("still takes the capture set when core is a cache hit but capture_completed_at is null", async () => {
    wireFirstSyncPipeline();
    vi.mocked(getSleeperWinnersBracket).mockResolvedValue([
      { m: 1, r: 1, t1: 1, t2: 2, w: 1, l: 2, p: 1 },
    ] as never);
    vi.mocked(getSleeperLosersBracket).mockResolvedValue([]);

    const { client } = makeFakeClient({
      cacheRow: {
        id: LEAGUE_ROW_ID,
        season: 2026,
        last_pulsed_at: new Date().toISOString(),
        pulse_status: "complete",
      },
      rosterCount: 10,
      userCount: 10,
      transactionCount: 5,
      // A prior pass captured the core rows but never finished the capture
      // set (a bracket or transaction stage failed). last_pulsed_at is
      // fresh, so core is a cache hit, but capture_completed_at is null.
      captureCompletedAt: null,
    });

    const result = await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // The core itself is still reported as cached: no league/roster/member
    // Sleeper calls were needed.
    expect(result.cached).toBe(true);
    expect(lookupSleeperLeague).not.toHaveBeenCalled();
    expect(getSleeperRostersOrNull).not.toHaveBeenCalled();

    // But the capture set runs anyway, because it never completed.
    expect(getAllSleeperTransactions).toHaveBeenCalled();
    expect(getSleeperWinnersBracket).toHaveBeenCalledWith(SLEEPER_LEAGUE_ID);
    expect(getSleeperLosersBracket).toHaveBeenCalledWith(SLEEPER_LEAGUE_ID);
    expect(captureLeagueDraftSelections).toHaveBeenCalled();
    expect(syncLeagueMatchups).toHaveBeenCalled();
  });

  it("skips the capture set on a cache hit whose capture_completed_at is already set", async () => {
    wireFirstSyncPipeline();
    const { client } = makeFakeClient({
      cacheRow: {
        id: LEAGUE_ROW_ID,
        season: 2026,
        last_pulsed_at: new Date().toISOString(),
        pulse_status: "complete",
      },
      rosterCount: 10,
      userCount: 10,
      transactionCount: 5,
      captureCompletedAt: new Date().toISOString(),
    });

    const result = await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cached).toBe(true);
    expect(getAllSleeperTransactions).not.toHaveBeenCalled();
    expect(getSleeperWinnersBracket).not.toHaveBeenCalled();
    expect(syncLeagueMatchups).not.toHaveBeenCalled();
  });
});

/* ---------------------------------------------------------------------- */
/* A failed bracket request is never written as an empty bracket           */
/* ---------------------------------------------------------------------- */

describe("pulseLeagueFootprint: bracket null-vs-empty", () => {
  it("writes nothing to metadata when both bracket requests fail, and fails the job (incomplete capture set)", async () => {
    wireFirstSyncPipeline();
    vi.mocked(getSleeperWinnersBracket).mockResolvedValue(null);
    vi.mocked(getSleeperLosersBracket).mockResolvedValue(null);

    const { client, calls, leagueUpdates } = makeFakeClient({
      cacheRow: null,
      transactionCount: 0,
    });

    const result = await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);

    // Since MPS-T016 the footprint job fails when the capture set is
    // incomplete (here: both bracket fetches failed), rather than reporting
    // success with brackets silently missing. The worker retries a failed
    // job; it never retries a "successful" one.
    expect(result.ok).toBe(false);
    // Nothing is written: a failed fetch is skipped outright rather than
    // persisted as "no bracket". The stored copy is only read, to see whether
    // an earlier run already holds the winners bracket.
    expect(calls).not.toContain("leagues.update.brackets");
    expect(leagueUpdates.some((u) => "metadata" in u)).toBe(false);
  });

  it("merges in the bracket that succeeded and leaves the other's prior value alone", async () => {
    wireFirstSyncPipeline();
    const freshWinners = [{ m: 1, r: 1, t1: 1, t2: 2, w: 1, l: 2, p: 1 }];
    vi.mocked(getSleeperWinnersBracket).mockResolvedValue(freshWinners as never);
    // The losers request failed this time. A prior value is already stored.
    vi.mocked(getSleeperLosersBracket).mockResolvedValue(null);

    const { client, leagueUpdates } = makeFakeClient({
      cacheRow: null,
      transactionCount: 0,
      existingMetadata: {
        settings: { leg: 2 },
        brackets: { losers: [{ m: 9, r: 1, t1: 5, t2: 6, w: 5, l: 6 }] },
      },
    });

    await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);

    const bracketUpdate = leagueUpdates.find((u) => "metadata" in u);
    expect(bracketUpdate).toBeDefined();
    const metadata = bracketUpdate!.metadata as Record<string, unknown>;
    const brackets = metadata.brackets as Record<string, unknown>;
    // Fresh winners landed...
    expect(brackets.winners).toEqual(freshWinners);
    // ...and the losers bracket nobody could refetch this time was left
    // exactly as it was, not cleared to [] or dropped.
    expect(brackets.losers).toEqual([{ m: 9, r: 1, t1: 5, t2: 6, w: 5, l: 6 }]);
    // Sibling keys already on metadata (the raw Sleeper object's own fields)
    // were not clobbered by the merge.
    expect(metadata.settings).toEqual({ leg: 2 });
  });
});

/* ---------------------------------------------------------------------- */
/* Capture set completeness (MPS-T016)                                     */
/* ---------------------------------------------------------------------- */

describe("pulseLeagueFootprint: capture set completeness", () => {
  it("returns ok: false when the capture set is incomplete", async () => {
    wireFirstSyncPipeline();
    vi.mocked(getAllSleeperTransactions).mockRejectedValue(
      new Error(`Sleeper did not answer for week 1 of league ${SLEEPER_LEAGUE_ID}`),
    );

    const { client } = makeFakeClient({ cacheRow: null, transactionCount: 0 });

    const result = await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("capture set incomplete");
  });

  it("returns ok: false when a draft's picks were not saved", async () => {
    wireFirstSyncPipeline();
    vi.mocked(captureLeagueDraftSelections).mockResolvedValue({
      draftsConsidered: 1,
      draftsCaptured: 0,
      picksWritten: 0,
      fetchFailures: 0,
      saveFailures: 1,
    });
    const { client } = makeFakeClient({ cacheRow: null, transactionCount: 0 });

    const result = await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);

    expect(result.ok).toBe(false);
  });
});

/* ---------------------------------------------------------------------- */
/* Matchups completeness on the derived path (includeMatchups: false)      */
/* ---------------------------------------------------------------------- */

describe("captureLeagueRawData: matchups completeness when includeMatchups is false", () => {
  it("treats the set as incomplete when no matchup slate is stored for the season", async () => {
    wireFirstSyncPipeline();
    const { client, leagueUpdates } = makeFakeClient({
      captureRow: { status: "complete" },
      transactionCount: 0,
      matchupRowCount: 0,
    });

    const result = await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: 2026 },
      { force: false, includeMatchups: false },
    );

    // The derived path never fetches from Sleeper for this stage: no
    // getNflState/syncLeagueMatchups call, just the bounded existence read.
    expect(getNflState).not.toHaveBeenCalled();
    expect(syncLeagueMatchups).not.toHaveBeenCalled();

    expect(result.matchups).toBe("failed");
    expect(result.complete).toBe(false);
    const captureUpdate = leagueUpdates.find(
      (u) => "capture_error" in u,
    ) as { capture_error?: string } | undefined;
    expect(captureUpdate?.capture_error).toContain("matchups");
    // Nothing else was actually wrong: only the missing slate should be named.
    expect(captureUpdate?.capture_error).not.toContain("transactions");
    expect(captureUpdate?.capture_error).not.toContain("draftSelections");
  });

  it("trusts the skip when a matchup slate already exists for the season", async () => {
    wireFirstSyncPipeline();
    const { client } = makeFakeClient({
      captureRow: { status: "complete" },
      transactionCount: 0,
      matchupRowCount: 4,
    });

    const result = await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: 2026 },
      { force: false, includeMatchups: false },
    );

    expect(result.matchups).toBe("skipped");
    expect(result.complete).toBe(true);
  });
});

/* ---------------------------------------------------------------------- */
/* Transaction week cap (MPS-T037)                                        */
/* ---------------------------------------------------------------------- */

describe("pulseLeagueFootprint: transaction week cap", () => {
  it("caps the transaction walk at last_scored_leg + 1", async () => {
    wireFirstSyncPipeline();
    const { client } = makeFakeClient({
      cacheRow: null,
      transactionCount: 0,
      captureRow: {
        status: "in_season",
        leg: 17,
        playoff_week_start: 15,
        last_scored_leg: 17,
      },
    });

    await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);

    // A known far end reads every week to it, with no empty-week stop (LPI-T02).
    expect(getAllSleeperTransactions).toHaveBeenCalledWith(
      SLEEPER_LEAGUE_ID,
      18,
      Number.POSITIVE_INFINITY,
      0,
    );
  });

  // MPS-T037's own prose and its code block disagreed on the fallback when
  // last_scored_leg is absent: the code said 25 unconditionally, the sentence
  // right after it said 18 for a settled league. Resolved toward the prose
  // (see the comment above syncTransactions in league-pulse.ts): a settled
  // league-season cannot have transactions past week 18, so walking to 25
  // there is wasted requests. An unsettled league keeps the wider ceiling.
  it("falls back to 18 when last_scored_leg is absent for a settled league", async () => {
    wireFirstSyncPipeline();
    // makeFakeClient's captureRow default is { status: "complete" }, i.e.
    // settled, which is exactly the case this resolution covers.
    const { client } = makeFakeClient({ cacheRow: null, transactionCount: 0 });

    await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);

    expect(getAllSleeperTransactions).toHaveBeenCalledWith(
      SLEEPER_LEAGUE_ID,
      18,
      Number.POSITIVE_INFINITY,
      0,
    );
  });

  it("falls back to 25 when last_scored_leg is absent for an unsettled league", async () => {
    wireFirstSyncPipeline();
    const { client } = makeFakeClient({
      cacheRow: null,
      transactionCount: 0,
      captureRow: { status: "in_season" },
    });

    await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);

    expect(getAllSleeperTransactions).toHaveBeenCalledWith(SLEEPER_LEAGUE_ID, 25, 3, 0);
  });
});

/* ---------------------------------------------------------------------- */
/* Write ordering: the core stamp lands before this function's own writes  */
/* ---------------------------------------------------------------------- */

describe("pulseLeagueFootprint: write ordering", () => {
  it("stamps last_pulsed_at/pulse_status=complete only after core's child rows persist, and before its own transaction and bracket writes", async () => {
    wireFirstSyncPipeline();
    vi.mocked(getSleeperRostersOrNull).mockResolvedValue([
      {
        roster_id: 1,
        owner_id: "u1",
        players: [],
        starters: [],
        reserve: [],
        taxi: [],
        co_owners: null,
        settings: {},
      } as never,
    ]);
    vi.mocked(getSleeperLeagueUsersOrNull).mockResolvedValue([
      {
        user_id: "u1",
        display_name: "Test Manager",
        avatar: null,
        is_owner: true,
        metadata: {},
      } as never,
    ]);
    vi.mocked(getAllSleeperTransactions).mockResolvedValue([
      {
        transaction_id: "t1",
        type: "waiver",
        status: "complete",
        adds: {},
        drops: {},
        draft_picks: [],
        waiver_budget: [],
        roster_ids: [1],
        created: Date.now(),
      } as never,
    ]);
    vi.mocked(getSleeperWinnersBracket).mockResolvedValue([
      { m: 1, r: 1, t1: 1, t2: 2, w: 1, l: 2, p: 1 },
    ] as never);
    vi.mocked(getSleeperLosersBracket).mockResolvedValue([]);

    const { client, calls } = makeFakeClient({
      cacheRow: null,
      storedRosterRows: [],
      storedUserRows: [],
      transactionCount: 1,
    });

    await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);

    const rostersUpsertIdx = calls.indexOf("rosters.upsert");
    const usersUpsertIdx = calls.indexOf("league_users.upsert");
    const stampIdx = calls.indexOf("leagues.update.stamp");
    const transactionsUpsertIdx = calls.indexOf("transactions.upsert");
    const bracketsUpdateIdx = calls.indexOf("leagues.update.brackets");

    expect(rostersUpsertIdx).toBeGreaterThanOrEqual(0);
    expect(usersUpsertIdx).toBeGreaterThanOrEqual(0);
    expect(stampIdx).toBeGreaterThanOrEqual(0);
    expect(transactionsUpsertIdx).toBeGreaterThanOrEqual(0);
    expect(bracketsUpdateIdx).toBeGreaterThanOrEqual(0);

    // Core's own child rows land before the league counts as pulsed.
    expect(stampIdx).toBeGreaterThan(rostersUpsertIdx);
    expect(stampIdx).toBeGreaterThan(usersUpsertIdx);
    // The stamp is never deferred to after this function's own additional
    // writes: it reflects core being complete, not the footprint capture
    // being complete.
    expect(transactionsUpsertIdx).toBeGreaterThan(stampIdx);
    expect(bracketsUpdateIdx).toBeGreaterThan(stampIdx);
  });
});

/* ---------------------------------------------------------------------- */
/* A league with no bracket                                                */
/* ---------------------------------------------------------------------- */

describe("captureLeagueRawData: leagues that run no bracket", () => {
  it("reads playoff_week_start 0 or missing as no bracket, and a positive week as one", () => {
    expect(bracketStartWeekOf(0)).toBeNull();
    expect(bracketStartWeekOf(Number.NaN)).toBeNull();
    expect(bracketStartWeekOf(-1)).toBeNull();
    expect(bracketStartWeekOf(15)).toBe(15);
  });

  it("marks the bracket stage not applicable for playoff_week_start 0, so the set can complete", async () => {
    // Chopped leagues and leagues with playoffs off store 0. Reading that as
    // week 0 made `leg >= 0` true from week 1, the bracket stage ran and
    // failed, and capture_completed_at was never stamped.
    wireFirstSyncPipeline();
    const { client, leagueUpdates } = makeFakeClient({
      captureRow: { status: "in_season", leg: 5, playoff_week_start: 0, last_scored_leg: 4 },
      matchupRowCount: 10,
      seasonMatchupRows: [1, 2, 3, 4].map((week) => ({ week, points: 90, is_final: true })),
    });

    const result = await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: 2026 },
      { force: false, includeMatchups: false },
    );

    expect(result.brackets).toBe("not_applicable");
    expect(result.complete).toBe(true);
    expect(getSleeperWinnersBracket).not.toHaveBeenCalled();
    expect(leagueUpdates.some((u) => "capture_completed_at" in u)).toBe(true);
  });

  it("stays not applicable once a no-bracket league's season is complete", async () => {
    wireFirstSyncPipeline();
    const { client } = makeFakeClient({ captureRow: { status: "complete", playoff_week_start: 0 } });

    const result = await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: 2026 },
      { force: false, includeMatchups: true },
    );

    expect(result.brackets).toBe("not_applicable");
    expect(getSleeperWinnersBracket).not.toHaveBeenCalled();
    expect(result.complete).toBe(true);
  });

  it("syncs the slate as fully played in the postseason rather than clamping to week 0", async () => {
    wireFirstSyncPipeline();
    vi.mocked(getNflState).mockResolvedValue({
      week: 1,
      leg: 1,
      season: "2026",
      season_type: "post",
      league_season: "2026",
      previous_season: "2025",
      display_week: 1,
    });
    const { client } = makeFakeClient({ captureRow: { status: "in_season", playoff_week_start: 0 } });

    await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: 2026 },
      { force: false, includeMatchups: true },
    );

    // Week 19 is past the last matchup week, so everything has been played.
    expect(vi.mocked(syncLeagueMatchups).mock.calls[0][4]).toBe(19);
  });
});

/* ---------------------------------------------------------------------- */
/* A failed Sleeper request is not an empty league                         */
/* ---------------------------------------------------------------------- */

const STALE_ROW = {
  id: LEAGUE_ROW_ID,
  sleeper_league_id: SLEEPER_LEAGUE_ID,
  season: 2026,
  last_pulsed_at: "2026-01-01T00:00:00.000Z",
  pulse_status: "complete",
  metadata: {},
};

describe("pulseLeagueCore: failed child requests", () => {
  it.each([
    ["rosters", () => vi.mocked(getSleeperRostersOrNull).mockResolvedValue(null)],
    ["users", () => vi.mocked(getSleeperLeagueUsersOrNull).mockResolvedValue(null)],
    ["traded_picks", () => vi.mocked(getSleeperTradedPicksOrNull).mockResolvedValue(null)],
    ["drafts", () => vi.mocked(getSleeperLeagueDraftsOrNull).mockResolvedValue(null)],
  ])(
    "a failed %s request writes no child rows, never stamps complete, and marks the league error",
    async (name, fail) => {
      wireFirstSyncPipeline();
      fail();
      const { client, calls, leagueUpdates } = makeFakeClient({ cacheRow: STALE_ROW });

      const result = await pulseLeagueCore(client, SLEEPER_LEAGUE_ID);

      expect(calls).not.toContain("rosters.upsert");
      expect(calls).not.toContain("league_users.upsert");
      expect(calls).not.toContain("league_drafts.upsert");
      expect(calls).not.toContain("leagues.update.stamp");
      // The stored settings stay as they were, so the next sync that works
      // still sees what changed (#1326).
      expect(calls).not.toContain("leagues.upsert");
      const errorUpdate = leagueUpdates.find((u) => u.pulse_status === "error");
      expect(String(errorUpdate?.pulse_error)).toContain(name);
      // The stored copy is what the page renders, and it is not called fresh.
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.cached).toBe(true);
      expect(result.syncFailed).toContain(name);
      expect(result.league?.pulse_status).toBe("error");
    },
  );

  it("a failed draft detail request is a failure, not a fallback to the summary's empty slot map", async () => {
    wireFirstSyncPipeline();
    vi.mocked(getSleeperLeagueDraftsOrNull).mockResolvedValue([
      { draft_id: "d1", league_id: SLEEPER_LEAGUE_ID, season: "2026", status: "complete", type: "snake" },
    ]);
    vi.mocked(getSleeperDraft).mockResolvedValue(null);
    const { client, calls } = makeFakeClient({ cacheRow: STALE_ROW });

    const result = await pulseLeagueCore(client, SLEEPER_LEAGUE_ID);

    expect(calls).not.toContain("league_drafts.upsert");
    expect(calls).not.toContain("rosters.upsert");
    expect(calls).not.toContain("leagues.update.stamp");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.syncFailed).toContain("draft d1");
  });

  it("a first sync with a failed child request fails outright, having nothing stored to fall back on", async () => {
    wireFirstSyncPipeline();
    vi.mocked(getSleeperRostersOrNull).mockResolvedValue(null);
    const { client, calls } = makeFakeClient({ cacheRow: null });

    const result = await pulseLeagueCore(client, SLEEPER_LEAGUE_ID);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("sleeper_failed");
    // No row was created, and none is there to mark.
    expect(calls).toEqual(["leagues.select.cache"]);
  });

  it("the footprint job treats a served-from-storage core as a failed job so the worker retries", async () => {
    wireFirstSyncPipeline();
    vi.mocked(getSleeperTradedPicksOrNull).mockResolvedValue(null);
    const { client } = makeFakeClient({ cacheRow: STALE_ROW });

    const result = await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);

    expect(result.ok).toBe(false);
    expect(getAllSleeperTransactions).not.toHaveBeenCalled();
  });

  it.each([
    ["a stored league", STALE_ROW],
    ["a league never stored", null],
  ])("an empty roster list for a league with teams is a failed request, for %s", async (_name, cacheRow) => {
    wireFirstSyncPipeline({ league: { total_rosters: 12 } });
    const { client, calls } = makeFakeClient({ cacheRow });

    const result = await pulseLeagueCore(client, SLEEPER_LEAGUE_ID);

    expect(calls).not.toContain("leagues.upsert");
    expect(calls).not.toContain("leagues.update.stamp");
    expect(result.ok ? result.syncFailed : result.error).toContain("rosters");
  });

  it("an empty roster list for a league with no teams is a real answer and still stamps complete", async () => {
    wireFirstSyncPipeline();
    const { client, calls } = makeFakeClient({ cacheRow: null });

    const result = await pulseLeagueCore(client, SLEEPER_LEAGUE_ID);

    expect(result.ok).toBe(true);
    expect(calls).toContain("leagues.update.stamp");
  });
});

describe("pulseLeagueCore: the league lookup", () => {
  it("a failed league request marks the stored league error with the failure wording, never not-found", async () => {
    wireFirstSyncPipeline();
    vi.mocked(lookupSleeperLeague).mockResolvedValue({ status: "failed" });
    const { client, leagueUpdates } = makeFakeClient({ cacheRow: STALE_ROW });

    const result = await pulseLeagueCore(client, SLEEPER_LEAGUE_ID);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("sleeper_failed");
    expect(leagueUpdates.some((u) => u.pulse_error === "Sleeper league fetch failed")).toBe(true);
    expect(leagueUpdates.some((u) => "sleeper_missing_since" in u)).toBe(false);
  });

  it("not found with no stored copy reports not_found so a page can render its not-found state", async () => {
    wireFirstSyncPipeline();
    vi.mocked(lookupSleeperLeague).mockResolvedValue({ status: "not_found" });
    const { client } = makeFakeClient({ cacheRow: null });

    const result = await pulseLeagueCore(client, SLEEPER_LEAGUE_ID);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("not_found");
  });
});

/* ---------------------------------------------------------------------- */
/* Roster changes                                                          */
/* ---------------------------------------------------------------------- */

describe("pulseLeagueCore: roster change detection", () => {
  const sleeperRoster = {
    roster_id: 1,
    owner_id: "u1",
    players: ["p1", "p2"],
    starters: ["p1"],
    reserve: [],
    taxi: [],
    settings: {},
  };

  // Redraft and chopped leagues hold no picks (LPI-T02), so the pick checks
  // below need a dynasty league.
  const DYNASTY = { league: { settings: { leg: 3, type: 2 } } };
  // Stored in the same format Sleeper returns, so only the rosters can differ.
  const STORED_LEAGUE = { ...STALE_ROW, metadata: fakeSleeperLeague(DYNASTY.league) };

  function storedMatching(overrides: Record<string, unknown> = {}) {
    // The fixture league season (2026), dynasty below, so its picks are planted.
    const year = 2026;
    const picks: Array<Record<string, number>> = [];
    for (const season of [year, year + 1, year + 2, year + 3]) {
      for (const round of [1, 2, 3, 4]) {
        picks.push({ season, round, original_roster_id: 1, current_roster_id: 1 });
      }
    }
    return {
      id: "r1",
      sleeper_roster_id: 1,
      player_ids: ["p2", "p1"],
      reserve_ids: [],
      taxi_ids: [],
      draft_pick_assets: picks,
      ...overrides,
    };
  }

  it("does not stamp rosters_changed_at when Sleeper returns what was stored", async () => {
    wireFirstSyncPipeline(DYNASTY);
    vi.mocked(getSleeperRostersOrNull).mockResolvedValue([sleeperRoster] as never);
    const { client, leagueUpdates } = makeFakeClient({
      cacheRow: STORED_LEAGUE,
      storedRosterRows: [storedMatching()],
    });

    const result = await pulseLeagueCore(client, SLEEPER_LEAGUE_ID);

    expect(leagueUpdates.some((u) => "rosters_changed_at" in u)).toBe(false);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rostersChangedAt).toBeNull();
  });

  it("stamps rosters_changed_at when a player moved, before the league reads fresh", async () => {
    wireFirstSyncPipeline(DYNASTY);
    vi.mocked(getSleeperRostersOrNull).mockResolvedValue([sleeperRoster] as never);
    const { client, leagueUpdates, calls } = makeFakeClient({
      cacheRow: STORED_LEAGUE,
      storedRosterRows: [storedMatching({ player_ids: ["p1", "p3"] })],
    });

    const result = await pulseLeagueCore(client, SLEEPER_LEAGUE_ID);

    const changed = leagueUpdates.find((u) => "rosters_changed_at" in u);
    expect(typeof changed?.rosters_changed_at).toBe("string");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rostersChangedAt).toBe(changed?.rosters_changed_at);
    expect(calls.indexOf("leagues.update.other")).toBeLessThan(calls.indexOf("leagues.update.stamp"));
  });

  it("stamps rosters_changed_at when a traded pick changed hands", async () => {
    wireFirstSyncPipeline(DYNASTY);
    vi.mocked(getSleeperRostersOrNull).mockResolvedValue([sleeperRoster] as never);
    const year = 2026;
    vi.mocked(getSleeperTradedPicksOrNull).mockResolvedValue([
      { season: String(year + 1), round: 1, roster_id: 1, previous_owner_id: 1, owner_id: 2 },
    ]);
    const { client, leagueUpdates } = makeFakeClient({
      cacheRow: STORED_LEAGUE,
      storedRosterRows: [storedMatching()],
    });

    await pulseLeagueCore(client, SLEEPER_LEAGUE_ID);

    expect(leagueUpdates.some((u) => "rosters_changed_at" in u)).toBe(true);
  });

  it.each([
    ["the rosters landed changed", { player_ids: ["p1", "p3"] }, { userUpsertError: "boom" }, true],
    ["the rosters landed unchanged", {}, { userUpsertError: "boom" }, false],
    ["the roster save itself failed", {}, { rosterUpsertError: "boom" }, true],
  ])("after a failed save, when %s, stamps the change: %#", async (_name, stored, errors, stamped) => {
    wireFirstSyncPipeline(DYNASTY);
    vi.mocked(getSleeperRostersOrNull).mockResolvedValue([sleeperRoster] as never);
    vi.mocked(getSleeperLeagueUsersOrNull).mockResolvedValue([
      { user_id: "u1", display_name: "A", avatar: null, is_owner: true, metadata: {} },
    ] as never);
    const { client, leagueUpdates } = makeFakeClient({
      cacheRow: STORED_LEAGUE,
      storedRosterRows: [storedMatching(stored)],
      ...errors,
    });

    const result = await pulseLeagueCore(client, SLEEPER_LEAGUE_ID);

    expect(result.ok && result.syncFailed).toMatch(/boom/);
    expect(leagueUpdates.some((u) => "rosters_changed_at" in u)).toBe(stamped);
    expect(leagueUpdates.at(-1)?.pulse_status).toBe("error");
  });
});

/* ---------------------------------------------------------------------- */
/* Frozen past seasons, unknown weeks, failed child writes (LPI-T02)       */
/* ---------------------------------------------------------------------- */

describe("frozen past seasons", () => {
  it("answers a frozen league from the stored copy with no Sleeper request, force included", async () => {
    wireFirstSyncPipeline();
    const { client, calls } = makeFakeClient({
      cacheRow: {
        id: LEAGUE_ROW_ID,
        sleeper_league_id: SLEEPER_LEAGUE_ID,
        season: 2024,
        last_pulsed_at: "2025-01-01T00:00:00.000Z",
        pulse_status: "complete",
        frozen_at: "2026-11-13T00:00:00.000Z",
      },
    });

    const result = await pulseLeagueCore(client, SLEEPER_LEAGUE_ID, { force: true });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cached).toBe(true);
    expect(lookupSleeperLeague).not.toHaveBeenCalled();
    expect(calls).not.toContain("leagues.update.syncing");
  });

  it("makes no request and writes nothing in the capture set of a frozen league", async () => {
    wireFirstSyncPipeline();
    const { client, calls } = makeFakeClient({
      captureRow: { status: "complete", playoff_week_start: 15, frozen_at: "2026-11-13T00:00:00.000Z" },
    });

    const result = await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: 2024 },
      { force: true, includeMatchups: true },
    );

    expect(result.complete).toBe(true);
    expect(getAllSleeperTransactions).not.toHaveBeenCalled();
    expect(syncLeagueMatchups).not.toHaveBeenCalled();
    expect(captureLeagueDraftSelections).not.toHaveBeenCalled();
    expect(calls).not.toContain("leagues.update.capture");
  });

  const storedWinners = [{ m: 1, r: 1, t1: 1, t2: 2, w: null, l: null, p: 1 }];
  it.each([
    ["does not freeze on a stored winners bracket", null, [], "failed", false],
    ["freezes on a winners bracket fetched now", storedWinners, null, "ok", true],
  ])("%s", async (_label, winners, losers, brackets, frozen) => {
    wireFirstSyncPipeline();
    vi.mocked(getSleeperWinnersBracket).mockResolvedValue(winners as never);
    vi.mocked(getSleeperLosersBracket).mockResolvedValue(losers as never);
    const { client, leagueUpdates } = makeFakeClient({
      captureRow: { status: "complete", playoff_week_start: 15, last_scored_leg: 17 },
      existingMetadata: { brackets: { winners: storedWinners } },
    });
    const result = await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: 2024 },
      { force: false, includeMatchups: false },
    );
    expect(result.brackets).toBe(brackets);
    expect(leagueUpdates.some((u) => "frozen_at" in u)).toBe(frozen);
  });

  it("runs a past season's last capture in full and freezes it when every stage lands", async () => {
    wireFirstSyncPipeline();
    const { client, leagueUpdates } = makeFakeClient({
      captureRow: { status: "complete", playoff_week_start: 15, last_scored_leg: 17 },
      // A stored resume point that the final capture must ignore.
      latestWeekRow: { week: 9 },
    });

    const result = await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: 2024 },
      { force: false, includeMatchups: false },
    );

    expect(result.complete).toBe(true);
    // Every transaction week from week 0, no empty-week stop.
    expect(getAllSleeperTransactions).toHaveBeenCalledWith(
      SLEEPER_LEAGUE_ID,
      18,
      Number.POSITIVE_INFINITY,
      0,
    );
    // The whole slate, forced, without asking Sleeper for the NFL week.
    expect(syncLeagueMatchups).toHaveBeenCalledWith(
      client,
      LEAGUE_ROW_ID,
      SLEEPER_LEAGUE_ID,
      2024,
      19,
      { force: true },
    );
    expect(getNflState).not.toHaveBeenCalled();
    // Every outstanding draft at once.
    expect(captureLeagueDraftSelections).toHaveBeenCalledWith(client, LEAGUE_ROW_ID, {
      maxDrafts: Number.POSITIVE_INFINITY,
    });
    expect(leagueUpdates.find((u) => "capture_completed_at" in u)?.frozen_at).toEqual(expect.any(String));
  });

  it.each([
    ["freezes a past league with no games, on the slate it was handed", slateResult(), true],
    ["does not freeze when the slate handed down missed a week", slateResult({ ok: false, failedWeeks: [3] }), false],
    ["does not freeze when there was no slate", null, false],
  ])("%s", async (_label, slate, frozen) => {
    wireFirstSyncPipeline();
    const { client, leagueUpdates } = makeFakeClient({
      captureRow: { status: "complete", playoff_week_start: 15, last_scored_leg: 17 },
      matchupRowCount: 0,
    });
    await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: 2024 },
      { force: false, includeMatchups: false, slate: Promise.resolve(slate) },
    );
    expect(syncLeagueMatchups).not.toHaveBeenCalled();
    expect(leagueUpdates.some((u) => "frozen_at" in u)).toBe(frozen);
  });

  it("leaves a past season unfrozen when a draft's picks were not saved", async () => {
    wireFirstSyncPipeline();
    vi.mocked(captureLeagueDraftSelections).mockResolvedValue({
      draftsConsidered: 1,
      draftsCaptured: 0,
      picksWritten: 0,
      fetchFailures: 0,
      saveFailures: 1,
    });
    const { client, leagueUpdates } = makeFakeClient({
      captureRow: { status: "complete", playoff_week_start: 15, last_scored_leg: 17 },
    });

    const result = await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: 2024 },
      { force: false, includeMatchups: false },
    );

    expect(result.draftSelections).toBe("failed");
    expect(result.complete).toBe(false);
    expect(leagueUpdates.find((u) => "capture_error" in u)?.capture_error).toContain(
      "draftSelections",
    );
    expect(leagueUpdates.some((u) => "capture_completed_at" in u)).toBe(false);
    expect(leagueUpdates.some((u) => "frozen_at" in u)).toBe(false);
  });

  it("leaves a past season unfrozen when a stage fails", async () => {
    wireFirstSyncPipeline();
    vi.mocked(getAllSleeperTransactions).mockRejectedValue(new Error("Sleeper did not answer"));
    const { client, leagueUpdates } = makeFakeClient({
      captureRow: { status: "complete", playoff_week_start: 15, last_scored_leg: 17 },
    });

    const result = await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: 2024 },
      { force: false, includeMatchups: false },
    );

    expect(result.complete).toBe(false);
    expect(leagueUpdates.some((u) => "frozen_at" in u)).toBe(false);
  });

  it.each([
    ["marks Power Pulse outdated when a finished score changed", [3], true],
    ["leaves the verdict alone when none did", [], false],
  ])("%s", async (_label, finalWeeksChanged, marked) => {
    wireFirstSyncPipeline();
    vi.mocked(syncLeagueMatchups).mockResolvedValue(slateResult({ finalWeeksChanged }));
    const { client } = makeFakeClient({ matchupRowCount: 10 });
    vi.mocked(markPowerPulseOutdated).mockClear();
    await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: 2024 },
      { force: false, includeMatchups: true },
    );
    expect(vi.mocked(markPowerPulseOutdated).mock.calls.length).toBe(marked ? 1 : 0);
  });

  it("does not freeze a current-season league", async () => {
    wireFirstSyncPipeline();
    const { client, leagueUpdates } = makeFakeClient({ matchupRowCount: 10 });

    await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: 2026 },
      { force: false, includeMatchups: false },
    );

    expect(leagueUpdates.some((u) => "frozen_at" in u)).toBe(false);
  });
});

describe("unknown NFL week", () => {
  it("fails the matchup stage instead of syncing against week 1", async () => {
    wireFirstSyncPipeline();
    vi.mocked(getNflState).mockResolvedValue(null);
    const { client } = makeFakeClient({ captureRow: { status: "in_season", playoff_week_start: 15 } });

    const result = await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: 2026 },
      { force: false, includeMatchups: true },
    );

    expect(result.matchups).toBe("failed");
    expect(result.complete).toBe(false);
    expect(syncLeagueMatchups).not.toHaveBeenCalled();
  });
});

describe("pulseLeagueCore: a failed child write", () => {
  it("marks the league error, not syncing, and serves the stored copy", async () => {
    wireFirstSyncPipeline();
    vi.mocked(getSleeperRostersOrNull).mockResolvedValue([
      { roster_id: 1, owner_id: "u1", players: [], starters: [], settings: {} },
    ] as never);
    const { client, leagueUpdates } = makeFakeClient({
      cacheRow: {
        id: LEAGUE_ROW_ID,
        sleeper_league_id: SLEEPER_LEAGUE_ID,
        season: 2026,
        last_pulsed_at: "2020-01-01T00:00:00.000Z",
        pulse_status: "complete",
        frozen_at: null,
      },
      rosterUpsertError: "deadlock detected",
    });

    const result = await pulseLeagueCore(client, SLEEPER_LEAGUE_ID);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cached).toBe(true);
    expect(result.syncFailed).toMatch(/deadlock detected/);
    const last = leagueUpdates[leagueUpdates.length - 1];
    expect(last.pulse_status).toBe("error");
    expect(leagueUpdates.some((u) => u.pulse_status === "complete")).toBe(false);
  });

  it("fails a first sync outright when there is no stored copy", async () => {
    wireFirstSyncPipeline();
    vi.mocked(getSleeperRostersOrNull).mockResolvedValue([
      { roster_id: 1, owner_id: "u1", players: [], starters: [], settings: {} },
    ] as never);
    const { client } = makeFakeClient({ cacheRow: null, rosterUpsertError: "boom" });

    const result = await pulseLeagueCore(client, SLEEPER_LEAGUE_ID);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("error");
  });
});

/* ---------------------------------------------------------------------- */
/* A finished league is not synced again on view                          */
/* ---------------------------------------------------------------------- */

describe("pulseLeagueCore: a finished league", () => {
  const TWO_DAYS_AGO = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const LATER = new Date(Date.parse(TWO_DAYS_AGO) + 60_000).toISOString();
  const SETTLED_ROW = {
    ...STALE_ROW,
    season: Number(currentNflSeason()),
    status: "complete",
    last_pulsed_at: TWO_DAYS_AGO,
    capture_completed_at: LATER,
    frozen_at: null,
    // Differs from the synced value, so the format check stops before
    // deriveLeagueFormat, which the format mock does not provide.
    format_config_id: "old-format",
  };

  async function view(
    cacheRow: Record<string, unknown> | null,
    options: { force?: boolean; resyncSettled?: boolean } = {},
  ) {
    wireFirstSyncPipeline();
    const { client, calls } = makeFakeClient({ cacheRow });
    const result = await pulseLeagueCore(client, SLEEPER_LEAGUE_ID, options);
    return { result, calls };
  }

  it("answers a settled league two days old from storage, with no Sleeper request and no write", async () => {
    const { result, calls } = await view(SETTLED_ROW);

    expect(result.ok && result.cached).toBe(true);
    expect(lookupSleeperLeague).not.toHaveBeenCalled();
    expect(getSleeperRostersOrNull).not.toHaveBeenCalled();
    expect(calls).toEqual(["leagues.select.cache"]);
  });

  it.each([
    ["force", SETTLED_ROW, { force: true }],
    ["resyncSettled", SETTLED_ROW, { resyncSettled: true }],
    ["a sync that ended in an error", { ...SETTLED_ROW, pulse_status: "error" }, {}],
    ["an interrupted sync", { ...SETTLED_ROW, pulse_status: "syncing" }, {}],
    ["a capture that never landed", { ...SETTLED_ROW, capture_completed_at: null }, {}],
    ["a capture older than the last sync", { ...SETTLED_ROW, last_pulsed_at: LATER, capture_completed_at: TWO_DAYS_AGO }, {}],
    ["a league never stored", null, {}],
    ["a past season not yet frozen", { ...SETTLED_ROW, season: Number(currentNflSeason()) - 1 }, {}],
    ["a stale in-season league", { ...SETTLED_ROW, status: "in_season" }, {}],
  ])("still syncs for %s", async (_label, row, options) => {
    await view(row, options);
    expect(lookupSleeperLeague).toHaveBeenCalledTimes(1);
  });

  it("keeps the 60 minute cache for a caller that passes resyncSettled", async () => {
    const now = new Date().toISOString();
    await view(
      { ...SETTLED_ROW, last_pulsed_at: now, capture_completed_at: now },
      { resyncSettled: true },
    );
    expect(lookupSleeperLeague).not.toHaveBeenCalled();
  });

  it("isLeagueSettled says no for a missing row or an unreadable stamp", () => {
    expect(isLeagueSettled(null)).toBe(false);
    expect(isLeagueSettled(SETTLED_ROW)).toBe(true);
    expect(isLeagueSettled({ ...SETTLED_ROW, capture_completed_at: "not a date" })).toBe(false);
  });
});

/* ---------------------------------------------------------------------- */
/* The capture stamp waits for a finished league to settle                */
/* ---------------------------------------------------------------------- */

describe("captureLeagueRawData: a finished league still settling", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const lastGame = (daysAgo: number) => [
    { week: 17, kickoff_at: new Date(Date.now() - daysAgo * DAY).toISOString() },
  ];

  async function capture(opts: Parameters<typeof makeFakeClient>[0]) {
    wireFirstSyncPipeline();
    const { client, leagueUpdates } = makeFakeClient({
      captureRow: { status: "complete", playoff_week_start: 15, last_scored_leg: 17 },
      matchupRowCount: 12,
      ...opts,
    });
    const result = await captureLeagueRawData(
      client,
      {
        leagueRowId: LEAGUE_ROW_ID,
        sleeperLeagueId: SLEEPER_LEAGUE_ID,
        season: Number(currentNflSeason()),
      },
      { force: false, includeMatchups: false },
    );
    const update = leagueUpdates.find((u) => "capture_error" in u);
    expect(result.complete).toBe(true);
    expect(update?.capture_error).toBeNull();
    return update;
  }

  it("holds the stamp back while a finished week could not be rechecked", async () => {
    wireFirstSyncPipeline();
    vi.mocked(syncLeagueMatchups).mockResolvedValue({
      ok: true,
      weeksFetched: [],
      rowsWritten: 0,
      failedWeeks: [],
      noScheduleYet: false,
      recheckFailedWeeks: [3],
      finalWeeksChanged: [],
    });
    const { client, leagueUpdates } = makeFakeClient({
      captureRow: { status: "complete", playoff_week_start: 15, last_scored_leg: 17 },
      kickoffRows: lastGame(4),
    });
    const result = await captureLeagueRawData(
      client,
      {
        leagueRowId: LEAGUE_ROW_ID,
        sleeperLeagueId: SLEEPER_LEAGUE_ID,
        season: Number(currentNflSeason()),
      },
      { force: false, includeMatchups: true },
    );
    expect(result.complete).toBe(true);
    const update = leagueUpdates.find((u) => "capture_error" in u);
    expect(update).toBeDefined();
    expect(update).not.toHaveProperty("capture_completed_at");
  });

  it("stamps once every played week is final and the last game is three days old", async () => {
    const update = await capture({ kickoffRows: lastGame(4) });
    expect(update?.capture_completed_at).toEqual(expect.any(String));
  });

  it.each([
    ["the last game is a day old", { kickoffRows: lastGame(1) }],
    ["no kickoff is held for the last week", { kickoffRows: [] }],
    [
      "the last week is not final",
      { kickoffRows: lastGame(4), openMatchupRows: [{ week: 17, points: 80 }] },
    ],
  ])("holds the stamp back while %s", async (_label, opts) => {
    const update = await capture(opts);
    expect(update).toBeDefined();
    expect(update).not.toHaveProperty("capture_completed_at");
  });
});

describe("captureLeagueRawData: the slate the derived pass synced", () => {
  async function capture(slate: LeagueSlateSync | null, status: string) {
    wireFirstSyncPipeline();
    const { client, leagueUpdates } = makeFakeClient({
      captureRow: { status, playoff_week_start: 15, last_scored_leg: 17 },
      matchupRowCount: 12,
      kickoffRows: [{ week: 17, kickoff_at: new Date(Date.now() - 4 * 86_400_000).toISOString() }],
    });
    const result = await captureLeagueRawData(
      client,
      {
        leagueRowId: LEAGUE_ROW_ID,
        sleeperLeagueId: SLEEPER_LEAGUE_ID,
        season: Number(currentNflSeason()),
      },
      { force: false, includeMatchups: false, slate: Promise.resolve(slate) },
    );
    expect(syncLeagueMatchups).not.toHaveBeenCalled();
    return { result, update: leagueUpdates.find((u) => "capture_error" in u) };
  }

  it.each([
    ["a week did not answer", slateResult({ ok: false, failedWeeks: [3] })],
    ["the sync failed outright", slateResult({ ok: false, currentWeek: null })],
  ])("never stamps the capture complete when %s", async (_label, slate) => {
    const { result, update } = await capture(slate, "complete");
    expect(result.matchups).toBe("failed");
    expect(update?.capture_error).toBe("incomplete: matchups");
    expect(update).not.toHaveProperty("capture_completed_at");
  });

  it.each([
    ["an answered, empty schedule", slateResult({ noScheduleYet: true }), "incomplete: schedule", false],
    ["a failed request", slateResult({ ok: false, failedWeeks: [1] }), "incomplete: matchups", true],
  ])("records %s apart", async (_label, slate, error, missing) => {
    wireFirstSyncPipeline();
    const { client, leagueUpdates } = makeFakeClient({
      captureRow: { status: "pre_draft", playoff_week_start: 15 },
      matchupRowCount: 0,
    });
    await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: Number(currentNflSeason()) },
      { force: false, includeMatchups: false, slate: Promise.resolve(slate) },
    );
    const update = leagueUpdates.find((u) => "capture_error" in u);
    expect(update?.capture_error).toBe(error);
    expect(update).not.toHaveProperty("capture_completed_at");
    expect(
      scoresAreMissing({
        last_pulsed_at: new Date().toISOString(),
        capture_completed_at: null,
        frozen_at: null,
        capture_error: String(update?.capture_error),
      }),
    ).toBe(missing);
  });

  it("holds a complete league's stamp while a finished week could not be rechecked", async () => {
    const { result, update } = await capture(slateResult({ recheckFailedWeeks: [3] }), "complete");
    expect(result.complete).toBe(true);
    expect(update).not.toHaveProperty("capture_completed_at");
  });

  it("stamps a capture whose slate landed", async () => {
    const { update } = await capture(slateResult(), "complete");
    expect(update?.capture_completed_at).toEqual(expect.any(String));
  });
});

describe("the transaction walk's start", () => {
  it.each([
    ["three weeks before the newest stored week", { week: 6 }, false, 3],
    ["week 0 early in a season", { week: 2 }, false, 0],
    ["week 0 with nothing stored", null, false, 0],
    ["week 0 on force", { week: 6 }, true, 0],
  ])("is %s", async (_label, latestWeekRow, force, fromWeek) => {
    wireFirstSyncPipeline();
    const { client } = makeFakeClient({ latestWeekRow, captureRow: { status: "in_season" } });
    await captureLeagueRawData(
      client,
      {
        leagueRowId: LEAGUE_ROW_ID,
        sleeperLeagueId: SLEEPER_LEAGUE_ID,
        season: Number(currentNflSeason()),
      },
      { force, includeMatchups: false },
    );
    expect(vi.mocked(getAllSleeperTransactions).mock.calls[0]?.[3]).toBe(fromWeek);
  });
});

describe("stored member rows", () => {
  it("carry no mascot lines and keep the rest of the member object", async () => {
    wireFirstSyncPipeline();
    vi.mocked(getSleeperRostersOrNull).mockResolvedValue([
      { roster_id: 1, owner_id: "u1", players: [], starters: [], settings: {} },
    ] as never);
    vi.mocked(getSleeperLeagueUsersOrNull).mockResolvedValue([
      {
        user_id: "u1",
        display_name: "One",
        metadata: { team_name: "Aardvarks", mascot_message_leg_2: "take that" },
      },
    ] as never);
    const { client, userUpserts } = makeFakeClient({ cacheRow: null });

    await pulseLeagueCore(client, SLEEPER_LEAGUE_ID);

    expect(userUpserts).toHaveLength(1);
    expect(userUpserts[0].team_name).toBe("Aardvarks");
    expect((userUpserts[0].metadata as { metadata: unknown }).metadata).toEqual({
      team_name: "Aardvarks",
    });
  });
});

describe("stored playoff brackets survive a sync", () => {
  const winners = [{ m: 1, r: 1, t1: 1, t2: 2, w: 1, l: 2, p: 1 }];
  const staleRow = (brackets: Record<string, unknown>) => ({
    id: LEAGUE_ROW_ID,
    season: 2026,
    last_pulsed_at: "2020-01-01T00:00:00.000Z",
    pulse_status: "complete",
    metadata: { brackets },
  });

  it.each([
    ["the playoffs are under way", { playoff_week_start: 15, leg: 15 }, "in_season", true],
    ["the league is complete", { playoff_week_start: 15, leg: 1 }, "complete", true],
    ["the playoffs were turned off", { playoff_week_start: 0, leg: 16 }, "complete", false],
    ["the playoffs were moved later", { playoff_week_start: 16, leg: 15 }, "in_season", false],
  ])("in the league row the core writes when %s", async (_label, settings, status, kept) => {
    wireFirstSyncPipeline({ league: { settings, status } });
    const { client, leagueUpserts } = makeFakeClient({ cacheRow: staleRow({ winners }) });
    await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);
    expect((leagueUpserts[0].metadata as Record<string, unknown>).brackets).toEqual(
      kept ? { winners } : undefined,
    );
  });

  it("and the row the core writes carries no league chat", async () => {
    wireFirstSyncPipeline({
      league: { last_message_text_map: { en: "hi" }, last_author_id: "7" },
    });
    const { client, leagueUpserts } = makeFakeClient({ cacheRow: null });
    await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);
    const metadata = leagueUpserts[0].metadata as Record<string, unknown>;
    expect(Object.keys(metadata).filter((k) => /^last_(message|author)/.test(k))).toEqual([]);
    expect(metadata.league_id).toBeDefined();
  });

  it("and the bracket merge writes no league chat back", async () => {
    wireFirstSyncPipeline();
    vi.mocked(getSleeperWinnersBracket).mockResolvedValue(winners as never);
    const { client, leagueUpdates } = makeFakeClient({
      cacheRow: null,
      existingMetadata: { last_author_id: "7", settings: { leg: 15 } },
    });
    await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);
    const merged = leagueUpdates.filter((u) => "metadata" in u);
    expect(merged).toHaveLength(1);
    expect(merged[0].metadata).toHaveProperty("brackets");
    expect(merged[0].metadata).not.toHaveProperty("last_author_id");
  });

  it.each([
    ["only the losers bracket answered and no winners bracket is stored", null, [], {}, false],
    ["the winners bracket answered and the losers did not", winners, null, {}, true],
    ["both requests failed and a winners bracket is stored", null, null, { winners }, true],
  ])("when %s", async (_label, fetchedWinners, fetchedLosers, stored, ok) => {
    wireFirstSyncPipeline();
    vi.mocked(getSleeperWinnersBracket).mockResolvedValue(fetchedWinners as never);
    vi.mocked(getSleeperLosersBracket).mockResolvedValue(fetchedLosers as never);
    const { client } = makeFakeClient({
      cacheRow: null,
      existingMetadata: { brackets: stored },
    });
    const result = await pulseLeagueFootprint(client, SLEEPER_LEAGUE_ID);
    expect(result.ok).toBe(ok);
  });
});

describe("pulseLeagueDerived: a capture still owed from an earlier sync", () => {
  const owedRow = {
    last_pulsed_at: "2026-10-01T00:00:00.000Z",
    capture_completed_at: null,
    capture_attempted_at: null,
    frozen_at: null,
  };

  /** The rankings freshness gate reads one row; a fresh one skips the recompute. */
  function withFreshRankings(client: ReturnType<typeof makeFakeClient>["client"]) {
    const inner = client as unknown as { from: (table: string) => unknown };
    const from = inner.from;
    const chain: Record<string, unknown> = {};
    for (const name of ["select", "eq", "order", "limit"]) chain[name] = () => chain;
    chain.maybeSingle = async () => ({ data: { generated_at: new Date().toISOString() }, error: null });
    inner.from = (table) => (table === "league_power_rankings_cache" ? chain : from(table));
    return client;
  }

  it("takes the capture set even though this caller synced nothing", async () => {
    const { client, leagueUpdates } = makeFakeClient({ cacheRow: owedRow });
    await pulseLeagueDerived(withFreshRankings(client), LEAGUE_ROW_ID, { includePositionalWar: false });
    expect(leagueUpdates.some((u) => "capture_attempted_at" in u)).toBe(true);
  });

  it("leaves it alone inside the retry gap", async () => {
    const { client, leagueUpdates } = makeFakeClient({
      cacheRow: { ...owedRow, capture_attempted_at: new Date().toISOString() },
    });
    await pulseLeagueDerived(withFreshRankings(client), `${LEAGUE_ROW_ID}-gap`, {
      includePositionalWar: false,
    });
    expect(leagueUpdates.some((u) => "capture_attempted_at" in u)).toBe(false);
  });
});

describe("captureLeagueRawData: a played week still missing", () => {
  it("fails the matchup stage for a league still playing", async () => {
    wireFirstSyncPipeline();
    const { client, leagueUpdates } = makeFakeClient({
      matchupRowCount: 10,
      captureRow: { status: "in_season", last_scored_leg: 2 },
      seasonMatchupRows: [{ week: 1, points: 90, is_final: true }],
    });
    const result = await captureLeagueRawData(
      client,
      { leagueRowId: LEAGUE_ROW_ID, sleeperLeagueId: SLEEPER_LEAGUE_ID, season: 2026 },
      { force: false, includeMatchups: false },
    );
    expect(result.matchups).toBe("failed");
    expect(leagueUpdates.some((u) => "capture_completed_at" in u)).toBe(false);
  });
});
