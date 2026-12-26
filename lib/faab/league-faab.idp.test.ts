import { describe, expect, it, vi } from "vitest";

/** In a league with defenders, every rival is counted with theirs, like the reader. */

vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));
vi.mock("@/lib/supabase/server", () => ({
  createCachedReadClient: () => ({}),
  createAdminClient: () => ({}),
}));
vi.mock("@/lib/live-week", () => ({ resolveLiveWeek: async () => 10 }));
vi.mock("@/lib/projections/source", () => ({
  resolveProjectionSourceForWindow: async () => "sleeper",
}));
vi.mock("@/lib/power-pulse/settings", async () => {
  const { DEFAULT_POWER_PULSE_SETTINGS } = await import("@/lib/power-pulse/default-settings");
  return {
    loadPowerPulseSettings: async () => ({
      ...DEFAULT_POWER_PULSE_SETTINGS,
      idp: { ...DEFAULT_POWER_PULSE_SETTINGS.idp, enabled: true },
    }),
  };
});

const fixture = vi.hoisted(() => {
  const TEAMS = [1, 2, 3, 4];
  const POSITIONS = ["QB", "RB", "WR", "DL", "LB", "DB"] as const;
  const BASE: Record<string, number> = { QB: 18, RB: 11, WR: 13, DL: 8, LB: 11, DB: 9 };
  const players = new Map<string, Record<string, unknown>>();
  const projections: unknown[] = [];
  const add = (id: string, position: string, points: number, injuryStatus: string | null) => {
    players.set(id, {
      playerId: id,
      sleeperId: id,
      name: id,
      position,
      team: null,
      injuryStatus,
      depthOrder: null,
      eligible: [position],
    });
    const defender = position === "DL" || position === "LB" || position === "DB";
    for (let week = 10; week <= 18; week += 1) {
      projections.push({
        playerId: id,
        week,
        opponent: null,
        availability: "projected",
        // Defenders score from the stat line under the league's own rules.
        statLine: defender ? { idp_tkl_solo: points } : { rec_yd: points * 10 },
        ppr: defender ? null : points,
        halfPpr: defender ? null : points,
        std: defender ? null : points,
      });
    }
  };
  for (const team of TEAMS) {
    for (const position of POSITIONS) {
      // My linebacker is doubtful but still projected, so he still starts.
      const status = team === 1 && position === "LB" ? "DOUBTFUL" : null;
      add(`${position}${team}`, position, BASE[position], status);
    }
  }
  add("claim", "RB", 16, null);
  const rosters = TEAMS.map((team) => ({
    sleeperRosterId: team,
    playerSleeperIds: POSITIONS.map((p) => `${p}${team}`),
    starterSleeperIds: [],
    reserveSleeperIds: [],
    taxiSleeperIds: [],
    wins: 5,
    losses: 4,
    ties: 0,
    pointsFor: 900,
  }));
  const pairings = [
    [1, 2, 3, 4],
    [1, 3, 2, 4],
    [1, 4, 2, 3],
    [1, 2, 3, 4],
    [1, 3, 2, 4],
  ];
  const weeks = pairings.map(([a, b, c, d], i) => ({
    week: 10 + i,
    isFinal: false,
    opponents: new Map([
      [a, b],
      [b, a],
      [c, d],
      [d, c],
    ]),
  }));
  const league = { chopped: false };
  return { TEAMS, players, projections, rosters, weeks, league };
});

vi.mock("@/lib/power-pulse/load", () => ({
  loadLeague: async () => ({
    season: 2026,
    sleeperLeagueId: "x",
    name: "IDP",
    chopped: fixture.league.chopped,
    playoffWeekStart: 15,
    playoffTeams: 2,
    playoffRoundType: 0,
    medianMatch: false,
    rosterPositions: ["QB", "RB", "WR", "DL", "LB", "DB", "BN"],
    scoringSettings: { rec_yd: 0.1, rec_td: 6, idp_tkl_solo: 1 },
  }),
  loadRosters: async () => fixture.rosters,
  loadPlayers: async () => fixture.players,
  loadProjections: async () => fixture.projections,
  loadAccuracy: async () => new Map(),
  loadDefenseSplits: async () => new Map(),
  loadSchedule: async () => ({ weeks: fixture.weeks, setLineups: new Map() }),
}));
vi.mock("./league-chopped", async (original) => ({
  ...(await original<object>()),
  loadAliveRosterIds: async () => fixture.TEAMS,
  loadSeasonPoints: async () => new Map(fixture.TEAMS.map((team) => [team, 900])),
}));
vi.mock("./league-load", async (original) => ({
  ...(await original<object>()),
  loadLeagueMoney: async () => ({
    totalBudget: 100,
    minBid: 0,
    sleeperType: 0,
    budgets: fixture.TEAMS.map((team) => ({ sleeperRosterId: team, remaining: 100 })),
  }),
  loadTeamNames: async () => new Map(),
  loadLeagueValueContext: async () => ({
    formatConfigId: null,
    valueSourceSlug: null,
    isKeeperLeague: false,
  }),
  loadPlayerValues: async () => new Map(),
  loadEliteValue: async () => null,
  loadGameLogs: async () => [],
  loadPositionalFinishes: async () => [],
  loadTeamDepth: async () => [],
  loadAuctionHistory: async () => [],
}));
vi.mock("./priors-read", async (original) => ({
  ...(await original<object>()),
  loadPriorCellsCached: async () => [],
}));
vi.mock("@/lib/league-positional-war-data", () => ({ loadPositionalWarView: async () => null }));

import { DEFAULT_FAAB_SETTINGS } from "./default-settings";
import { calculateLeagueFaab } from "./league-faab";

describe("a league bid with defenders", () => {
  it("counts every rival's defenders in the odds and the injured starters", async () => {
    const result = await calculateLeagueFaab({} as never, {
      leagueRowId: "l",
      sleeperRosterId: 1,
      candidateSleeperId: "claim",
      needLevel: "medium",
      settings: DEFAULT_FAAB_SETTINGS,
    } as never);
    if (!result.ok) throw new Error(result.error);
    const { marginal, injuredStarters } = result.report;
    if (!marginal) throw new Error("no lineup figures");
    // Four identical rosters and two playoff spots: an even shot before the claim.
    expect(marginal.playoffOddsBefore).toBeGreaterThan(35);
    expect(marginal.playoffOddsBefore).toBeLessThan(65);
    expect(marginal.playoffOddsAfter).toBeGreaterThan(marginal.playoffOddsBefore as number);
    expect(injuredStarters.map((s) => s.name)).toEqual(["LB1"]);
  });

  it("counts every rival's defenders in chopped survival", async () => {
    fixture.league.chopped = true;
    const result = await calculateLeagueFaab({} as never, {
      leagueRowId: "l",
      sleeperRosterId: 1,
      candidateSleeperId: "claim",
      needLevel: "medium",
      settings: DEFAULT_FAAB_SETTINGS,
    } as never);
    if (!result.ok) throw new Error(result.error);
    // Four identical rosters: about a one in four chance of being cut this week.
    const risk = result.report.chopped?.before.pChoppedThisWeek ?? 0;
    expect(risk).toBeGreaterThan(0.15);
    expect(risk).toBeLessThan(0.35);
  });
});
