import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DYNASTY_FORMAT,
  SOURCE,
  fakeResolver,
  settingsWith,
} from "@/lib/signal-check/_test-kit";
import { DEFAULT_POWER_PULSE_SETTINGS } from "@/lib/power-pulse/default-settings";
import type { ResolvedAsset } from "./types";

/**
 * The season simulation inside one evaluated trade: which teams it covers and
 * which league rules it plays. The database reads are faked.
 */
const mocks = vi.hoisted(() => ({
  world: vi.fn(),
  settings: vi.fn(),
  resolver: vi.fn(),
  pipeline: vi.fn(),
}));

vi.mock("./load", () => ({ loadTradeImpactWorld: mocks.world }));
vi.mock("@/lib/trade-finder-data", () => ({ loadTradeFinderLeague: vi.fn() }));
vi.mock("@/lib/signal-check/settings", async (original) => ({
  ...(await original<typeof import("@/lib/signal-check/settings")>()),
  loadSignalCheckSettings: mocks.settings,
  loadActiveRuleset: vi.fn(async () => ({ rules: [], version: 3 })),
}));
vi.mock("@/lib/signal-check/format", () => ({
  resolveFormat: vi.fn(async () => DYNASTY_FORMAT),
  supportedFormatCandidates: vi.fn(async () => []),
}));
vi.mock("@/lib/signal-check/values", () => ({ buildValueResolver: mocks.resolver }));
vi.mock("@/lib/signal-check/pipeline", async (original) => {
  const real = await original<typeof import("@/lib/signal-check/pipeline")>();
  return { runPipeline: mocks.pipeline.mockImplementation(real.runPipeline) };
});

import { evaluateValidatedTrade, type ValidatedProposal } from "./evaluate";
import * as whatIf from "@/lib/power-pulse/what-if";

const STAR: ResolvedAsset = {
  kind: "player",
  playerId: "star",
  sleeperId: "s-star",
  name: "Star Receiver",
  position: "WR",
  team: "DET",
  value: 8800,
  age: 24,
  projPoints: 17,
  isInactive: false,
};
const SOLID: ResolvedAsset = {
  ...STAR,
  playerId: "solid",
  sleeperId: "s-solid",
  name: "Solid Back",
  position: "RB",
  team: "GB",
  value: 5000,
  age: 26,
};

const team = (rosterId: number, teamName: string, asset: ResolvedAsset) => ({
  rosterId,
  teamName,
  ownerHandle: null,
  statusKey: null,
  statusLabel: null,
  pulseRank: null,
  valueRank: null,
  pulse: null,
  players: [{ ...asset, hasValue: true }],
  picks: [],
});

const finder = {
  sleeperLeagueId: "1",
  teams: [team(1, "Alphas", SOLID), team(2, "Betas", STAR)],
  startingSlots: ["RB", "WR"],
  isDynasty: true,
  leagueKind: "dynasty",
  lineupWindow: { fromWeek: 15, toWeek: 17 },
  allowPicks: true,
  formatDisplay: "Dynasty PPR SF",
  sourceDisplay: "FF Beacon",
  pickSourceDisplay: null,
  poolMax: 10000,
  sleeperLeague: {
    league_id: "1",
    settings: { type: 2 },
    roster_positions: ["RB", "WR", "SUPER_FLEX"],
    scoring_settings: { rec: 1 },
  },
};

const validated = {
  proposal: { myRosterId: 1, theirRosterId: 2, incoming: [], outgoing: [] },
  finder,
  incoming: [STAR],
  outgoing: [SOLID],
  sourceSlug: "ffbeacon",
  identity: { rosterId: 1 },
} as unknown as ValidatedProposal;

const client = {} as Parameters<typeof evaluateValidatedTrade>[1];

async function evaluate() {
  const result = await evaluateValidatedTrade(client, client, validated);
  if (!result.ok) throw new Error(result.error);
  return result.impact;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.settings.mockResolvedValue(settingsWith());
  mocks.resolver.mockResolvedValue({
    resolver: fakeResolver({
      star: { name: "Star Receiver", position: "WR", team: "DET", value: 9000 },
      solid: { name: "Solid Back", position: "RB", team: "GB", value: 5200 },
    }),
    source: SOURCE,
    poolMax: 10000,
  });
});

const WEEK = 10;

const roster = (id: number, players: string[]) => ({
  sleeperRosterId: id,
  playerSleeperIds: players,
  starterSleeperIds: [],
  reserveSleeperIds: [],
  taxiSleeperIds: [],
  wins: 5,
  losses: 4,
  ties: 0,
  pointsFor: 900,
  division: id > 2 ? 2 : 1,
});

/** Four teams with one week to play. Rosters 3 and 4 are read from the cache. */
function worldWith(rosters: ReturnType<typeof roster>[], cachedIds: number[]) {
  mocks.world.mockResolvedValue({
    ok: true,
    world: {
      finder,
      league: {
        rosterPositions: ["RB", "WR"],
        scoringSettings: { rec: 1 },
        playoffWeekStart: 15,
        playoffTeams: 2,
        playoffRoundType: 0,
        medianMatch: false,
        playoffSeedType: 1,
        divisions: 2,
      },
      rosters,
      players: new Map(),
      // Not empty, which is what says the league has projections at all.
      projections: new Map([["nobody|10", {}]]),
      accuracy: new Map(),
      defense: new Map(),
      defenseSeasons: [],
      settings: { ...DEFAULT_POWER_PULSE_SETTINGS, simulation: { runs: 50, seed: 1 } },
      idpReads: null,
      schedule: [
        { week: WEEK, isFinal: false, opponents: new Map([[1, 2], [2, 1], [3, 4], [4, 3]]) },
      ],
      remainingWeeks: [WEEK],
      currentWeek: WEEK,
      cachedWeekly: new Map(
        cachedIds.map((id) => [id, new Map([[WEEK, { mean: 100, sigma: 20 }]])]),
      ),
      cachedWeeklySourceMismatch: false,
      cachedWeeklyOutOfDate: false,
    },
  });
}

const FILLED = [roster(1, ["s-solid"]), roster(2, ["s-star"]), roster(3, ["a"]), roster(4, ["b"])];

describe("the season simulation in an evaluated trade", () => {
  it("runs in a league with an empty team, and leaves that team out", async () => {
    const spy = vi.spyOn(whatIf, "simulateWithReplacements");
    worldWith([...FILLED, roster(5, [])], [3, 4]);
    const impact = await evaluate();
    expect(impact.gaps.simulation).toBe(false);
    expect(spy.mock.calls[0][0].rosters.map((r) => r.sleeperRosterId)).toEqual([1, 2, 3, 4]);
    expect(spy.mock.calls[0][0].options).toMatchObject({ playoffSeedType: 1, divisions: 2 });
    spy.mockRestore();
  });

  it("still withholds the odds when a team with players has no projection", async () => {
    worldWith(FILLED, [3]);
    const impact = await evaluate();
    expect(impact.gaps).toMatchObject({ simulation: true, simulationCause: "not-built" });
  });
});
