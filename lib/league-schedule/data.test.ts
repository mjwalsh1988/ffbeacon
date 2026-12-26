import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_POWER_PULSE_SETTINGS } from "@/lib/power-pulse/default-settings";
import { loadMatchupDetail, loadScheduleBoard } from "./data";

const m = vi.hoisted(() => ({ loadLeague: vi.fn(), loadRosters: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/sleeper", () => ({
  getNflState: async () => null,
  getNflHomeAwayMap: async () => null,
}));
vi.mock("@/lib/nfl-game-environment", () => ({
  ODDS_SOURCE_SLUG: "odds",
  loadGameEnvironment: async () => ({ byTeam: new Map() }),
}));
vi.mock("@/lib/projections/source", () => ({
  resolveProjectionSourceForWindow: async () => "sleeper",
}));
vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: async () => DEFAULT_POWER_PULSE_SETTINGS,
}));
vi.mock("@/lib/power-pulse/project", () => ({
  reliabilityMultiplier: () => 1,
  projectPlayerWeek: () => ({ points: 10, sigma: 2, opponentMultiplier: 1 }),
}));
vi.mock("@/lib/power-pulse/load", () => ({
  NAMING_POSITIONS: ["QB"],
  loadLeague: m.loadLeague,
  loadRosters: m.loadRosters,
  loadPlayers: async (_db: unknown, ids: string[]) =>
    new Map(
      ids.map((id) => [
        id,
        { playerId: `p-${id}`, sleeperId: id, name: id, position: "QB", team: "BUF", injuryStatus: null },
      ]),
    ),
  projectablePlayerIds: (players: Map<string, { playerId: string }>) =>
    [...players.values()].map((p) => p.playerId),
  loadProjections: async () => [],
  loadAccuracy: async () => new Map(),
  loadDefenseSplits: async () => new Map(),
}));

/** What each league_matchups read asked for: its columns and its week. */
const reads: Array<{ columns: string; week: number | null }> = [];

/** A query that answers with its table's rows, filtered only by week. */
function client(tables: Record<string, unknown[]>) {
  const from = (table: string) => {
    const read = { columns: "", week: null as number | null };
    if (table === "league_matchups") reads.push(read);
    const chain: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown) =>
        resolve({
          data: (tables[table] ?? []).filter(
            (r) => read.week === null || (r as { week: number }).week === read.week,
          ),
          error: null,
        }),
    };
    chain.select = (columns: string) => {
      read.columns = columns;
      return chain;
    };
    chain.eq = (column: string, value: number) => {
      if (column === "week") read.week = value;
      return chain;
    };
    chain.order = () => chain;
    return chain;
  };
  return { from } as never;
}

/** Roster 2 was chopped in week 12 and Sleeper still shows its old starter. */
function matchupRow(week: number, rosterId: number, isFinal: boolean) {
  return {
    week,
    sleeper_roster_id: rosterId,
    matchup_id: 1,
    points: isFinal ? 90 + rosterId : 0,
    is_final: isFinal,
    starter_ids: [`qb${rosterId}`],
    starter_points: [0],
    player_points: {},
    metadata: {},
  };
}

const weekCache = [{ week: 13, mean: 100, sigma: 10 }];

const tables = {
  league_matchups: [
    matchupRow(12, 1, true),
    matchupRow(12, 2, true),
    matchupRow(13, 1, false),
    matchupRow(13, 2, false),
  ],
  rosters: [1, 2].map((id) => ({
    id: `r${id}`,
    sleeper_roster_id: id,
    owner_user_id: `u${id}`,
    co_owners: id === 1 ? ["u9"] : [],
    wins: 0,
    losses: 0,
    ties: 0,
    points_for: 0,
    eliminated: id === 2 ? 12 : 0,
  })),
  league_users: [{ sleeper_user_id: "u9", display_name: "Helper", team_name: null, avatar: null }],
  league_power_pulse_cache: [
    { roster_id: "r1", weekly: weekCache, chopped: true },
    { roster_id: "r2", weekly: weekCache, chopped: true },
  ],
};

beforeEach(() => {
  m.loadLeague.mockResolvedValue({
    chopped: true,
    scoringSettings: null,
    rosterPositions: ["QB"],
    playoffRoundType: 0,
    playoffTeams: 6,
  });
  m.loadRosters.mockResolvedValue(
    [1, 2].map((id) => ({
      id: `r${id}`,
      sleeperRosterId: id,
      teamName: `Team ${id}`,
      ownerHandle: null,
      ownerAvatarId: null,
      wins: 0,
      losses: 0,
      ties: 0,
      playerSleeperIds: id === 2 ? ["qb2"] : ["qb1"],
      starterSleeperIds: [],
      reserveSleeperIds: [],
      taxiSleeperIds: [],
      eliminatedWeek: id === 2 ? 12 : null,
    })),
  );
});

describe("loadScheduleBoard in a chopped league", () => {
  const load = () =>
    loadScheduleBoard(client(tables), {
      leagueRowId: "l1",
      season: 2026,
      playoffWeekStart: 15,
      currentWeek: 13,
    });

  it("gives a team that is out no projection and keeps the live one's", async () => {
    const board = await load();
    const game = board.weeks.find((w) => w.week === 13)!.matchups[0];
    expect(game.home.projectedSet).toBe(10);
    expect(game.home.outWeek).toBeNull();
    expect(game.away).toMatchObject({
      outWeek: 12,
      projectedSet: null,
      projectedOptimal: null,
      sigma: null,
      actual: null,
    });
  });

  it("keeps the score of the week the team was chopped in", async () => {
    const board = await load();
    const game = board.weeks.find((w) => w.week === 12)!.matchups[0];
    expect(game.away).toMatchObject({ outWeek: null, actual: 92 });
  });

  it("carries the elimination week and co-owner names on the teams", async () => {
    const board = await load();
    expect(board.teams[0].coOwnerUsernames).toEqual(["Helper"]);
    expect(board.teams.map((t) => t.eliminatedWeek)).toEqual([null, 12]);
  });
});

// Tuesday: the calendar is on week 14, Sleeper has not closed week 13, and the
// Power Pulse cache was graded for week 13.
describe("a week with points that is not stamped final yet", () => {
  const scored = (rosterId: number, points: number) => ({
    ...matchupRow(13, rosterId, false),
    points,
    player_points: { [`qb${rosterId}`]: points },
  });
  const tuesday = {
    ...tables,
    league_matchups: [scored(1, 101.5), scored(3, 88)],
    rosters: [1, 3].map((id) => ({ ...tables.rosters[0], id: `r${id}`, sleeper_roster_id: id })),
    league_power_pulse_cache: [1, 3].map((id) => ({
      roster_id: `r${id}`,
      weekly: [...weekCache, { week: 14, mean: 99, sigma: 10 }],
      lineup_points_lost: 7,
      through_week: 12,
    })),
  };
  const open = { ...tuesday, league_matchups: [...tuesday.league_matchups, matchupRow(14, 1, false)] };

  beforeEach(() => {
    m.loadLeague.mockResolvedValue({
      chopped: false,
      scoringSettings: null,
      rosterPositions: ["QB"],
      playoffRoundType: 0,
      playoffTeams: 6,
    });
    m.loadRosters.mockResolvedValue(
      [1, 3].map((id) => ({
        id: `r${id}`,
        sleeperRosterId: id,
        teamName: `Team ${id}`,
        ownerHandle: null,
        ownerAvatarId: null,
        wins: 0,
        losses: 0,
        ties: 0,
        playerSleeperIds: [`qb${id}`],
        starterSleeperIds: [],
        reserveSleeperIds: [],
        taxiSleeperIds: [],
        eliminatedWeek: null,
      })),
    );
  });

  const board = (currentWeek: number, source: typeof tuesday = open) =>
    loadScheduleBoard(client(source), {
      leagueRowId: "l1",
      season: 2026,
      playoffWeekStart: 15,
      currentWeek,
    });

  it("shows the stored points as the score, not the best lineup", async () => {
    const week = (await board(14)).weeks.find((w) => w.week === 13)!;
    expect(week).toMatchObject({ isFinal: false, isCurrent: false, awaitingFinal: true });
    expect(week.matchups[0]).toMatchObject({ isFinal: false, awaitingFinal: true, homeWinProb: null });
    expect(week.matchups[0].home).toMatchObject({
      actual: 101.5,
      projectedOptimal: null,
      sigma: null,
      pointsLeftOnBench: null,
      won: false,
    });
  });

  it("shows bench points only for the week the cache was graded for", async () => {
    const next = (await board(14)).weeks.find((w) => w.week === 14)!;
    expect(next.matchups[0].home.pointsLeftOnBench).toBeNull();
    const live = (await board(13, tuesday)).weeks.find((w) => w.week === 13)!;
    expect(live.awaitingFinal).toBeUndefined();
    expect(live.matchups[0].home.pointsLeftOnBench).toBe(7);
  });

  it("gives the matchup page the score and no win chance", async () => {
    const result = await loadMatchupDetail(client(tuesday), {} as never, {
      leagueRowId: "l1",
      season: 2026,
      week: 13,
      sleeperRosterId: 1,
      currentWeek: 14,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.view).toMatchObject({
      isFinal: false,
      awaitingFinal: true,
      resultsVisible: true,
      homeWinProb: null,
    });
    expect(result.view.home).toMatchObject({ scoredTotal: 101.5, actualTotal: null });
  });
});

describe("loadMatchupDetail in a chopped league", () => {
  const load = (week: number) =>
    loadMatchupDetail(
      client({
        ...tables,
        league_matchups: tables.league_matchups.filter((r) => r.week === week),
      }),
      {} as never,
      { leagueRowId: "l1", season: 2026, week, sleeperRosterId: 1, currentWeek: 13 },
    );

  it("gives the out side null totals, not zero, and no players", async () => {
    const result = await load(13);
    if (!result.ok) throw new Error(result.reason);
    expect(result.view.home.projectedTotal).toBe(10);
    expect(result.view.away).toMatchObject({
      outWeek: 12,
      projectedTotal: null,
      optimalTotal: null,
      actualTotal: null,
      scoredTotal: null,
      pointsLeftOnBench: null,
      benchUpgrades: [],
    });
    expect(result.view.away!.slots.every((s) => s.player === null)).toBe(true);
  });

  it("leaves the chop week as it was played", async () => {
    const result = await load(12);
    if (!result.ok) throw new Error(result.reason);
    expect(result.view.away?.outWeek).toBeUndefined();
    expect(result.view.away?.actualTotal).toBe(92);
  });
});

describe("loadScheduleBoard reads", () => {
  it("reads the lineups for the week in play only", async () => {
    reads.length = 0;
    await loadScheduleBoard(client(tables), {
      leagueRowId: "l1",
      season: 2026,
      playoffWeekStart: 15,
      currentWeek: 13,
    });
    expect(reads).toEqual([
      { columns: "week, sleeper_roster_id, matchup_id, points, is_final", week: null },
      { columns: "sleeper_roster_id, starter_ids, starter_points, player_points, metadata", week: 13 },
    ]);
  });

  it("finds the week in play from the rows when there is no NFL state", async () => {
    reads.length = 0;
    const board = await loadScheduleBoard(client(tables), {
      leagueRowId: "l1",
      season: 2026,
      playoffWeekStart: 15,
      currentWeek: null,
    });
    expect(reads.map((r) => r.week)).toEqual([null, board.currentWeek]);
    expect(board.weeks.find((w) => w.week === 13)!.matchups[0].home.projectedSet).toBe(10);
  });
});

describe("loadMatchupDetail in a two-week round", () => {
  const two = {
    ...tables,
    league_matchups: [15, 16].flatMap((week) => [
      matchupRow(week, 1, true),
      matchupRow(week, 3, true),
    ]),
    rosters: [],
  };
  const load = (week: number, rows = two) => {
    m.loadLeague.mockResolvedValue({
      chopped: false,
      scoringSettings: null,
      rosterPositions: ["QB"],
      playoffWeekStart: 15,
      playoffRoundType: 2,
      playoffTeams: 6,
    });
    m.loadRosters.mockResolvedValue(
      [1, 3].map((id) => ({
        id: `r${id}`,
        sleeperRosterId: id,
        teamName: `Team ${id}`,
        wins: 0,
        losses: 0,
        ties: 0,
        playerSleeperIds: [],
        starterSleeperIds: [],
        reserveSleeperIds: [],
        taxiSleeperIds: [],
        eliminatedWeek: null,
      })),
    );
    return loadMatchupDetail(client(rows), {} as never, {
      leagueRowId: "l1",
      season: 2026,
      week,
      sleeperRosterId: 1,
      currentWeek: 17,
    });
  };

  it("marks the first week, with no earlier points", async () => {
    const result = await load(15);
    if (!result.ok) throw new Error(result.reason);
    expect(result.view.round).toEqual({ leg: 1, first: null, firstPending: false });
  });

  it("carries the first week's points into the second", async () => {
    const result = await load(16);
    if (!result.ok) throw new Error(result.reason);
    expect(result.view.round).toEqual({
      leg: 2,
      first: { home: 91, away: 93 },
      firstPending: false,
    });
  });

  it("says the first week is pending when it is stored and not final", async () => {
    const result = await load(16, {
      ...two,
      league_matchups: [15, 16].flatMap((week) => [
        matchupRow(week, 1, false),
        matchupRow(week, 3, false),
      ]),
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.view.round).toEqual({ leg: 2, first: null, firstPending: true });
  });
});
