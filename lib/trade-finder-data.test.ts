import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * What the finder is handed, in season and after it. The reads are faked; the
 * season decision (lib/trade-finder/league-gate.ts) and the engine are real.
 */
const mocks = vi.hoisted(() => ({
  cards: vi.fn(),
  pulse: vi.fn(),
  projections: vi.fn(),
  week: vi.fn(() => 10),
  settings: vi.fn((): Record<string, number> => ({})),
}));

vi.mock("@/lib/sleeper", async (original) => ({
  ...(await original<typeof import("@/lib/sleeper")>()),
  getNflState: vi.fn(async () => ({ season: "2026", week: 10, season_type: "regular" })),
}));
vi.mock("@/lib/league-matchups", () => ({
  MAX_MATCHUP_WEEK: 18,
  resolveCurrentWeek: () => mocks.week(),
}));
vi.mock("@/lib/nfl-week", () => ({
  liveWeekFromKickoffs: () => 10,
  loadLastKickoffByWeek: vi.fn(async () => new Map()),
}));
vi.mock("@/lib/league-format-resolution", () => ({
  resolveLeagueContext: vi.fn(async () => ({
    coverage: "full",
    formatConfigId: "f1",
    sourceSlug: "ffbeacon",
    sourceDisplay: "FF Beacon",
    formatDisplay: "Dynasty PPR",
    pickSource: null,
    derived: { league_type: "dynasty" },
  })),
}));
vi.mock("@/lib/league-view-data", () => ({ loadLeagueTeamCards: mocks.cards }));
vi.mock("@/lib/league-power-pulse-data", () => ({ loadPowerPulseView: mocks.pulse }));
vi.mock("@/lib/projections/read", () => ({ loadAdjustedProjections: mocks.projections }));
vi.mock("@/lib/league-pick-position", () => ({
  NO_PICK_POSITIONS: { resolve: () => null },
  buildPickPositionResolver: vi.fn(async () => ({ resolve: () => null })),
}));
vi.mock("@/lib/source", () => ({
  getAvailableSources: vi.fn(async () => [{ slug: "ffbeacon", display_name: "FF Beacon" }]),
}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/server", () => ({ createCachedReadClient: () => ({}) }));
vi.mock("@/lib/draft-pick-snapshot", () => ({
  loadLatestPickSnapshot: vi.fn(async () => ({
    rows: [{ season: 2027, round: 1, pick_position: "mid", value: 2500 }],
  })),
}));

import { loadLatestPickSnapshot } from "@/lib/draft-pick-snapshot";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { loadTradeFinderLeague } from "./trade-finder-data";
import { findTrades } from "./trade-finder/engine";

/** Answers any chain with one result, per table. */
function client(status: string) {
  const results: Record<string, unknown> = {
    leagues: {
      id: "row",
      sleeper_league_id: "1",
      name: "League",
      season: 2026,
      status,
      roster_positions: ["RB", "WR", "BN"],
      scoring_settings: { rec: 1 },
      metadata: { league_id: "1", status, settings: { type: 2, ...mocks.settings() } },
    },
    rosters: [1, 2].map((id) => ({ sleeper_roster_id: id, owner_user_id: `u${id}` })),
    players: [],
    league_matchups: [{ week: 18 }],
    player_value_trends: { current_value: 9000 },
  };
  return {
    from(table: string) {
      const answer = { data: results[table], error: null };
      const chain: unknown = new Proxy(
        {},
        {
          get: (_t, key) =>
            key === "then"
              ? (resolve: (v: unknown) => void) => resolve(answer)
              : () => chain,
        },
      );
      return chain;
    },
  } as unknown as Parameters<typeof loadTradeFinderLeague>[0];
}

const player = (id: string, position: string, value: number) => ({
  id,
  sleeper_id: `s-${id}`,
  full_name: id,
  position,
  team: "DET",
  value,
});

function card(rosterId: number, players: ReturnType<typeof player>[]) {
  return {
    sleeperRosterId: rosterId,
    ownerSleeperUsername: `user${rosterId}`,
    coOwnerUsernames: [],
    teamName: `Team ${rosterId}`,
    players,
    trends: Object.fromEntries(players.map((p) => [p.id, { current_value: p.value }])),
    draftPicks:
      rosterId === 1
        ? [{ season: 2027, round: 1, original_roster_id: 1, pick_position: null }]
        : [],
    rosterIdToOwnerUsername: {},
    rosterIdToTeamName: {},
  };
}

const pulseTeam = (rosterId: number) => ({
  sleeperRosterId: rosterId,
  status: { key: "competitor", phrase: "Contender" },
  pulseRank: rosterId,
  valueRank: 3 - rosterId,
  projectedWins: 8,
  playoffOdds: 0.6,
  titleOdds: 0.1,
  chopped: false,
  weekly: [{ week: 10, mean: 100, sigma: 20 }],
  playoff: null,
});

const load = (status: string) =>
  loadTradeFinderLeague(client(status), {
    sleeperLeagueId: "1",
    sourceSlug: "ffbeacon",
    identity: { rosterId: 1 },
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.cards.mockResolvedValue([
    card(1, [player("myRb", "RB", 5000), player("myRb2", "RB", 4000), player("myWr", "WR", 1000)]),
    card(2, [player("thWr", "WR", 4200), player("thWr2", "WR", 3800), player("thRb", "RB", 900)]),
  ]);
  mocks.pulse.mockResolvedValue({ throughWeek: 9, teams: [pulseTeam(1), pulseTeam(2)] });
  mocks.projections.mockImplementation(async (args: { playerIds: string[] }) => ({
    byPlayer: new Map(args.playerIds.map((id, i) => [id, { perWeek: 10 + i }])),
  }));
});

describe("loadTradeFinderLeague, in season", () => {
  it("hands the engine the same figures as before", async () => {
    // seasonComplete is the one field added after the snapshot was taken.
    const { seasonComplete, ...league } = (await load("in_season"))!;
    expect(seasonComplete).toBe(false);
    expect(league).toMatchInlineSnapshot(`
      {
        "allowPicks": true,
        "formatDisplay": "Dynasty PPR",
        "hasPlayoffs": false,
        "isDynasty": true,
        "leagueKind": "dynasty",
        "leagueName": "League",
        "leagueRowId": "row",
        "lineupWindow": {
          "fromWeek": 10,
          "toWeek": 15,
        },
        "myRosterId": 1,
        "outRosterIds": [],
        "pickSourceDisplay": null,
        "poolMax": 9000,
        "season": 2026,
        "seasonDone": false,
        "seasonGate": {
          "state": "open",
        },
        "sleeperLeague": {
          "league_id": "1",
          "settings": {
            "type": 2,
          },
          "status": "in_season",
        },
        "sleeperLeagueId": "1",
        "sourceDisplay": "FF Beacon",
        "startingSlots": [
          "RB",
          "WR",
        ],
        "teams": [
          {
            "ownerHandle": "user1",
            "picks": [
              {
                "hasValue": true,
                "isOwnPick": true,
                "key": "pick:2027:1:1",
                "label": "2027 R1 Mid (own pick)",
                "originalOwnerHandle": null,
                "originalRosterId": 1,
                "originalTeamName": null,
                "pickPosition": "mid",
                "positionEstimated": true,
                "round": 1,
                "season": 2027,
                "value": 2500,
              },
            ],
            "players": [
              {
                "age": null,
                "hasValue": true,
                "isInactive": false,
                "name": "myRb",
                "playerId": "myRb",
                "position": "RB",
                "projPoints": 10,
                "sleeperId": "s-myRb",
                "team": "DET",
                "value": 5000,
              },
              {
                "age": null,
                "hasValue": true,
                "isInactive": false,
                "name": "myRb2",
                "playerId": "myRb2",
                "position": "RB",
                "projPoints": 11,
                "sleeperId": "s-myRb2",
                "team": "DET",
                "value": 4000,
              },
              {
                "age": null,
                "hasValue": true,
                "isInactive": false,
                "name": "myWr",
                "playerId": "myWr",
                "position": "WR",
                "projPoints": 12,
                "sleeperId": "s-myWr",
                "team": "DET",
                "value": 1000,
              },
            ],
            "pulse": {
              "chopOdds": null,
              "chopWeek": null,
              "playoffOdds": 0.6,
              "projectedWins": 8,
              "remainingGames": 0,
              "titleOdds": 0.1,
              "winsPerPoint": null,
            },
            "pulseRank": 1,
            "rosterId": 1,
            "statusKey": "competitor",
            "statusLabel": "Contender",
            "teamName": "Team 1 (@user1)",
            "valueRank": 2,
          },
          {
            "ownerHandle": "user2",
            "picks": [],
            "players": [
              {
                "age": null,
                "hasValue": true,
                "isInactive": false,
                "name": "thWr",
                "playerId": "thWr",
                "position": "WR",
                "projPoints": 13,
                "sleeperId": "s-thWr",
                "team": "DET",
                "value": 4200,
              },
              {
                "age": null,
                "hasValue": true,
                "isInactive": false,
                "name": "thWr2",
                "playerId": "thWr2",
                "position": "WR",
                "projPoints": 14,
                "sleeperId": "s-thWr2",
                "team": "DET",
                "value": 3800,
              },
              {
                "age": null,
                "hasValue": true,
                "isInactive": false,
                "name": "thRb",
                "playerId": "thRb",
                "position": "RB",
                "projPoints": 15,
                "sleeperId": "s-thRb",
                "team": "DET",
                "value": 900,
              },
            ],
            "pulse": {
              "chopOdds": null,
              "chopWeek": null,
              "playoffOdds": 0.6,
              "projectedWins": 8,
              "remainingGames": 0,
              "titleOdds": 0.1,
              "winsPerPoint": null,
            },
            "pulseRank": 2,
            "rosterId": 2,
            "statusKey": "competitor",
            "statusLabel": "Contender",
            "teamName": "Team 2 (@user2)",
            "valueRank": 1,
          },
        ],
      }
    `);
  });
});

describe("loadTradeFinderLeague, the projection window", () => {
  afterEach(() => mocks.settings.mockReturnValue({}));
  const windowFor = async (week: number, throughWeek: number | null) => {
    mocks.week.mockReturnValueOnce(week);
    mocks.pulse.mockResolvedValueOnce(
      throughWeek === null ? null : { throughWeek, teams: [pulseTeam(1), pulseTeam(2)] },
    );
    return (await load("in_season"))!.lineupWindow;
  };

  it("starts at the current week with no Power Pulse rows, or old ones", async () => {
    mocks.settings.mockReturnValue({ playoff_week_start: 17, playoff_teams: 2 });
    expect(await windowFor(10, null)).toEqual({ fromWeek: 10, toWeek: 15 });
    expect(await windowFor(10, 4)).toEqual({ fromWeek: 10, toWeek: 15 });
    expect(mocks.projections.mock.calls.at(-1)![0]).toMatchObject({ fromWeek: 10 });
  });

  it("starts after the last scored week when that is later", async () => {
    mocks.settings.mockReturnValue({ playoff_week_start: 17, playoff_teams: 2 });
    expect(await windowFor(10, 10)).toEqual({ fromWeek: 11, toWeek: 16 });
  });

  it.each([17, 18])("stops at week %i in a league that ends there", async (last) => {
    mocks.settings.mockReturnValue({ playoff_week_start: last, playoff_teams: 2 });
    expect(await windowFor(15, null)).toEqual({ fromWeek: 15, toWeek: last });
    expect(mocks.projections.mock.calls.at(-1)![0]).toMatchObject({ toWeek: last });
    expect(await windowFor(last, null)).toEqual({ fromWeek: last, toWeek: last });
  });

  it("runs a league with no playoffs to its last stored week", async () => {
    mocks.settings.mockReturnValue({ playoff_week_start: 0 });
    expect(await windowFor(10, null)).toEqual({ fromWeek: 10, toWeek: 15 });
    expect(await windowFor(18, null)).toEqual({ fromWeek: 18, toWeek: 18 });
    expect(await windowFor(19, null)).toBeUndefined();
  });

  it("has no window once the league's last week is behind", async () => {
    mocks.settings.mockReturnValue({ playoff_week_start: 17, playoff_teams: 2 });
    expect(await windowFor(18, null)).toBeUndefined();
    expect(await windowFor(19, null)).toBeUndefined();
  });
});

describe("loadTradeFinderLeague, a source with no pick values", () => {
  it("prices the picks on FF Beacon and names it", async () => {
    vi.mocked(resolveLeagueContext).mockResolvedValueOnce({
      coverage: "exact",
      formatConfigId: "f1",
      sourceSlug: "other",
      sourceDisplay: "Other",
      derived: { league_type: "dynasty" },
    } as unknown as Awaited<ReturnType<typeof resolveLeagueContext>>);
    vi.mocked(loadLatestPickSnapshot).mockResolvedValueOnce({ capturedAt: null, rows: [] });
    const league = (await load("in_season"))!;
    expect(league).toMatchObject({ sourceDisplay: "Other", pickSourceDisplay: "FF Beacon" });
    expect(league.teams[0].picks[0]).toMatchObject({ value: 2500, hasValue: true });
  });
});

describe("loadTradeFinderLeague, a finished dynasty season", () => {
  it("carries no projection figures and ranks on value alone", async () => {
    // Without projections each team's top three by value are held, so go deeper.
    const deep = (side: string, position: string) =>
      [3000, 2900, 2800, 2000, 1900, 1800].map((v, i) => player(side + i, position, v));
    mocks.cards.mockResolvedValue([card(1, deep("mine", "RB")), card(2, deep("theirs", "WR"))]);
    const league = (await load("complete"))!;
    expect(mocks.projections).not.toHaveBeenCalled();
    expect(league).toMatchObject({ seasonComplete: true, seasonDone: true });
    expect(league.lineupWindow).toBeUndefined();
    for (const team of league.teams) {
      expect(team).toMatchObject({ pulse: null, statusKey: null, statusLabel: null, pulseRank: null });
      expect(team.players.every((p) => p.projPoints === null)).toBe(true);
    }
    expect(league.teams.map((t) => t.valueRank)).toEqual([2, 1]);

    const result = findTrades({
      myRosterId: 1,
      teams: league.teams,
      startingSlots: league.startingSlots,
      isDynasty: true,
      leagueKind: league.leagueKind,
      allowPicks: true,
      strategy: "value",
      targetPlayerIds: [],
      offerPlayerIds: [],
      excludeKeys: [],
    });
    expect(result.lineupUnavailable).toBe(true);
    expect(result.suggestions.length).toBeGreaterThan(0);
    for (const s of result.suggestions) {
      for (const side of [s.mine, s.theirs]) {
        expect(side).toMatchObject({ lineupDelta: null, winsDelta: null, survivalDelta: null });
      }
      expect(s.myBefore).toEqual({ projectedWins: null, survival: null });
    }
  });
});

describe("loadTradeFinderLeague, a source that prices some picks", () => {
  it("borrows only the picks it lacks and lists them", async () => {
    vi.mocked(resolveLeagueContext).mockResolvedValueOnce({
      coverage: "exact",
      formatConfigId: "f1",
      sourceSlug: "other",
      sourceDisplay: "Other",
      derived: { league_type: "dynasty" },
    } as unknown as Awaited<ReturnType<typeof resolveLeagueContext>>);
    // The source's own board has rounds 2 only, so a 1st is borrowed.
    vi.mocked(loadLatestPickSnapshot).mockResolvedValueOnce({
      capturedAt: null,
      rows: [{ season: 2027, round: 2, pick_position: "mid", value: 1000 }],
    } as never);
    const league = (await load("in_season"))!;
    expect(league).toMatchObject({ pickSourceDisplay: "FF Beacon", pickSourcePartial: true });
    expect(league.substitutedPickKeys).toContain(league.teams[0].picks[0].key);
  });
});
