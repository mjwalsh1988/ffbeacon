/**
 * Coverage for E8 (Power Pulse observability parity): the return-shape
 * classifier, the backoff and its bypasses, and the write ordering.
 *
 * The dependencies calculateLeaguePowerPulse calls (Sleeper, roster/player/
 * projection loads, the model itself) are mocked so a test can drive one
 * specific branch of the pipeline without assembling a full league. The
 * `leagues` and `league_power_pulse_cache` tables are the two the code under
 * test talks to directly, so those are a small hand-built stub that also
 * records call order, matching the pattern in lib/power-pulse/load.test.ts
 * and lib/league-power-rankings.test.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sleeper", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/sleeper")>();
  return { ...actual, getNflState: vi.fn(), getSleeperMatchups: vi.fn() };
});

vi.mock("@/lib/league-matchups", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/league-matchups")>();
  return { ...actual, syncLeagueMatchups: vi.fn() };
});

vi.mock("@/lib/power-pulse/load", () => ({
  loadLeague: vi.fn(),
  loadAliveRosterIds: vi.fn(),
  loadRosters: vi.fn(),
  loadPlayers: vi.fn(),
  loadProjections: vi.fn(),
  loadAccuracy: vi.fn(),
  loadDefenseSplits: vi.fn(),
  loadSchedule: vi.fn(),
  loadCompletedResults: vi.fn(),
  // Before kickoff, and no projection sync on record: both resolve null.
  loadLiveWeek: vi.fn(async () => null),
  loadProjectionStamp: vi.fn(async () => null),
}));

vi.mock("@/lib/power-pulse/live-window", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/power-pulse/live-window")>()),
  loadWeekKickoffs: vi.fn(async () => []),
}));

vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: vi.fn(),
}));

vi.mock("@/lib/power-pulse/engine", () => ({
  computePowerPulse: vi.fn(),
}));

import {
  classifyPowerPulseResult,
  leagueResultFingerprint,
  powerPulseCacheModelVersion,
  powerPulseIsStale,
  markPowerPulseOutdated,
  powerPulseRowAgedOut,
  refreshPowerPulse,
  calculateLeaguePowerPulse,
  POWER_PULSE_RETRY_MS,
  type PowerPulseResult,
} from "./league-power-pulse";
import { getNflState, getSleeperMatchups } from "@/lib/sleeper";
import { syncLeagueMatchups } from "@/lib/league-matchups";
import {
  loadLeague,
  loadRosters,
  loadPlayers,
  loadProjections,
  loadAccuracy,
  loadDefenseSplits,
  loadSchedule,
  loadCompletedResults,
} from "@/lib/power-pulse/load";
import { loadWeekKickoffs } from "@/lib/power-pulse/live-window";
import { loadPowerPulseSettings } from "@/lib/power-pulse/settings";
import { computePowerPulse } from "@/lib/power-pulse/engine";
import type { PowerPulseTeamResult } from "@/lib/power-pulse/engine";

/* ---------------------------------------------------------------------- */
/* Fixtures                                                                */
/* ---------------------------------------------------------------------- */

const LEAGUE_ROW_ID = "league-row-1";

function fakeLeague(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: LEAGUE_ROW_ID,
    sleeperLeagueId: "sleeper-1",
    name: "Test League",
    season: 2026,
    status: "in_season",
    rosterPositions: [],
    scoringSettings: {},
    playoffTeams: 12,
    playoffWeekStart: 15,
    playoffRoundType: 0,
    medianMatch: false,
    chopped: false,
    ...overrides,
  };
}

function fakeTeam(
  overrides: Partial<PowerPulseTeamResult> = {},
): PowerPulseTeamResult {
  return {
    rosterRowId: "roster-1",
    sleeperRosterId: 1,
    teamName: "Team One",
    powerPulse: 80,
    pulseRank: 1,
    scorePoints: 80,
    scorePointsRank: 1,
    scoreSchedule: 50,
    scoreScheduleRank: 1,
    scoreDepth: 50,
    scoreDepthRank: 1,
    scoreForm: 50,
    scoreFormRank: 1,
    expectedPointsPerWeek: 110,
    expectedPointsStdev: 12,
    expectedWins: 8,
    projectedWins: 8,
    projectedLosses: 5,
    projectedTies: 0,
    playoffOdds: 0.6,
    byeOdds: 0.1,
    titleOdds: 0.15,
    lastPlaceOdds: 0.02,
    sosPoints: 100,
    sosRank: 5,
    lineupEfficiency: 0.9,
    lineupEfficiencyRank: 2,
    lineupPointsLost: 3.2,
    reliabilityScore: 0.7,
    reliabilityRank: 3,
    weekly: [],
    drivers: [],
    components: {
      positionPoints: {},
      positionRanks: {},
      starters: [],
      depthDropoffPct: 0,
      unfilledSlotRate: 0,
    },
    ...overrides,
  } as PowerPulseTeamResult;
}

/**
 * Minimal stand-in for the two tables refreshPowerPulse/calculateLeaguePowerPulse
 * touch directly. Records every operation in `calls`, in the order it happened,
 * so write-ordering assertions (E8-4) do not depend on inspecting timestamps.
 */
function makeFakeClient(
  opts: {
    leaguesRow?: Record<string, unknown> | null;
    cacheRow?: Record<string, unknown> | null;
    matchupRows?: Array<Record<string, unknown>>;
    kickoffRows?: Array<{ week: number; kickoff_at: string }>;
  } = {},
) {
  const calls: string[] = [];
  const matchups = (opts.matchupRows ?? []).map((row) => ({ ...row }));

  // Applies eq and lte to the stored rows, and an upsert replaces a week's row.
  const matchupBuilder = () => {
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => {
        if (column === "is_final") filters.push((row) => row.is_final === value);
        return builder;
      },
      lte: (column: string, value: number) => {
        filters.push((row) => Number(row[column]) <= value);
        return builder;
      },
      upsert: async (rows: Array<Record<string, unknown>>) => {
        for (const next of rows) {
          const at = matchups.findIndex(
            (row) => row.week === next.week && row.sleeper_roster_id === next.sleeper_roster_id,
          );
          if (at >= 0) matchups[at] = next;
          else matchups.push(next);
        }
        return { error: null };
      },
      then: (resolve: (value: { data: unknown; error: null }) => unknown) =>
        Promise.resolve({
          data: matchups.filter((row) => filters.every((keep) => keep(row))),
          error: null,
        }).then(resolve),
    };
    return builder;
  };
  const leagueUpdates: Array<Record<string, unknown>> = [];

  const leaguesBuilder = () => {
    const builder = {
      select: () => builder,
      eq: () => builder,
      maybeSingle: () =>
        Promise.resolve({ data: opts.leaguesRow ?? null, error: null }),
      update: (payload: Record<string, unknown>) => {
        calls.push(`leagues.update:${Object.keys(payload).sort().join(",")}`);
        leagueUpdates.push(payload);
        return {
          eq: () => Promise.resolve({ error: null }),
        };
      },
    };
    return builder;
  };

  const cacheBuilder = () => {
    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: () => builder,
      order: () => builder,
      limit: () => builder,
      maybeSingle: () =>
        Promise.resolve({ data: opts.cacheRow ?? null, error: null }),
      upsert: () => {
        calls.push("cache.upsert");
        return Promise.resolve({ error: null });
      },
      // Two different deletes reach this builder. clearCache awaits
      // delete().eq().eq(); the post-upsert prune chains .not() on the end to
      // drop rows for rosters the run did not score. So the second eq has to
      // be both awaitable and chainable, which is what the real PostgREST
      // builder is.
      delete: () => {
        const afterEqs = {
          not: () => {
            calls.push("cache.prune");
            return Promise.resolve({ error: null });
          },
          then: (resolve: (value: { error: null }) => unknown) => {
            calls.push("cache.delete");
            return Promise.resolve({ error: null }).then(resolve);
          },
        };
        return { eq: () => ({ eq: () => afterEqs }) };
      },
    };
    return builder;
  };

  const client = {
    from: (table: string) => {
      if (table === "leagues") return leaguesBuilder();
      if (table === "league_power_pulse_cache") return cacheBuilder();
      if (table === "league_matchups") return matchupBuilder();
      // The matchup sync's recheck reads: no season points, no scoring change.
      if (table === "rosters") {
        return { select: () => ({ eq: async () => ({ data: [], error: null }) }) };
      }
      if (table === "league_activity") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          order: () => chain,
          limit: () => chain,
          maybeSingle: async () => ({ data: null, error: null }),
        };
        return chain;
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

  return { client: client as never, calls, leagueUpdates, matchups };
}

/** Configure the mocked pipeline to reach a clean 'ok' result. */
function wireOkPipeline() {
  vi.mocked(loadLeague).mockResolvedValue(fakeLeague() as never);
  vi.mocked(getNflState).mockResolvedValue({
    week: 5,
    season_type: "regular",
    season: "2026",
  } as never);
  vi.mocked(loadPowerPulseSettings).mockResolvedValue({
    modelVersion: "v1",
  } as never);
  vi.mocked(syncLeagueMatchups).mockResolvedValue({
    ok: true,
    weeksFetched: [5],
    rowsWritten: 2,
    failedWeeks: [],
    noScheduleYet: false,
  } as never);
  vi.mocked(loadRosters).mockResolvedValue([
    { id: "roster-1", playerSleeperIds: ["111"] } as never,
  ]);
  vi.mocked(loadPlayers).mockResolvedValue(
    new Map([["111", { playerId: "p1" } as never]]),
  );
  vi.mocked(loadProjections).mockResolvedValue([{ playerId: "p1" } as never]);
  vi.mocked(loadAccuracy).mockResolvedValue(new Map());
  vi.mocked(loadDefenseSplits).mockResolvedValue(new Map());
  vi.mocked(loadSchedule).mockResolvedValue({
    weeks: [{ week: 5, isFinal: false } as never],
    setLineups: new Map(),
  } as never);
  vi.mocked(loadCompletedResults).mockResolvedValue(new Map());
  vi.mocked(computePowerPulse).mockReturnValue([fakeTeam()]);
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

/* ---------------------------------------------------------------------- */
/* E8-1: the nine return shapes classify correctly                        */
/* ---------------------------------------------------------------------- */

describe("classifyPowerPulseResult", () => {
  const cases: Array<
    [string, PowerPulseResult, "ok" | "skipped" | "settled" | "error"]
  > = [
    [
      "ok, no skipped reason",
      { ok: true, teams: 10, season: 2026, currentWeek: 5 },
      "ok",
    ],
    [
      "incomplete schedule fetch",
      {
        ok: true,
        teams: 0,
        season: 2026,
        currentWeek: 5,
        skipped: "incomplete schedule fetch (weeks 5, 6 did not answer)",
      },
      "skipped",
    ],
    [
      "no rosters",
      {
        ok: true,
        teams: 0,
        season: 2026,
        currentWeek: 5,
        skipped: "no rosters",
      },
      "skipped",
    ],
    [
      "no teams scored",
      {
        ok: true,
        teams: 0,
        season: 2026,
        currentWeek: 5,
        skipped: "no teams scored",
      },
      "skipped",
    ],
    [
      "no scorable starting slots",
      {
        ok: true,
        teams: 0,
        season: 2026,
        currentWeek: 5,
        skipped: "no scorable starting slots",
      },
      "skipped",
    ],
    [
      "no weekly projections stored",
      {
        ok: true,
        teams: 0,
        season: 2026,
        currentWeek: 5,
        skipped: "no weekly projections stored for 2026 from week 5",
      },
      "skipped",
    ],
    [
      "no published schedule",
      {
        ok: true,
        teams: 0,
        season: 2026,
        currentWeek: 1,
        skipped: "no published schedule",
      },
      "settled",
    ],
    [
      "draft pending with empty rosters",
      {
        ok: true,
        teams: 0,
        season: 2026,
        currentWeek: 1,
        skipped: "draft pending with empty rosters",
      },
      "settled",
    ],
    [
      "no regular season games remaining",
      {
        ok: true,
        teams: 0,
        season: 2026,
        currentWeek: 17,
        skipped: "no regular season games remaining from week 17",
      },
      "settled",
    ],
    [
      // A chopped league down to its last survivor. Settled, not skipped: it
      // is a statement about the league rather than a fetch that may come good
      // in fifteen minutes, and retrying it hourly forever would be the same
      // mistake the other settled reasons exist to avoid.
      "chopped league with nothing left to decide",
      {
        ok: true,
        teams: 0,
        season: 2026,
        currentWeek: 12,
        skipped: "chopped league has no weeks left to decide from week 12",
      },
      "settled",
    ],
    [
      // The title game is played and the rows hold the result. Nothing will
      // change it, so it waits for the week to move rather than a timer.
      "season complete, final result kept",
      {
        ok: true,
        teams: 12,
        season: 2026,
        currentWeek: 18,
        skipped: "season complete, final result kept",
      },
      "settled",
    ],
    [
      "ok: false",
      { ok: false, error: "power pulse upsert failed: boom" },
      "error",
    ],
  ];

  for (const [label, result, expected] of cases) {
    it(`maps "${label}" to '${expected}'`, () => {
      expect(classifyPowerPulseResult(result).status).toBe(expected);
    });
  }

  it("degrades an unrecognized skipped reason to 'skipped' rather than 'settled'", () => {
    const result: PowerPulseResult = {
      ok: true,
      teams: 0,
      season: 2026,
      currentWeek: 5,
      skipped: "some brand new reason nobody classified yet",
    };
    expect(classifyPowerPulseResult(result).status).toBe("skipped");
  });

  it("carries the error message through as detail for 'error'", () => {
    const result: PowerPulseResult = { ok: false, error: "connection refused" };
    expect(classifyPowerPulseResult(result).detail).toBe("connection refused");
  });
});

/* ---------------------------------------------------------------------- */
/* Early return in powerPulseIsStale                                      */
/* ---------------------------------------------------------------------- */

describe("powerPulseIsStale backoff early return", () => {
  it("returns false for a backed-off 'skipped' league without calling getCurrentWeek or touching the cache table", async () => {
    const { client } = makeFakeClient({
      leaguesRow: {
        last_pulsed_at: null,
        power_pulse_status: "skipped",
        power_pulse_detail: "no rosters",
        power_pulse_attempted_at: new Date().toISOString(),
      },
    });
    const getCurrentWeek = vi.fn();

    // A client whose league_power_pulse_cache table throws if touched, so the
    // "before its existing queries" claim is falsifiable, not just described.
    const guardedClient = {
      from: (table: string) => {
        if (table === "league_power_pulse_cache") {
          throw new Error("cache table should not be queried when backed off");
        }
        return (client as { from: (t: string) => unknown }).from(table);
      },
    } as never;

    const stale = await powerPulseIsStale(
      guardedClient,
      LEAGUE_ROW_ID,
      2026,
      15,
      getCurrentWeek,
      async () => "v1",
    );

    expect(stale).toBe(false);
    expect(getCurrentWeek).not.toHaveBeenCalled();
  });

  it("returns true (not backed off) for a null status, a normal first attempt", async () => {
    const { client } = makeFakeClient({
      leaguesRow: {
        last_pulsed_at: null,
        power_pulse_status: null,
        power_pulse_detail: null,
        power_pulse_attempted_at: null,
      },
      cacheRow: null,
    });
    const getCurrentWeek = vi.fn().mockResolvedValue(5);

    const stale = await powerPulseIsStale(
      client,
      LEAGUE_ROW_ID,
      2026,
      15,
      getCurrentWeek,
      async () => "v1",
    );
    expect(stale).toBe(true);
  });
});

describe("powerPulseIsStale for a finished league", () => {
  const settledInWeek17 = (status: string) => ({
    status,
    last_pulsed_at: null,
    power_pulse_status: "settled",
    power_pulse_detail: "no remaining games [settled season=2026 week=17 playoffStart=15]",
    power_pulse_attempted_at: null,
    last_scored_leg: 17,
  });

  const week = (n: number, points: number, isFinal: boolean) => ({
    week: n,
    sleeper_roster_id: 1,
    points,
    is_final: isFinal,
  });
  // Weeks 1 to 16 final, week 17 caught mid-play, week 18 past the league's end.
  const unfinishedWeek17 = [
    ...Array.from({ length: 16 }, (_, i) => week(i + 1, 100, true)),
    week(17, 50, false),
    week(18, 0, false),
  ];

  it.each([
    ["every played week is final", [week(16, 100, true), week(17, 100, true), week(18, 12, false)]],
    [
      "only an old week that never scored is open, asked for after its games",
      [{ ...week(9, 0, false), synced_at: "2026-11-20T12:00:00Z" }, week(17, 100, true)],
    ],
  ])("keeps a settled verdict when %s, without asking for the week", async (_label, rows) => {
    const { client } = makeFakeClient({
      leaguesRow: settledInWeek17("complete"),
      matchupRows: rows,
      kickoffRows: [{ week: 9, kickoff_at: "2026-11-10T01:15:00Z" }],
    });
    const getCurrentWeek = vi.fn().mockResolvedValue(18);

    const stale = await powerPulseIsStale(
      client,
      LEAGUE_ROW_ID,
      2026,
      15,
      getCurrentWeek,
      async () => "v1",
    );
    expect(stale).toBe(false);
    expect(getCurrentWeek).not.toHaveBeenCalled();
  });

  it.each([
    ["was caught mid-play", unfinishedWeek17],
    ["was stored before its games began", [week(17, 0, false)]],
  ])("rechecks when the last played week %s and the NFL week moves on", async (_label, rows) => {
    const { client } = makeFakeClient({
      leaguesRow: settledInWeek17("complete"),
      matchupRows: rows,
    });

    const stale = await powerPulseIsStale(
      client,
      LEAGUE_ROW_ID,
      2026,
      15,
      vi.fn().mockResolvedValue(18),
      async () => "v1",
    );
    expect(stale).toBe(true);
  });

  it("stores week 17 as final once the NFL week reaches 18, then keeps the verdict", async () => {
    const actual = await vi.importActual<typeof import("@/lib/league-matchups")>(
      "@/lib/league-matchups",
    );
    wireOkPipeline();
    vi.mocked(syncLeagueMatchups).mockImplementation(actual.syncLeagueMatchups);
    vi.mocked(getNflState).mockResolvedValue({
      week: 18,
      season_type: "regular",
      season: "2026",
    } as never);
    vi.mocked(getSleeperMatchups).mockImplementation(async (_id, n) => [
      { roster_id: 1, matchup_id: 1, points: n === 17 ? 120 : 0 } as never,
    ]);
    const { client, matchups } = makeFakeClient({
      leaguesRow: settledInWeek17("complete"),
      matchupRows: unfinishedWeek17,
    });

    await refreshPowerPulse(client, LEAGUE_ROW_ID);

    expect(matchups.find((row) => row.week === 17)).toMatchObject({
      points: 120,
      is_final: true,
    });
    const getCurrentWeek = vi.fn();
    expect(
      await powerPulseIsStale(client, LEAGUE_ROW_ID, 2026, 15, getCurrentWeek, async () => "v1"),
    ).toBe(false);
    expect(getCurrentWeek).not.toHaveBeenCalled();
  });

  const storedEarly = [
    { ...week(9, 0, false), synced_at: "2026-09-01T12:00:00Z" },
    week(17, 100, true),
  ];
  const kickoffRows = [{ week: 9, kickoff_at: "2026-11-10T01:15:00Z" }];

  it.each([
    ["has not tried since", null, true],
    ["tried a moment ago", new Date().toISOString(), false],
  ])(
    "rechecks a finished league with a week never collected, in the same NFL week, when it %s",
    async (_label, attemptedAt, expected) => {
      const { client } = makeFakeClient({
        leaguesRow: { ...settledInWeek17("complete"), power_pulse_attempted_at: attemptedAt },
        matchupRows: storedEarly,
        kickoffRows,
      });
      const stale = await powerPulseIsStale(
        client,
        LEAGUE_ROW_ID,
        2026,
        15,
        vi.fn().mockResolvedValue(17),
        async () => "v1",
      );
      expect(stale).toBe(expected);
    },
  );

  it.each([
    ["only the current week is open", [week(17, 50, false)], 17],
    ["the NFL week reads as 1", storedEarly, 1],
  ])("is not stale in the same week when %s", async (_label, rows, current) => {
    const { client } = makeFakeClient({
      leaguesRow: {
        ...settledInWeek17("complete"),
        power_pulse_detail: `no remaining games [settled season=2026 week=${current} playoffStart=15]`,
      },
      matchupRows: rows,
      kickoffRows,
    });
    expect(
      await powerPulseIsStale(
        client,
        LEAGUE_ROW_ID,
        2026,
        15,
        vi.fn().mockResolvedValue(current),
        async () => "v1",
      ),
    ).toBe(false);
  });

  it.each([
    ["20 minutes", 20 * 60_000, false],
    ["13 hours", 13 * 3_600_000, true],
  ])(
    "after a run %s ago that left the week open, though the league synced since",
    async (_label, age, expected) => {
      const { client } = makeFakeClient({
        leaguesRow: {
          ...settledInWeek17("complete"),
          power_pulse_attempted_at: new Date(Date.now() - age).toISOString(),
          last_pulsed_at: new Date().toISOString(),
        },
        matchupRows: storedEarly,
        kickoffRows,
      });
      expect(
        await powerPulseIsStale(
          client,
          LEAGUE_ROW_ID,
          2026,
          15,
          vi.fn().mockResolvedValue(17),
          async () => "v1",
        ),
      ).toBe(expected);
    },
  );

  it("leaves a frozen league alone, whatever its stored slate looks like", async () => {
    const { client } = makeFakeClient({
      leaguesRow: { ...settledInWeek17("complete"), frozen_at: "2027-03-01T00:00:00Z" },
      matchupRows: storedEarly,
    });
    const getCurrentWeek = vi.fn();
    expect(
      await powerPulseIsStale(client, LEAGUE_ROW_ID, 2026, 15, getCurrentWeek, async () => "v1"),
    ).toBe(false);
    expect(getCurrentWeek).not.toHaveBeenCalled();
  });

  it("still rechecks a league that is in season", async () => {
    const { client } = makeFakeClient({ leaguesRow: settledInWeek17("in_season") });

    const stale = await powerPulseIsStale(
      client,
      LEAGUE_ROW_ID,
      2026,
      15,
      vi.fn().mockResolvedValue(18),
      async () => "v1",
    );
    expect(stale).toBe(true);
  });

  it("rechecks a finished league whose verdict was reached for another season", async () => {
    const { client } = makeFakeClient({ leaguesRow: settledInWeek17("complete") });

    const stale = await powerPulseIsStale(
      client,
      LEAGUE_ROW_ID,
      2027,
      15,
      vi.fn().mockResolvedValue(1),
      async () => "v1",
    );
    expect(stale).toBe(true);
  });
});

describe("the game-day cache life", () => {
  const HOUR = 3_600_000;
  const NOW = Date.parse("2026-10-11T19:30:00Z");
  const agedOut = (hoursOld: number, kickoffs: number[] | null) =>
    powerPulseRowAgedOut(
      { generated_at: new Date(NOW - hoursOld * HOUR).toISOString(), through_week: 4 },
      5,
      null,
      kickoffs,
      NOW,
    );

  it("keeps a row for an hour while a game is going", () => {
    const kickoffs = [NOW - 2 * HOUR];
    expect(agedOut(0.5, kickoffs)).toBe(false);
    expect(agedOut(1, kickoffs)).toBe(true);
  });

  it("does not keep a row scored mid-game once the games are over", () => {
    expect(agedOut(3, [NOW - 5 * HOUR])).toBe(true);
  });

  it("keeps the 12 hours outside games, and when the kickoffs could not be read", () => {
    for (const kickoffs of [[], [NOW + HOUR], [NOW - 20 * HOUR], null]) {
      expect(agedOut(11, kickoffs)).toBe(false);
      expect(agedOut(12, kickoffs)).toBe(true);
    }
  });

  it("reaches the staleness gate, which reads no kickoffs for a row under an hour old", async () => {
    vi.mocked(loadWeekKickoffs).mockReset().mockResolvedValue([Date.now() - 2 * HOUR]);
    const stale = (hoursOld: number) =>
      powerPulseIsStale(
        makeFakeClient({
          leaguesRow: {
            last_pulsed_at: null,
            power_pulse_status: "ok",
            power_pulse_detail: null,
            power_pulse_attempted_at: null,
          },
          cacheRow: {
            generated_at: new Date(Date.now() - hoursOld * HOUR).toISOString(),
            through_week: 5,
            model_version: "v1",
          },
        }).client,
        LEAGUE_ROW_ID,
        2026,
        15,
        async () => 5,
        async () => "v1",
      );
    expect(await stale(0.5)).toBe(false);
    expect(loadWeekKickoffs).not.toHaveBeenCalled();
    expect(await stale(2)).toBe(true);
    vi.mocked(loadWeekKickoffs).mockReset().mockResolvedValue([]);
    expect(await stale(2)).toBe(false);
  });
});

describe("powerPulseIsStale after a roster change", () => {
  const okRow = {
    last_pulsed_at: null,
    power_pulse_status: "ok",
    power_pulse_detail: null,
    power_pulse_attempted_at: null,
  };
  const freshCache = () => ({
    generated_at: new Date(Date.now() - 60_000).toISOString(),
    through_week: 5,
    model_version: "v1",
  });

  it("is stale inside the TTL when the rosters changed after the cached row", async () => {
    const { client } = makeFakeClient({ leaguesRow: okRow, cacheRow: freshCache() });
    const getCurrentWeek = vi.fn().mockResolvedValue(5);

    const stale = await powerPulseIsStale(
      client,
      LEAGUE_ROW_ID,
      2026,
      15,
      getCurrentWeek,
      async () => "v1",
      new Date().toISOString(),
    );
    expect(stale).toBe(true);
    // Decided before the week lookup, so a changed league costs no Sleeper ping.
    expect(getCurrentWeek).not.toHaveBeenCalled();
  });

  it("is fresh when the roster change predates the cached row, exactly as before", async () => {
    const { client } = makeFakeClient({ leaguesRow: okRow, cacheRow: freshCache() });

    const stale = await powerPulseIsStale(
      client,
      LEAGUE_ROW_ID,
      2026,
      15,
      vi.fn().mockResolvedValue(5),
      async () => "v1",
      new Date(Date.now() - 3_600_000).toISOString(),
    );
    expect(stale).toBe(false);
  });
});

/* ---------------------------------------------------------------------- */
/* E8-2: a backed-off league performs no Sleeper request and no roster load */
/* ---------------------------------------------------------------------- */

describe("refreshPowerPulse backoff (E8-2)", () => {
  it("performs no Sleeper request and no roster load for a backed-off 'skipped' league", async () => {
    wireOkPipeline();
    const { client } = makeFakeClient({
      leaguesRow: {
        last_pulsed_at: null,
        power_pulse_status: "skipped",
        power_pulse_detail: "no rosters",
        power_pulse_attempted_at: new Date().toISOString(), // just now: inside the window
      },
    });

    await refreshPowerPulse(client, LEAGUE_ROW_ID);

    expect(getNflState).not.toHaveBeenCalled();
    expect(syncLeagueMatchups).not.toHaveBeenCalled();
    expect(loadRosters).not.toHaveBeenCalled();
  });

  it("performs no Sleeper request and no roster load for a backed-off 'error' league", async () => {
    wireOkPipeline();
    const { client } = makeFakeClient({
      leaguesRow: {
        last_pulsed_at: null,
        power_pulse_status: "error",
        power_pulse_detail: "power pulse upsert failed: boom",
        power_pulse_attempted_at: new Date().toISOString(),
      },
    });

    await refreshPowerPulse(client, LEAGUE_ROW_ID);

    expect(getNflState).not.toHaveBeenCalled();
    expect(syncLeagueMatchups).not.toHaveBeenCalled();
    expect(loadRosters).not.toHaveBeenCalled();
  });
});

/* ---------------------------------------------------------------------- */
/* E8-3: last_pulsed_at bypass, present for skipped/error, absent for settled */
/* ---------------------------------------------------------------------- */

describe("refreshPowerPulse backoff bypass (E8-3)", () => {
  it("bypasses the backoff for 'skipped' when last_pulsed_at advanced since the attempt", async () => {
    wireOkPipeline();
    const attemptedAt = new Date(Date.now() - 60_000).toISOString(); // 1 min ago
    const lastPulsedAt = new Date().toISOString(); // just now: after the attempt
    const { client } = makeFakeClient({
      leaguesRow: {
        last_pulsed_at: lastPulsedAt,
        power_pulse_status: "skipped",
        power_pulse_detail: "no rosters",
        power_pulse_attempted_at: attemptedAt,
      },
    });

    await refreshPowerPulse(client, LEAGUE_ROW_ID);

    expect(syncLeagueMatchups).toHaveBeenCalledTimes(1);
  });

  it("bypasses the backoff for 'error' when last_pulsed_at advanced since the attempt", async () => {
    wireOkPipeline();
    const attemptedAt = new Date(Date.now() - 60_000).toISOString();
    const lastPulsedAt = new Date().toISOString();
    const { client } = makeFakeClient({
      leaguesRow: {
        last_pulsed_at: lastPulsedAt,
        power_pulse_status: "error",
        power_pulse_detail: "boom",
        power_pulse_attempted_at: attemptedAt,
      },
    });

    await refreshPowerPulse(client, LEAGUE_ROW_ID);

    expect(syncLeagueMatchups).toHaveBeenCalledTimes(1);
  });

  it("does NOT bypass the backoff for 'settled' when only last_pulsed_at advanced and the triple is unchanged", async () => {
    wireOkPipeline();
    const attemptedAt = new Date(Date.now() - 60_000).toISOString();
    const lastPulsedAt = new Date().toISOString(); // advanced, but settled ignores this clause
    const { client } = makeFakeClient({
      leaguesRow: {
        last_pulsed_at: lastPulsedAt,
        power_pulse_status: "settled",
        power_pulse_detail:
          "no regular season games remaining from week 5 [settled season=2026 week=5 playoffStart=15]",
        power_pulse_attempted_at: attemptedAt,
      },
    });

    await refreshPowerPulse(client, LEAGUE_ROW_ID);

    // getNflState resolves week=5 via resolveCurrentWeek, matching the stored
    // triple exactly, so the verdict cannot have changed and the league stays
    // backed off despite last_pulsed_at having moved.
    expect(syncLeagueMatchups).not.toHaveBeenCalled();
  });

  it("recomputes a 'settled' league once the (season, currentWeek, playoffWeekStart) triple changes", async () => {
    wireOkPipeline();
    // Stored triple says week 5; live NFL state has moved to week 6.
    vi.mocked(getNflState).mockResolvedValue({
      week: 6,
      season_type: "regular",
      season: "2026",
    } as never);
    const attemptedAt = new Date(Date.now() - 60_000).toISOString();
    const { client } = makeFakeClient({
      leaguesRow: {
        last_pulsed_at: null,
        power_pulse_status: "settled",
        power_pulse_detail:
          "no regular season games remaining from week 5 [settled season=2026 week=5 playoffStart=15]",
        power_pulse_attempted_at: attemptedAt,
      },
    });

    await refreshPowerPulse(client, LEAGUE_ROW_ID);

    expect(syncLeagueMatchups).toHaveBeenCalledTimes(1);
  });
});

describe("refreshPowerPulse after a verdict reached before the draft", () => {
  const attemptedAt = new Date(Date.now() - 3_600_000).toISOString();
  const before = new Date(Date.now() - 7_200_000).toISOString();
  const after = new Date().toISOString();

  const settled = (reason: string, lastPulsedAt: string) => ({
    status: "pre_draft",
    last_pulsed_at: lastPulsedAt,
    power_pulse_status: "settled",
    power_pulse_detail: `${reason} [settled season=2026 week=1 playoffStart=15]`,
    power_pulse_attempted_at: attemptedAt,
  });

  // The preseason counts as week 1, so the stored triple does not move.
  const wirePreseason = () => {
    wireOkPipeline();
    vi.mocked(getNflState).mockResolvedValue({
      week: 1,
      season_type: "pre",
      season: "2026",
    } as never);
    vi.mocked(loadSchedule).mockResolvedValue({
      weeks: [{ week: 1, isFinal: false } as never],
      setLineups: new Map(),
    } as never);
  };

  it.each(["draft pending with empty rosters", "no published schedule"])(
    "scores a league that drafts while the week stays at 1, after '%s'",
    async (reason) => {
      wirePreseason();
      const { client, calls } = makeFakeClient({ leaguesRow: settled(reason, after) });

      await refreshPowerPulse(client, LEAGUE_ROW_ID);

      expect(calls).toContain("cache.upsert");
    },
  );

  it("runs again on a roster change alone", async () => {
    wirePreseason();
    const { client } = makeFakeClient({
      leaguesRow: settled("draft pending with empty rosters", before),
    });

    await refreshPowerPulse(client, LEAGUE_ROW_ID, { rostersChangedAt: after });

    expect(syncLeagueMatchups).toHaveBeenCalledTimes(1);
  });

  it("stays settled when nothing has synced since the attempt", async () => {
    wirePreseason();
    const { client } = makeFakeClient({
      leaguesRow: settled("draft pending with empty rosters", before),
    });

    await refreshPowerPulse(client, LEAGUE_ROW_ID, { rostersChangedAt: before });

    expect(syncLeagueMatchups).not.toHaveBeenCalled();
  });

  it("leaves a finished league with an open week alone when only a sync has happened", async () => {
    const { client } = makeFakeClient({
      leaguesRow: {
        ...settled("no published schedule", after),
        status: "complete",
        power_pulse_detail: "no published schedule [settled season=2026 week=17 playoffStart=15]",
        last_scored_leg: 17,
      },
      matchupRows: [{ week: 17, sleeper_roster_id: 1, points: 50, is_final: false }],
    });

    expect(
      await powerPulseIsStale(
        client,
        LEAGUE_ROW_ID,
        2026,
        15,
        vi.fn().mockResolvedValue(17),
        async () => "v1",
        after,
      ),
    ).toBe(false);
  });

  it("leaves a finished, frozen league alone however recently it synced", async () => {
    const { client } = makeFakeClient({
      leaguesRow: {
        ...settled("no published schedule", after),
        status: "complete",
        frozen_at: "2027-03-01T00:00:00Z",
      },
    });

    expect(
      await powerPulseIsStale(client, LEAGUE_ROW_ID, 2026, 15, vi.fn(), async () => "v1", after),
    ).toBe(false);
  });
});

/* ---------------------------------------------------------------------- */
/* force: true bypasses every backoff                                     */
/* ---------------------------------------------------------------------- */

describe("refreshPowerPulse force bypass", () => {
  it("recomputes a backed-off 'skipped' league when force is true", async () => {
    wireOkPipeline();
    const { client } = makeFakeClient({
      leaguesRow: {
        last_pulsed_at: null,
        power_pulse_status: "skipped",
        power_pulse_detail: "no rosters",
        power_pulse_attempted_at: new Date().toISOString(),
      },
    });

    await refreshPowerPulse(client, LEAGUE_ROW_ID, { force: true });

    expect(syncLeagueMatchups).toHaveBeenCalledTimes(1);
  });
});

/* ---------------------------------------------------------------------- */
/* E8-4: attempted_at before the expensive work, succeeded_at after the   */
/* cache rows land, by call order                                         */
/* ---------------------------------------------------------------------- */

describe("refreshPowerPulse write ordering (E8-4)", () => {
  it("stamps attempted_at, then upserts the cache rows, then stamps the verdict with succeeded_at", async () => {
    wireOkPipeline();
    const { client, calls, leagueUpdates } = makeFakeClient({
      leaguesRow: {
        last_pulsed_at: null,
        power_pulse_status: null,
        power_pulse_detail: null,
        power_pulse_attempted_at: null,
      },
      cacheRow: null,
    });

    await refreshPowerPulse(client, LEAGUE_ROW_ID, { force: true });

    const attemptedIdx = calls.indexOf(
      "leagues.update:power_pulse_attempted_at",
    );
    const upsertIdx = calls.indexOf("cache.upsert");
    const verdictIdx = calls.findIndex(
      (c) =>
        c.startsWith("leagues.update:") &&
        c.includes("power_pulse_succeeded_at"),
    );

    expect(attemptedIdx).toBeGreaterThanOrEqual(0);
    expect(upsertIdx).toBeGreaterThan(attemptedIdx);
    expect(verdictIdx).toBeGreaterThan(upsertIdx);

    const verdictUpdate = leagueUpdates.find(
      (u) => "power_pulse_succeeded_at" in u,
    );
    expect(verdictUpdate?.power_pulse_status).toBe("ok");
  });

  it("prunes rows for rosters this run did not score, after the upsert", async () => {
    // An upsert only touches the rows it writes, so a roster the model has
    // stopped scoring keeps the last answer it was ever given. In a chopped
    // league that leftover is the eliminated team's final row: 0.0 points,
    // 0% odds, last place, sitting in a table of teams still playing.
    wireOkPipeline();
    const { client, calls } = makeFakeClient({
      leaguesRow: {
        last_pulsed_at: null,
        power_pulse_status: null,
        power_pulse_detail: null,
        power_pulse_attempted_at: null,
      },
      cacheRow: null,
    });

    await refreshPowerPulse(client, LEAGUE_ROW_ID, { force: true });

    const upsertIdx = calls.indexOf("cache.upsert");
    const pruneIdx = calls.indexOf("cache.prune");
    expect(upsertIdx).toBeGreaterThanOrEqual(0);
    expect(pruneIdx).toBeGreaterThan(upsertIdx);
  });

  it("does not stamp succeeded_at when the run ends in 'error'", async () => {
    wireOkPipeline();
    // loadRosters throwing propagates out of calculateLeaguePowerPulse, which
    // refreshPowerPulse's outer catch turns into an 'error' verdict.
    vi.mocked(loadRosters).mockRejectedValue(new Error("db unreachable"));

    const { client, leagueUpdates } = makeFakeClient({
      leaguesRow: {
        last_pulsed_at: null,
        power_pulse_status: null,
        power_pulse_detail: null,
        power_pulse_attempted_at: null,
      },
      cacheRow: null,
    });

    await refreshPowerPulse(client, LEAGUE_ROW_ID, { force: true });

    const verdictUpdate = leagueUpdates.find((u) => "power_pulse_status" in u);
    expect(verdictUpdate?.power_pulse_status).toBe("error");
    expect(verdictUpdate?.power_pulse_succeeded_at).toBeUndefined();
  });
});

/* ---------------------------------------------------------------------- */
/* Settled detail carries the machine-readable triple                     */
/* ---------------------------------------------------------------------- */

describe("settled verdict detail encoding", () => {
  it("encodes (season, currentWeek, playoffWeekStart) into power_pulse_detail", async () => {
    wireOkPipeline();
    vi.mocked(syncLeagueMatchups).mockResolvedValue({
      ok: true,
      weeksFetched: [],
      rowsWritten: 0,
      failedWeeks: [],
      noScheduleYet: true, // -> "no published schedule" -> settled
    } as never);

    const { client, leagueUpdates } = makeFakeClient({
      leaguesRow: {
        last_pulsed_at: null,
        power_pulse_status: null,
        power_pulse_detail: null,
        power_pulse_attempted_at: null,
      },
      cacheRow: null,
    });

    await refreshPowerPulse(client, LEAGUE_ROW_ID, { force: true });

    const verdictUpdate = leagueUpdates.find(
      (u) => u.power_pulse_status === "settled",
    );
    expect(verdictUpdate?.power_pulse_detail).toBe(
      "no published schedule [settled season=2026 week=5 playoffStart=15]",
    );
  });
});

/* ---------------------------------------------------------------------- */
/* POWER_PULSE_RETRY_MS sanity                                            */
/* ---------------------------------------------------------------------- */

describe("POWER_PULSE_RETRY_MS", () => {
  it("is 15 minutes", () => {
    expect(POWER_PULSE_RETRY_MS).toBe(15 * 60 * 1000);
  });
});

/* ---------------------------------------------------------------------- */
/* IDP-301: the switch is read once and threaded as a boolean              */
/* ---------------------------------------------------------------------- */

describe("the IDP switch (plan IDP-301)", () => {
  const IDP_SLOTS = ["QB", "RB", "WR", "DL", "LB", "DB", "IDP_FLEX", "BN"];

  it("loads offense only, with one scoring key, when the switch is off", async () => {
    wireOkPipeline();
    vi.mocked(loadLeague).mockResolvedValue(fakeLeague({ rosterPositions: IDP_SLOTS }) as never);
    const { client } = makeFakeClient({ leaguesRow: { last_pulsed_at: null } });
    await refreshPowerPulse(client, LEAGUE_ROW_ID, { force: true });

    const opts = vi.mocked(loadPlayers).mock.calls[0]?.[2] as { positions: readonly string[] };
    expect([...opts.positions]).toEqual(["QB", "RB", "WR", "TE", "K", "DEF"]);
    expect(typeof vi.mocked(loadAccuracy).mock.calls[0]?.[2]).toBe("string");
    expect(typeof vi.mocked(loadDefenseSplits).mock.calls[0]?.[1]).toBe("string");
    expect(vi.mocked(computePowerPulse).mock.calls[0]?.[0].idpEnabled).toBe(false);
  });

  it("loads defenders and reads idp123 beside the league base when on in an IDP league", async () => {
    wireOkPipeline();
    vi.mocked(loadLeague).mockResolvedValue(fakeLeague({ rosterPositions: IDP_SLOTS }) as never);
    vi.mocked(loadPowerPulseSettings).mockResolvedValue({
      modelVersion: "v1",
      idp: { enabled: true },
    } as never);
    const { client } = makeFakeClient({ leaguesRow: { last_pulsed_at: null } });
    await refreshPowerPulse(client, LEAGUE_ROW_ID, { force: true });

    const opts = vi.mocked(loadPlayers).mock.calls[0]?.[2] as { positions: readonly string[] };
    expect(opts.positions).toContain("LB");
    expect(vi.mocked(loadAccuracy).mock.calls[0]?.[2]).toEqual(["pts_std", "idp123"]);
    expect(vi.mocked(computePowerPulse).mock.calls[0]?.[0].idpEnabled).toBe(true);
  });

  it("changes no read in a league with no defensive slot, even with the switch on", async () => {
    wireOkPipeline();
    vi.mocked(loadLeague).mockResolvedValue(
      fakeLeague({ rosterPositions: ["QB", "RB", "WR", "BN"] }) as never,
    );
    vi.mocked(loadPowerPulseSettings).mockResolvedValue({
      modelVersion: "v1",
      idp: { enabled: true },
    } as never);
    const { client } = makeFakeClient({ leaguesRow: { last_pulsed_at: null } });
    await refreshPowerPulse(client, LEAGUE_ROW_ID, { force: true });

    const opts = vi.mocked(loadPlayers).mock.calls[0]?.[2] as { positions: readonly string[] };
    expect(opts.positions).not.toContain("LB");
    expect(typeof vi.mocked(loadAccuracy).mock.calls[0]?.[2]).toBe("string");
  });
});

/* ---------------------------------------------------------------------- */
/* LPI-T04: the cache version carries league settings and the sync stamp   */
/* ---------------------------------------------------------------------- */

describe("the Power Pulse cache version", () => {
  it("keeps the two-part form when there is no fingerprint or stamp", () => {
    expect(powerPulseCacheModelVersion("pp-12", "sleeper")).toBe("pp-12:sleeper");
  });

  it("appends the league fingerprint and the projection stamp", () => {
    expect(powerPulseCacheModelVersion("pp-12", "sleeper", "abc", "k1")).toBe("pp-12:sleeper:abc@k1");
  });

  it("moves when a setting that changes the result moves, and only then", () => {
    const base = fakeLeague() as never;
    const same = leagueResultFingerprint(base);
    expect(leagueResultFingerprint({ ...(fakeLeague() as object) } as never)).toBe(same);
    for (const change of [
      { playoffTeams: 6 },
      { scoringSettings: { rec: 0.5 } },
      { rosterPositions: ["QB", "RB"] },
      { divisions: 2 },
      { playoffSeedType: 1 },
    ]) {
      expect(leagueResultFingerprint(fakeLeague(change) as never)).not.toBe(same);
    }
    // A chopped league's count of chops a week is part of the answer.
    const chopped = (choppedPerWeek: number) =>
      leagueResultFingerprint(fakeLeague({ chopped: true, choppedPerWeek }) as never);
    expect(chopped(2)).not.toBe(chopped(1));
    // An ordinary league ignores it, so its stored row stays valid.
    expect(leagueResultFingerprint(fakeLeague({ choppedPerWeek: 2 }) as never)).toBe(same);
    // Key order in the scoring document is not a change.
    expect(
      leagueResultFingerprint(fakeLeague({ scoringSettings: { a: 1, b: 2 } }) as never),
    ).toBe(leagueResultFingerprint(fakeLeague({ scoringSettings: { b: 2, a: 1 } }) as never));
  });
});

describe("a slate the caller already synced", () => {
  const slate = (over: Record<string, unknown> = {}) =>
    ({
      ok: true,
      weeksFetched: [5],
      rowsWritten: 2,
      failedWeeks: [],
      noScheduleYet: false,
      recheckFailedWeeks: [],
      finalWeeksChanged: [],
      currentWeek: 5,
      ...over,
    }) as never;

  /** A settled verdict for this week: the row is fresh, so nothing else reruns it. */
  const fresh = () =>
    makeFakeClient({
      leaguesRow: {
        last_pulsed_at: null,
        power_pulse_status: "settled",
        power_pulse_detail:
          "no regular season games remaining from week 5 [settled season=2026 week=5 playoffStart=15]",
        power_pulse_attempted_at: new Date().toISOString(),
      },
    });

  it("is used in place of a second sync", async () => {
    wireOkPipeline();
    const { client, calls } = makeFakeClient();
    await refreshPowerPulse(client, LEAGUE_ROW_ID, { force: true, slate: slate() });
    expect(syncLeagueMatchups).not.toHaveBeenCalled();
    expect(calls).toContain("cache.upsert");
  });

  it.each([
    ["another week", 4],
    ["an unknown week", null],
  ])("is not used when made against %s", async (_label, currentWeek) => {
    wireOkPipeline();
    const { client } = makeFakeClient();
    await refreshPowerPulse(client, LEAGUE_ROW_ID, { force: true, slate: slate({ currentWeek }) });
    expect(syncLeagueMatchups).toHaveBeenCalledTimes(1);
  });

  it("is used for a finished season's slate, whatever week the state still names", async () => {
    wireOkPipeline();
    const { client } = makeFakeClient();
    await refreshPowerPulse(client, LEAGUE_ROW_ID, { force: true, slate: slate({ currentWeek: 19 }) });
    expect(syncLeagueMatchups).not.toHaveBeenCalled();
  });

  it.each([
    ["recomputes a fresh row when a final week changed", [3], true],
    ["leaves a fresh row alone when none did", [], false],
  ])("%s", async (_label, finalWeeksChanged, recomputed) => {
    wireOkPipeline();
    const { client, calls } = fresh();
    await refreshPowerPulse(client, LEAGUE_ROW_ID, { slate: slate({ finalWeeksChanged }) });
    expect(calls.includes("cache.upsert")).toBe(recomputed);
  });

  it("writes no rows when the slate missed a week", async () => {
    wireOkPipeline();
    const { client, calls, leagueUpdates } = makeFakeClient();
    await refreshPowerPulse(client, LEAGUE_ROW_ID, {
      force: true,
      slate: slate({ ok: false, failedWeeks: [6] }),
    });
    expect(syncLeagueMatchups).not.toHaveBeenCalled();
    expect(calls).not.toContain("cache.upsert");
    expect(
      leagueUpdates.some((u) => String(u.power_pulse_detail).includes("incomplete schedule fetch")),
    ).toBe(true);
  });
});

describe("a failed matchup sync read", () => {
  it("is an error that writes nothing, not an empty slate", async () => {
    wireOkPipeline();
    vi.mocked(syncLeagueMatchups).mockResolvedValue({
      ok: false,
      weeksFetched: [],
      rowsWritten: 0,
      failedWeeks: [],
      noScheduleYet: false,
      error: "connection reset",
    } as never);
    const { client, calls, leagueUpdates } = makeFakeClient();
    await refreshPowerPulse(client, LEAGUE_ROW_ID, { force: true });
    expect(calls).not.toContain("cache.upsert");
    expect(calls).not.toContain("cache.delete");
    expect(leagueUpdates.some((u) => u.power_pulse_status === "error")).toBe(true);
  });
});

describe("powerPulseIsStale after a run that did not finish", () => {
  const stale = (status: string, frozenAt: string | null) =>
    powerPulseIsStale(
      makeFakeClient({
        leaguesRow: {
          last_pulsed_at: null,
          frozen_at: frozenAt,
          power_pulse_status: status,
          power_pulse_detail: null,
          power_pulse_attempted_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
        },
        cacheRow: { generated_at: new Date().toISOString(), through_week: 5, model_version: "v1" },
      }).client,
      LEAGUE_ROW_ID,
      2026,
      15,
      async () => 5,
      async () => "v1",
    );

  it.each(["skipped", "error"])("recomputes a fresh row once a %s run's retry gap has passed", async (status) => {
    expect(await stale(status, null)).toBe(true);
  });

  it("leaves a frozen league to the age of its row", async () => {
    expect(await stale("skipped", "2026-11-13T00:00:00Z")).toBe(false);
  });
});

describe("markPowerPulseOutdated", () => {
  it("leaves a verdict that powerPulseIsStale reads as owed", async () => {
    let written: Record<string, unknown> = {};
    const client = {
      from: () => ({
        update: (row: Record<string, unknown>) => {
          written = row;
          return { eq: async () => ({ error: null }) };
        },
      }),
    };
    await markPowerPulseOutdated(client as never, LEAGUE_ROW_ID);
    expect(written).toMatchObject({ power_pulse_status: "skipped", power_pulse_attempted_at: null });
    const stale = await powerPulseIsStale(
      makeFakeClient({
        leaguesRow: { ...written, last_pulsed_at: null, frozen_at: null },
        cacheRow: { generated_at: new Date().toISOString(), through_week: 5, model_version: "v1" },
      }).client,
      LEAGUE_ROW_ID,
      2026,
      15,
      async () => 5,
      async () => "v1",
    );
    expect(stale).toBe(true);
  });
});

describe("a league with nothing to score", () => {
  it("clears the stored rows and writes none when every team projects to zero", async () => {
    wireOkPipeline();
    vi.mocked(computePowerPulse).mockReturnValue([
      { ...fakeTeam(), expectedPointsPerWeek: 0 },
    ]);
    const { client, calls } = makeFakeClient({ leaguesRow: null });

    const result = await calculateLeaguePowerPulse(client, LEAGUE_ROW_ID);

    expect(result).toMatchObject({ ok: true, teams: 0, skipped: "no scorable starting slots" });
    expect(calls).toContain("cache.delete");
    expect(calls).not.toContain("cache.upsert");
  });

  it("never clears a bracket league's rows in the playoffs", async () => {
    wireOkPipeline();
    vi.mocked(getNflState).mockResolvedValue({
      week: 15,
      season_type: "regular",
      season: "2026",
    } as never);
    vi.mocked(loadSchedule).mockResolvedValue({
      weeks: [{ week: 14, isFinal: true } as never],
      setLineups: new Map(),
    } as never);
    vi.mocked(computePowerPulse).mockReturnValue([
      { ...fakeTeam(), expectedPointsPerWeek: 0 },
    ]);
    const { client, calls } = makeFakeClient({ leaguesRow: null });

    expect(await calculateLeaguePowerPulse(client, LEAGUE_ROW_ID)).toMatchObject({ teams: 1 });
    expect(calls).not.toContain("cache.delete");
    expect(calls).toContain("cache.upsert");
  });

  it("saves every row when a single team is above zero", async () => {
    wireOkPipeline();
    vi.mocked(computePowerPulse).mockReturnValue([
      { ...fakeTeam(), expectedPointsPerWeek: 0 },
      { ...fakeTeam({ rosterRowId: "roster-2", sleeperRosterId: 2 }), expectedPointsPerWeek: 4 },
    ]);
    const { client, calls } = makeFakeClient({ leaguesRow: null });

    expect(await calculateLeaguePowerPulse(client, LEAGUE_ROW_ID)).toMatchObject({ teams: 2 });
    expect(calls).not.toContain("cache.delete");
    expect(calls).toContain("cache.upsert");
  });
});
