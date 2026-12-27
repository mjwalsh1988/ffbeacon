/**
 * The live week once games have begun, through the real optimizer and swap: a
 * starter whose game has begun keeps his slot, a benched one is no option, and
 * only the open slots are filled from players still to play.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  loadLeague: vi.fn(),
  loadRosters: vi.fn(),
  loadPlayers: vi.fn(),
  loadProjections: vi.fn(),
  simulateSeason: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/power-pulse/load", () => ({
  loadLeague: m.loadLeague,
  loadRosters: m.loadRosters,
  loadPlayers: m.loadPlayers,
  loadProjections: m.loadProjections,
  loadAccuracy: async () => new Map(),
  loadDefenseSplits: async () => new Map(),
  loadSchedule: async () => ({
    weeks: [{ week: 5, opponents: new Map([[1, 2], [2, 1]]), isFinal: false }],
    setLineups: new Map(),
  }),
}));
vi.mock("@/lib/power-pulse/settings", async () => {
  const { DEFAULT_POWER_PULSE_SETTINGS } = await import("@/lib/power-pulse/default-settings");
  return { loadPowerPulseSettings: async () => DEFAULT_POWER_PULSE_SETTINGS };
});
vi.mock("@/lib/live-week", async (original) => ({ ...(await original<object>()), resolveLiveWeek: async () => 5 }));
vi.mock("@/lib/power-pulse/simulate", async (original) => ({
  ...(await original<object>()),
  simulateSeason: m.simulateSeason,
}));

import { calculateLeagueImpact } from "./league-impact";

/** BUF played yesterday. DET has yet to play. */
const BUF = Date.now() - 24 * 3_600_000;
const PLAYERS: Record<string, [position: string, team: string, points: number]> = {
  teStarted: ["TE", "BUF", 8],
  wrBenchStarted: ["WR", "BUF", 30],
  wrOpen: ["WR", "DET", 10],
  teOpen: ["TE", "DET", 15],
  wrFree: ["WR", "DET", 14],
  wrFreeStarted: ["WR", "BUF", 25],
};
const ROSTER = ["teStarted", "wrBenchStarted", "wrOpen"];
const roster = (id: number, ids: string[]) => ({
  id: `r${id}`,
  sleeperRosterId: id,
  playerSleeperIds: ids,
  starterSleeperIds: [],
  reserveSleeperIds: [],
  taxiSleeperIds: [],
  wins: 0,
  losses: 0,
  ties: 0,
  pointsFor: 0,
  teamName: `Team ${id}`,
  ownerUserId: null,
  ownerHandle: null,
  ownerAvatarId: null,
});
const LEAGUE = {
  id: "l",
  sleeperLeagueId: "1",
  name: "L",
  season: 2026,
  status: "in_season",
  rosterPositions: ["WR", "TE", "BN", "BN"],
  scoringSettings: null,
  playoffTeams: 4,
  playoffWeekStart: 7,
  playoffRoundType: 0,
  medianMatch: false,
  chopped: false,
};
const row = (starters: (string | null)[]) => ({
  rosterId: 1,
  starters,
  points: { teStarted: 21, wrBenchStarted: 3 } as Record<string, number>,
});
let lineups: ReturnType<typeof row>[] | null;

beforeEach(() => {
  vi.clearAllMocks();
  m.loadLeague.mockResolvedValue(LEAGUE);
  m.loadRosters.mockResolvedValue([roster(1, ROSTER), roster(2, ["x"])]);
  m.loadPlayers.mockResolvedValue(
    new Map(
      Object.entries(PLAYERS).map(([id, [position, team]]) => [
        id,
        { playerId: id, sleeperId: id, name: id, position, team, injuryStatus: null, depthOrder: null },
      ]),
    ),
  );
  m.loadProjections.mockResolvedValue(
    Object.entries(PLAYERS).flatMap(([playerId, [, , p]]) =>
      [5, 6].map((week) => ({
        playerId, week, opponent: "SEA", statLine: null, ppr: p, halfPpr: p, std: p, availability: "projected",
      })),
    ),
  );
  lineups = [row(["wrOpen", "teStarted"])];
  m.simulateSeason.mockImplementation((teams: { sleeperRosterId: number }[]) =>
    new Map(teams.map((t) => [t.sleeperRosterId, { expectedWins: 0, playoffOdds: 0, titleOdds: 0 }])),
  );
});

async function run(ids: string[], startedKickoffs: Record<string, number> = { BUF }) {
  const outcome = await calculateLeagueImpact({} as never, {
    leagueRowId: "l",
    sleeperRosterId: 1,
    candidateSleeperIds: ids,
    startedKickoffs,
    liveLineups: lineups,
  });
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.report;
}
const weekOf = (report: Awaited<ReturnType<typeof run>>, i: number, week: number) =>
  report.impacts[i]!.weeks.find((w) => w.week === week);
/** This team's live week in each simulation run. */
const liveWeeks = () =>
  m.simulateSeason.mock.calls.map(
    ([teams]) => teams.find((t: { sleeperRosterId: number }) => t.sleeperRosterId === 1).weeks.get(5),
  );

describe("the live week once games have begun", () => {
  it("never replaces a starter who has played, and fills the open spot from players still to play", async () => {
    const report = await run(["teOpen", "wrFree"]);
    // The better tight end cannot take a spot that is already used.
    expect(weekOf(report, 0, 5)).toMatchObject({ startsForYou: false, pointsAdded: 0 });
    // The next week every spot is open again.
    expect(weekOf(report, 0, 6)!.startsForYou).toBe(true);
    // The 30-point receiver on the bench has played, so the open spot is wrOpen's to lose.
    expect(weekOf(report, 1, 5)!.startsForYou).toBe(true);
    expect(weekOf(report, 1, 5)!.pointsAdded).toBeGreaterThan(0);
    expect(weekOf(report, 1, 6)!.startsForYou).toBe(false);
    expect(report.notices.join(" ")).toContain("1 of this team's Week 5 starting spots is taken");
  });

  it("counts what the finished starter scored, not his projection", async () => {
    await run(["teOpen", "wrFree"]);
    const [standing] = liveWeeks();
    // 21 scored by the tight end plus the open receiver's projection.
    expect(standing.mean).toBeGreaterThan(29);
    expect(standing.mean).toBeLessThan(33);
  });

  it("adds nothing this week for a compared player who has played, and keeps the later weeks", async () => {
    const report = await run(["wrFreeStarted", "wrFree"]);
    expect(weekOf(report, 0, 5)).toMatchObject({ startsForYou: false, pointsAdded: 0, gameStarted: true });
    expect(weekOf(report, 1, 5)!.gameStarted).toBeUndefined();
    expect(report.impacts.map((i) => i!.weeksConsidered)).toEqual([1, 2]);
    expect(report.notices.join(" ")).toContain("already started for wrFreeStarted");
  });

  it("does not take a finished starter's points away from the team that has him", async () => {
    await run(["teStarted", "wrFree"]);
    const means = liveWeeks().map((w) => w.mean);
    // As it stands, without him, and with him: one and the same.
    expect(means[1]).toBeCloseTo(means[0], 6);
    expect(means[2]).toBeCloseTo(means[0], 6);
  });

  it("leaves an empty spot open", async () => {
    lineups = [row(["wrOpen", null])];
    const report = await run(["teOpen", "wrFree"]);
    expect(weekOf(report, 0, 5)!.startsForYou).toBe(true);
  });

  it("skips the week when everyone compared has played it", async () => {
    const report = await run(["teStarted", "wrFreeStarted"]);
    expect(report.impacts.map((i) => i!.weeksConsidered)).toEqual([1, 1]);
    expect(report.notices.join(" ")).toContain("count from Week 6");
  });

  it("skips the week when no lineup from after the kickoff could be read", async () => {
    lineups = null;
    const report = await run(["teOpen", "wrFree"]);
    expect(report.impacts.map((i) => i!.weeksConsidered)).toEqual([1, 1]);
    expect(report.notices.join(" ")).toContain("could not read this team's current lineup");
  });

  it("still gives numbers in the last week", async () => {
    m.loadLeague.mockResolvedValue({ ...LEAGUE, playoffWeekStart: 6 });
    const report = await run(["teOpen", "wrFree"]);
    expect(weekOf(report, 1, 5)!.startsForYou).toBe(true);
  });

  it("cuts a benched player who has played before one still in the lineup", async () => {
    m.loadLeague.mockResolvedValue({ ...LEAGUE, playoffWeekStart: 6, rosterPositions: ["WR", "TE", "BN"] });
    const report = await run(["wrFree", "teOpen"]);
    expect(report.impacts[0]).toMatchObject({ dropName: "wrBenchStarted", dropCostPerWeek: 0 });
    expect(report.impacts[1]!.netPointsPerWeek).toBe(0);
  });

  it("answers nothing to add, not no projections, for a started player in the last week", async () => {
    m.loadLeague.mockResolvedValue({ ...LEAGUE, playoffWeekStart: 6 });
    const report = await run(["wrFreeStarted", "wrFree"]);
    expect(report.impacts[0]).toMatchObject({ weeksConsidered: 0, netPointsPerWeek: 0, dropName: null });
    expect(report.impacts[1]).not.toBeNull();
    expect(report.notices.join(" ")).not.toContain("no weekly projections");
  });

  it("holds a spot whose starter is on no stored roster", async () => {
    // Added and started since the last sync, and his game has begun.
    lineups = [row(["wrOpen", "teFreeStarted"])];
    const players = await m.loadPlayers();
    m.loadPlayers.mockImplementation(async (_: unknown, ids: string[]) =>
      new Map([
        ...players,
        ...(ids.includes("teFreeStarted")
          ? [["teFreeStarted", { ...players.get("teStarted"), playerId: "teFreeStarted", sleeperId: "teFreeStarted" }]]
          : []),
      ] as never),
    );
    expect(weekOf(await run(["teOpen", "wrFree"]), 0, 5)!.startsForYou).toBe(false);
    // The same when we have no record of him at all.
    lineups = [row(["wrOpen", "unknown"])];
    expect(weekOf(await run(["teOpen", "wrFree"]), 0, 5)!.startsForYou).toBe(false);
  });

  it("holds no spot in best ball", async () => {
    m.loadLeague.mockResolvedValue({ ...LEAGUE, bestBall: true });
    const report = await run(["teOpen", "wrFree"]);
    expect(weekOf(report, 0, 5)!.startsForYou).toBe(true);
  });
});
