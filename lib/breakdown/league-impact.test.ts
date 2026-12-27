/**
 * Coverage for the two-to-eight-candidate generalization of
 * calculateLeagueImpact (SEO-T927).
 *
 * The dependencies calculateLeagueImpact calls are mocked so a test can drive
 * the orchestration (the candidate-count guard, the notices, the per-candidate
 * fan-out) without assembling a full league, matching the pattern
 * lib/league-power-pulse.test.ts uses for the sibling orchestrator. Two
 * "engine"-shaped functions are mocked outright (computeLineupSwap,
 * simulateSeason), and buildOptimalLineup / lineupSigma are stubbed to a fixed
 * zero so the ONE shared "as it stands" simulation (built from every roster's
 * real players, most of which have no projection fixture here) is
 * deterministic; startingSlots and every other pure helper (closestScoringBase,
 * describeLeagueScoring, resolveCurrentWeek, defenseSeasonsFor,
 * projectPlayerWeek) run for real.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

vi.mock("@/lib/power-pulse/load", () => ({
  loadLeague: vi.fn(),
  loadRosters: vi.fn(),
  loadPlayers: vi.fn(),
  loadProjections: vi.fn(),
  loadAccuracy: vi.fn(),
  loadDefenseSplits: vi.fn(),
  loadSchedule: vi.fn(),
}));

vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: vi.fn(),
}));

vi.mock("@/lib/sleeper", () => ({
  getNflState: vi.fn(),
}));

vi.mock("@/lib/faab/marginal", () => ({
  computeLineupSwap: vi.fn(),
}));

vi.mock("@/lib/power-pulse/simulate", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/power-pulse/simulate")>()),
  simulateSeason: vi.fn(),
}));

vi.mock("@/lib/power-pulse/lineup", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/power-pulse/lineup")>();
  return {
    ...actual,
    // The "as it stands" total for every roster in the league, computed once
    // and shared across every candidate. Fixed to zero so the test does not
    // have to reproduce the real fill algorithm's arithmetic for the handful
    // of rostered players that happen to also be candidates below;
    // lib/power-pulse/lineup.test.ts already covers that algorithm.
    buildOptimalLineup: vi.fn(() => ({ slots: [], total: 0, benched: [] })),
    lineupSigma: vi.fn(() => 0),
  };
});

// The stored calendar is empty unless a test fills it, so the state answers.
const calendar = vi.hoisted(() => ({ kickoffs: new Map<number, string>() }));
vi.mock("@/lib/nfl-week", async (original) => ({
  ...(await original<object>()),
  loadLastKickoffByWeek: async () => calendar.kickoffs,
}));

import { calculateLeagueImpact } from "./league-impact";
import {
  loadLeague,
  loadRosters,
  loadPlayers,
  loadProjections,
  loadAccuracy,
  loadDefenseSplits,
  loadSchedule,
  type LeagueRow,
  type RosterRow,
  type PlayerRow,
  type ProjectionRow,
} from "@/lib/power-pulse/load";
import { loadPowerPulseSettings } from "@/lib/power-pulse/settings";
import { getNflState } from "@/lib/sleeper";
import { computeLineupSwap } from "@/lib/faab/marginal";
import { simulateSeason } from "@/lib/power-pulse/simulate";
import { DEFAULT_POWER_PULSE_SETTINGS } from "@/lib/power-pulse/default-settings";

const fakeSupabase = {} as SupabaseClient<Database>;

const LEAGUE: LeagueRow = {
  id: "league-row-1",
  sleeperLeagueId: "sleeper-1",
  name: "Test League",
  season: 2026,
  status: "in_season",
  // Four startable slots (QB, RB, WR, FLEX) plus two bench: six total, well
  // above the one player the "mine" roster carries below, so the roster-full
  // drop path never engages in these tests.
  rosterPositions: ["QB", "RB", "WR", "FLEX", "BN", "BN"],
  scoringSettings: { rec: 1 },
  playoffTeams: 4,
  playoffWeekStart: 7,
  playoffRoundType: 0,
  medianMatch: false,
  chopped: false,
};

const MINE: RosterRow = {
  id: "roster-row-1",
  sleeperRosterId: 1,
  playerSleeperIds: ["c1"],
  starterSleeperIds: [],
  reserveSleeperIds: [],
  taxiSleeperIds: [],
  wins: 5,
  losses: 3,
  ties: 0,
  pointsFor: 900,
  teamName: "My Team",
  ownerUserId: null,
  ownerHandle: null,
  ownerAvatarId: null,
};

const OTHER: RosterRow = {
  id: "roster-row-2",
  sleeperRosterId: 2,
  playerSleeperIds: ["c3"],
  starterSleeperIds: [],
  reserveSleeperIds: [],
  taxiSleeperIds: [],
  wins: 3,
  losses: 5,
  ties: 0,
  pointsFor: 800,
  teamName: "Other Team",
  ownerUserId: null,
  ownerHandle: null,
  ownerAvatarId: null,
};

function candidatePlayer(sleeperId: string): PlayerRow {
  return {
    playerId: `${sleeperId}-uuid`,
    sleeperId,
    name: `Candidate ${sleeperId}`,
    position: "WR",
    team: "DET",
    injuryStatus: null,
    depthOrder: null,
  };
}

const PLAYERS = new Map<string, PlayerRow>([
  ["c1", candidatePlayer("c1")], // on MINE's roster: the "already mine" case
  ["c2", candidatePlayer("c2")], // free agent: on nobody's roster
  ["c3", candidatePlayer("c3")], // on OTHER's roster: the "rostered elsewhere" case
  // "missing" is deliberately absent from this map, so calculateLeagueImpact
  // treats it as unmatched, the same as a candidate whose slug has no Sleeper
  // id at all.
]);

function projectionRowsFor(playerId: string): ProjectionRow[] {
  return [5, 6].map((week) => ({
    playerId,
    week,
    opponent: "SEA",
    statLine: null,
    ppr: 10,
    halfPpr: 9,
    std: 8,
    availability: "projected",
  }));
}

const PROJECTIONS: ProjectionRow[] = [
  ...projectionRowsFor("c1-uuid"),
  ...projectionRowsFor("c2-uuid"),
  ...projectionRowsFor("c3-uuid"),
];

/** Net points per week computeLineupSwap hands back for each candidate. */
const SWAP_BASE: Record<string, number> = {
  "c1-uuid": 4,
  "c2-uuid": 2,
  "c3-uuid": 1,
};

beforeEach(() => {
  calendar.kickoffs = new Map();
  // Every vi.mock() factory above returns the SAME mock functions for the
  // whole file, so call counts accumulate across tests unless cleared here.
  // The assertions below check how many times a shared read fires for ONE
  // calculateLeagueImpact call, which only means something against a clean
  // slate.
  vi.clearAllMocks();

  vi.mocked(loadLeague).mockResolvedValue(LEAGUE);
  vi.mocked(loadRosters).mockResolvedValue([MINE, OTHER]);
  vi.mocked(loadPlayers).mockResolvedValue(PLAYERS);
  vi.mocked(loadProjections).mockResolvedValue(PROJECTIONS);
  vi.mocked(loadAccuracy).mockResolvedValue(new Map());
  vi.mocked(loadDefenseSplits).mockResolvedValue(new Map());
  vi.mocked(loadSchedule).mockResolvedValue({
    weeks: [{ week: 5, opponents: new Map([[1, 2], [2, 1]]), isFinal: false }],
    setLineups: new Map(),
  });
  vi.mocked(loadPowerPulseSettings).mockResolvedValue(DEFAULT_POWER_PULSE_SETTINGS);
  vi.mocked(getNflState).mockResolvedValue({
    week: 5,
    season_type: "regular",
    season: "2026",
  } as never);

  vi.mocked(computeLineupSwap).mockImplementation((input) => {
    const base = SWAP_BASE[input.candidatePlayerId] ?? 0;
    const weeklyBefore = new Map(input.weeks.map((w) => [w, { mean: 100, sigma: 10 }]));
    const weeklyAfter = new Map(input.weeks.map((w) => [w, { mean: 100 + base, sigma: 10 }]));
    return {
      weeks: input.weeks.map((w) => ({
        week: w,
        startsForYou: base > 0,
        pointsAdded: base,
        opponent: "SEA",
        opponentMultiplier: 1,
      })),
      weeksConsidered: input.weeks.length,
      weeksStarting: base > 0 ? input.weeks.length : 0,
      pointsPerWeek: base,
      pointsPerStartedWeek: base,
      netPointsPerWeek: base,
      dropCost: null,
      dropOptions: [],
      dropNote: null,
      isBenchOnly: base === 0,
      weeklyBefore,
      weeklyAfter,
    };
  });

  // Odds move with the roster's own projected mean, so the "alreadyMine"
  // stripped baseline, the free-agent baseline, and the after-swap figure are
  // all distinguishable in the assertions below.
  vi.mocked(simulateSeason).mockImplementation((teams) => {
    const out = new Map();
    for (const t of teams) {
      out.set(t.sleeperRosterId, {
        expectedWins: t.mean / 20,
        playoffOdds: Math.min(1, Math.max(0, t.mean / 200)),
        byeOdds: 0,
        titleOdds: Math.min(1, Math.max(0, t.mean / 400)),
        lastPlaceOdds: 0,
      });
    }
    return out;
  });
});

describe("calculateLeagueImpact: candidate count guard", () => {
  it("refuses fewer than two candidates without touching the league", async () => {
    const outcome = await calculateLeagueImpact(fakeSupabase, {
      leagueRowId: "league-row-1",
      sleeperRosterId: 1,
      candidateSleeperIds: ["c1"],
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.error).toMatch(/2 to 8/);
    expect(loadLeague).not.toHaveBeenCalled();
  });

  it("refuses more than eight candidates without touching the league", async () => {
    const nine = Array.from({ length: 9 }, (_, i) => `c${i}`);
    const outcome = await calculateLeagueImpact(fakeSupabase, {
      leagueRowId: "league-row-1",
      sleeperRosterId: 1,
      candidateSleeperIds: nine,
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.error).toMatch(/2 to 8/);
    expect(loadLeague).not.toHaveBeenCalled();
  });
});

describe("calculateLeagueImpact: the league's own playoff rules", () => {
  it("simulates every run with its bracket type and divisions", async () => {
    vi.mocked(loadLeague).mockResolvedValue({ ...LEAGUE, playoffSeedType: 1, divisions: 2 });
    vi.mocked(loadRosters).mockResolvedValue([
      { ...MINE, division: 1 },
      { ...OTHER, division: 2 },
    ]);
    await calculateLeagueImpact(fakeSupabase, {
      leagueRowId: "league-row-1",
      sleeperRosterId: 1,
      candidateSleeperIds: ["c1", "c2"],
    });
    const calls = vi.mocked(simulateSeason).mock.calls;
    expect(calls.length).toBeGreaterThan(1);
    for (const [teams, , options] of calls) {
      expect(options).toMatchObject({ playoffSeedType: 1, divisions: 2 });
      expect(teams.map((t) => t.division)).toEqual([1, 2]);
    }
  });

  it("leaves a team with no players out of every run", async () => {
    vi.mocked(loadRosters).mockResolvedValue([
      MINE,
      OTHER,
      { ...OTHER, id: "roster-row-3", sleeperRosterId: 3, playerSleeperIds: [] },
    ]);
    await calculateLeagueImpact(fakeSupabase, {
      leagueRowId: "league-row-1",
      sleeperRosterId: 1,
      candidateSleeperIds: ["c1", "c2"],
    });
    const calls = vi.mocked(simulateSeason).mock.calls;
    // As it stands, c1 removed, c1 back, c2 added.
    expect(calls).toHaveLength(4);
    for (const [teams] of calls) {
      expect(teams.map((t) => t.sleeperRosterId)).toEqual([1, 2]);
    }
  });
});

describe("calculateLeagueImpact: two candidates (pairwise parity)", () => {
  it("keeps the original one-of-two notice wording when one candidate cannot be measured", async () => {
    const outcome = await calculateLeagueImpact(fakeSupabase, {
      leagueRowId: "league-row-1",
      sleeperRosterId: 1,
      candidateSleeperIds: ["c1", "missing"],
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.report.impacts).toHaveLength(2);
    expect(outcome.report.impacts[0]).not.toBeNull();
    expect(outcome.report.impacts[1]).toBeNull();
    expect(outcome.report.notices).toContain(
      "We could only measure one of these two against this roster. The other has no weekly projections on file from here on.",
    );
    // The unmatched candidate never reaches the swap calculation.
    expect(computeLineupSwap).toHaveBeenCalledTimes(1);
  });
});

describe("calculateLeagueImpact: three to eight candidates", () => {
  it("returns one impact per candidate, in board order, sharing every league-level read once", async () => {
    const outcome = await calculateLeagueImpact(fakeSupabase, {
      leagueRowId: "league-row-1",
      sleeperRosterId: 1,
      candidateSleeperIds: ["c1", "c2", "c3"],
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const { impacts } = outcome.report;
    expect(impacts).toHaveLength(3);
    expect(impacts.every((i) => i !== null)).toBe(true);

    // Reads that do not depend on which candidate is being measured happen
    // exactly once, however many candidates are on the board.
    expect(loadLeague).toHaveBeenCalledTimes(1);
    expect(loadRosters).toHaveBeenCalledTimes(1);
    expect(loadPlayers).toHaveBeenCalledTimes(1);
    expect(loadProjections).toHaveBeenCalledTimes(1);
    expect(loadAccuracy).toHaveBeenCalledTimes(1);
    expect(loadDefenseSplits).toHaveBeenCalledTimes(1);
    expect(loadSchedule).toHaveBeenCalledTimes(1);

    // Only the per-candidate swap and simulation run once per candidate, in
    // the order the candidates were given, regardless of the Promise.all fan
    // out below calculateLeagueImpact.
    expect(computeLineupSwap).toHaveBeenCalledTimes(3);
    expect(vi.mocked(computeLineupSwap).mock.calls.map((c) => c[0].candidatePlayerId)).toEqual([
      "c1-uuid",
      "c2-uuid",
      "c3-uuid",
    ]);

    // c1: already on the reader's roster.
    expect(impacts[0]).toMatchObject({
      onYourRoster: true,
      rosteredBy: null,
      netPointsPerWeek: 4,
      weeksStarting: 2,
      weeksConsidered: 2,
    });
    // c2: a free agent, rostered by nobody.
    expect(impacts[1]).toMatchObject({
      onYourRoster: false,
      rosteredBy: null,
      netPointsPerWeek: 2,
    });
    // c3: rostered by the other team.
    expect(impacts[2]).toMatchObject({
      onYourRoster: false,
      rosteredBy: "Other Team",
      netPointsPerWeek: 1,
    });

    // The odds delta scales with each candidate's own swap, computed
    // independently: c1's "before" baseline is stripped of himself (his own
    // roster already carries his points), while c2 and c3 are measured from
    // the same as-it-stands baseline, so their deltas differ even though the
    // "after" figures are close together.
    expect(impacts[0]!.expectedWinsAdded).toBeCloseTo(0.2, 5); // (100+4)/20 - 100/20
    expect(impacts[1]!.expectedWinsAdded).toBeCloseTo(5.1, 5); // (0+102)/20 - 0/20... see below
    expect(impacts[2]!.expectedWinsAdded).toBeCloseTo(5.05, 5);

    expect(outcome.report.notices.some((n) => n.includes("could only measure"))).toBe(false);
  });

  it("reports a generalized notice, not the two-candidate wording, when some of several candidates cannot be measured", async () => {
    const outcome = await calculateLeagueImpact(fakeSupabase, {
      leagueRowId: "league-row-1",
      sleeperRosterId: 1,
      candidateSleeperIds: ["c1", "c2", "missing", "also-missing"],
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.report.impacts).toHaveLength(4);
    expect(outcome.report.impacts[0]).not.toBeNull();
    expect(outcome.report.impacts[1]).not.toBeNull();
    expect(outcome.report.impacts[2]).toBeNull();
    expect(outcome.report.impacts[3]).toBeNull();
    expect(outcome.report.notices).toContain(
      "We could only measure 2 of these 4 against this roster. The rest have no weekly projections on file from here on.",
    );
  });

  it("keeps every candidate's board position even when only the last one is measurable", async () => {
    const outcome = await calculateLeagueImpact(fakeSupabase, {
      leagueRowId: "league-row-1",
      sleeperRosterId: 1,
      candidateSleeperIds: ["missing", "also-missing", "c3"],
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.report.impacts).toEqual([null, null, expect.objectContaining({ rosteredBy: "Other Team" })]);
    // Two of the three are missing, not one, so this is the plural form.
    expect(outcome.report.notices).toContain(
      "We could only measure 1 of these 3 against this roster. The rest have no weekly projections on file from here on.",
    );
  });
});

describe("calculateLeagueImpact: a defensive candidate (plan IDP-313)", () => {
  function withDefender(idpOn: boolean) {
    vi.mocked(loadLeague).mockResolvedValue({
      ...LEAGUE,
      rosterPositions: ["QB", "RB", "WR", "FLEX", "LB", "BN", "BN"],
      scoringSettings: { pass_yd: 0.04, pass_td: 4, rush_yd: 0.1, rush_td: 6, rec: 1, rec_yd: 0.1, rec_td: 6, idp_tkl_solo: 2 },
    } as never);
    vi.mocked(loadPlayers).mockResolvedValue(
      new Map([
        ...PLAYERS,
        ["lb1", { ...candidatePlayer("c2"), playerId: "lb1-uuid", sleeperId: "lb1", position: "LB" } as PlayerRow],
      ]),
    );
    vi.mocked(loadProjections).mockResolvedValue([
      ...PROJECTIONS,
      ...[5, 6].map((week) => ({
        playerId: "lb1-uuid",
        week,
        opponent: "SEA",
        statLine: { idp_tkl_solo: 5 },
        ppr: null,
        halfPpr: null,
        std: null,
        availability: "projected",
      })),
    ]);
    vi.mocked(loadPowerPulseSettings).mockResolvedValue({
      ...DEFAULT_POWER_PULSE_SETTINGS,
      idp: { enabled: idpOn },
    });
  }

  it("is refused with the switch off", async () => {
    withDefender(false);
    const outcome = await calculateLeagueImpact(fakeSupabase, {
      leagueRowId: "league-row-1",
      sleeperRosterId: 1,
      candidateSleeperIds: ["c2", "lb1"],
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.report.impacts[1]).toBeNull();
    const opts = vi.mocked(loadPlayers).mock.calls.at(-1)?.[2] as { positions: readonly string[] };
    expect(opts.positions).not.toContain("LB");
  });

  it("is evaluated under the league's scoring with the switch on", async () => {
    withDefender(true);
    const outcome = await calculateLeagueImpact(fakeSupabase, {
      leagueRowId: "league-row-1",
      sleeperRosterId: 1,
      candidateSleeperIds: ["c2", "lb1"],
    });
    expect(outcome.ok).toBe(true);
    const opts = vi.mocked(loadPlayers).mock.calls.at(-1)?.[2] as { positions: readonly string[] };
    expect(opts.positions).toContain("LB");
    expect(vi.mocked(loadAccuracy).mock.calls.at(-1)?.[2]).toEqual(["pts_ppr", "idp123"]);
    const lbSwap = vi
      .mocked(computeLineupSwap)
      .mock.calls.find((call) => call[0].candidatePosition === "LB");
    expect(lbSwap).toBeDefined();
  });
});

describe("calculateLeagueImpact: the week", () => {
  const run = () =>
    calculateLeagueImpact(fakeSupabase, {
      leagueRowId: "league-row-1",
      sleeperRosterId: 1,
      candidateSleeperIds: ["c1", "c2"],
    });

  it("reports the calendar week without asking Sleeper", async () => {
    vi.mocked(getNflState).mockClear();
    calendar.kickoffs = new Map([
      [1, "2000-09-10T00:00:00Z"],
      [2, "2999-09-17T00:00:00Z"],
    ]);
    const outcome = await run();
    expect(outcome.ok && outcome.report.league.currentWeek).toBe(2);
    expect(getNflState).not.toHaveBeenCalled();
  });

  it("says the week is unknown when both sources fail", async () => {
    vi.mocked(getNflState).mockResolvedValue(null);
    expect(await run()).toEqual({
      ok: false,
      error: "Sleeper did not tell us the current week. Try again shortly.",
    });
  });
});

describe("calculateLeagueImpact: reserve and taxi players", () => {
  it("does not call a roster full while an active spot is open", async () => {
    vi.mocked(loadRosters).mockResolvedValue([
      {
        ...MINE,
        playerSleeperIds: ["c1", "p2", "p3", "p4", "p5", "p6"],
        reserveSleeperIds: ["p5"],
        taxiSleeperIds: ["p6"],
      },
      OTHER,
    ]);
    const outcome = await calculateLeagueImpact(fakeSupabase, {
      leagueRowId: "league-row-1",
      sleeperRosterId: 1,
      candidateSleeperIds: ["c1", "c2"],
    });
    expect(outcome.ok).toBe(true);
    for (const [input] of vi.mocked(computeLineupSwap).mock.calls) {
      expect(input.mustDrop).toBe(false);
    }
    expect(JSON.stringify(outcome)).not.toContain("This roster is full");
  });
});

describe("calculateLeagueImpact: a live week that is partly locked", () => {
  const onTeam = (id: string, team: string) =>
    vi.mocked(loadPlayers).mockResolvedValue(new Map([...PLAYERS, [id, { ...candidatePlayer(id), team }]]));
  const run = async (candidateSleeperIds: string[]) => {
    const outcome = await calculateLeagueImpact(fakeSupabase, {
      leagueRowId: "league-row-1",
      sleeperRosterId: 1,
      candidateSleeperIds,
      startedTeams: ["BUF"],
    });
    if (!outcome.ok) throw new Error(outcome.error);
    return outcome.report;
  };
  const swapWeeks = () => vi.mocked(computeLineupSwap).mock.calls.map(([i]) => i.weeks);

  it("leaves the week out for every player once a compared one has started", async () => {
    onTeam("c3", "BUF");
    const report = await run(["c2", "c3"]);
    expect(swapWeeks()).toEqual([[6], [6]]);
    expect(report.impacts.map((i) => i!.weeksConsidered)).toEqual([1, 1]);
    expect(report.notices.join(" ")).toContain("count from Week 6");
  });

  it("does the same when only another player on the roster has started", async () => {
    onTeam("c1", "BUF");
    await run(["c2", "c3"]);
    expect(swapWeeks()).toEqual([[6], [6]]);
  });

  it("keeps the week when nobody involved has started", async () => {
    const report = await run(["c2", "c3"]);
    expect(swapWeeks()).toEqual([[5, 6], [5, 6]]);
    expect(report.notices.join(" ")).not.toContain("locked");
  });

  it("simulates the locked week with the lineup as it stands, with or without a rostered player", async () => {
    onTeam("c1", "BUF");
    await run(["c1", "c2"]);
    const lockedWeeks = vi
      .mocked(simulateSeason)
      .mock.calls.map(([teams]) => teams.find((t) => t.sleeperRosterId === 1)!.weeks.get(5));
    // As it stands, then without c1, then with c1, then with c2.
    expect(lockedWeeks).toHaveLength(4);
    // The lineup mock above fixes "as it stands" at 0; a swapped week is 100 or more.
    expect(lockedWeeks[0]!.mean).toBe(0);
    for (const week of lockedWeeks) expect(week).toEqual(lockedWeeks[0]);
  });

  it("says why there are no numbers when the locked week is the last one", async () => {
    onTeam("c3", "BUF");
    vi.mocked(loadLeague).mockResolvedValue({ ...LEAGUE, playoffWeekStart: 6 });
    const report = await run(["c2", "c3"]);
    expect(report.impacts).toEqual([null, null]);
    expect(report.notices.join(" ")).toContain("It is the last week we can measure");
    expect(report.notices.join(" ")).not.toContain("no weekly projections on file");
  });
});
