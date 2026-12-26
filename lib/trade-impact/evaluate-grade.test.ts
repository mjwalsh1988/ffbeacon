import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DYNASTY_FORMAT,
  SOURCE,
  fakeResolver,
  settingsWith,
} from "@/lib/signal-check/_test-kit";
import type { ResolvedAsset } from "./types";

/**
 * Pins the evaluation of one trade in a league with no weeks left, so every
 * figure is a value figure or the grade. The database reads are faked; the
 * grading is real, with the pipeline wrapped so runs can be counted.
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
  mocks.world.mockResolvedValue({
    ok: true,
    world: {
      finder,
      league: { rosterPositions: ["RB", "WR"], playoffWeekStart: 15 },
      rosters: [],
      players: new Map(),
      projections: new Map(),
      accuracy: new Map(),
      defense: new Map(),
      defenseSeasons: [],
      settings: {},
      idpReads: null,
      schedule: [],
      remainingWeeks: [],
      currentWeek: 18,
      cachedWeekly: new Map(),
      cachedWeeklySourceMismatch: false,
      cachedWeeklyOutOfDate: false,
    },
  });
});

describe("evaluateValidatedTrade, pinned", () => {
  it("returns the same figures, reasons and grade", async () => {
    const { gradeReport: _report, ...impact } = (await evaluate()) as Awaited<
      ReturnType<typeof evaluate>
    > & { gradeReport?: unknown };
    expect(impact).toMatchInlineSnapshot(`
      {
        "caveats": [
          "This league has no remaining games, so the odds figures are unavailable.",
        ],
        "formatDisplay": "Dynasty PPR SF",
        "gaps": {
          "lineup": false,
          "picks": false,
          "simulation": true,
          "simulationCause": "season-over",
        },
        "grade": {
          "confidenceLabel": "High confidence",
          "explanation": "Side A wins by 26.8% of total trade value. Side A receives the strongest individual asset in the deal. The deal grades as a stud-for-stud swap.",
          "favours": "you",
          "formatDisplay": "Dynasty PPR SF",
          "tradeShapeLabel": "Stud-for-stud swap",
          "verdictLabel": "Side A wins by 26.8% of total trade value.",
        },
        "isDynasty": true,
        "leagueKind": "dynasty",
        "lineupWindow": {
          "fromWeek": 15,
          "toWeek": 17,
        },
        "mine": {
          "ageDelta": -2,
          "incoming": [
            {
              "age": 24,
              "isInactive": false,
              "kind": "player",
              "name": "Star Receiver",
              "playerId": "star",
              "position": "WR",
              "projPoints": 17,
              "sleeperId": "s-star",
              "team": "DET",
              "value": 8800,
            },
          ],
          "incomingStartWeeks": {},
          "incomingStarterPoints": {},
          "lineupAfter": 17,
          "lineupBefore": 17,
          "lineupDelta": 0,
          "outgoing": [
            {
              "age": 26,
              "isInactive": false,
              "kind": "player",
              "name": "Solid Back",
              "playerId": "solid",
              "position": "RB",
              "projPoints": 17,
              "sleeperId": "s-solid",
              "team": "GB",
              "value": 5000,
            },
          ],
          "outgoingStartWeeks": {},
          "outgoingStarterPoints": {},
          "pickCountDelta": 0,
          "playoffOddsAfter": null,
          "playoffOddsBefore": null,
          "positionAfter": {},
          "positionBefore": {},
          "projectedWinsAfter": null,
          "projectedWinsBefore": null,
          "pulseRank": null,
          "rosterId": 1,
          "statusKey": null,
          "statusLabel": null,
          "survivalAfter": null,
          "survivalBefore": null,
          "teamName": "Alphas",
          "titleOddsAfter": null,
          "titleOddsBefore": null,
          "valueAfter": 8800,
          "valueBefore": 5000,
          "valueDelta": 3800,
          "weeks": [],
          "weeksImproved": 0,
          "weeksWorsened": 0,
        },
        "pickSourceDisplay": null,
        "reasons": [
          {
            "detail": "You come out 3,800 points of trade value ahead, about 76% of your roster.",
            "kind": "value-gain",
            "label": "You gain trade value",
            "tone": "good",
          },
          {
            "detail": "What you receive is 2.0 years younger than what you send, weighted by value.",
            "kind": "younger",
            "label": "You get younger",
            "tone": "good",
          },
          {
            "detail": "On Dynasty PPR SF values, Signal Check returns Side A wins by 26.8% of total trade value.",
            "kind": "grade",
            "label": "Signal Check second opinion",
            "tone": "good",
          },
          {
            "detail": "Your starting lineup does not change.",
            "kind": "lineup-flat",
            "label": "Lineup barely moves",
            "tone": "neutral",
          },
          {
            "detail": "For Betas it is minus 3,800 points of value and no change to their lineup, so you will need a reason for them to take it.",
            "kind": "their-side",
            "label": "What they get",
            "tone": "neutral",
          },
        ],
        "sourceDisplay": "FF Beacon",
        "strategy": "contender",
        "strategyReason": "Compete, because Power Pulse has not ranked this league yet.",
        "theirs": {
          "ageDelta": 2,
          "incoming": [
            {
              "age": 26,
              "isInactive": false,
              "kind": "player",
              "name": "Solid Back",
              "playerId": "solid",
              "position": "RB",
              "projPoints": 17,
              "sleeperId": "s-solid",
              "team": "GB",
              "value": 5000,
            },
          ],
          "incomingStartWeeks": {},
          "incomingStarterPoints": {},
          "lineupAfter": 17,
          "lineupBefore": 17,
          "lineupDelta": 0,
          "outgoing": [
            {
              "age": 24,
              "isInactive": false,
              "kind": "player",
              "name": "Star Receiver",
              "playerId": "star",
              "position": "WR",
              "projPoints": 17,
              "sleeperId": "s-star",
              "team": "DET",
              "value": 8800,
            },
          ],
          "outgoingStartWeeks": {},
          "outgoingStarterPoints": {},
          "pickCountDelta": 0,
          "playoffOddsAfter": null,
          "playoffOddsBefore": null,
          "positionAfter": {},
          "positionBefore": {},
          "projectedWinsAfter": null,
          "projectedWinsBefore": null,
          "pulseRank": null,
          "rosterId": 2,
          "statusKey": null,
          "statusLabel": null,
          "survivalAfter": null,
          "survivalBefore": null,
          "teamName": "Betas",
          "titleOddsAfter": null,
          "titleOddsBefore": null,
          "valueAfter": 5000,
          "valueBefore": 8800,
          "valueDelta": -3800,
          "weeks": [],
          "weeksImproved": 0,
          "weeksWorsened": 0,
        },
        "value": {
          "valueIn": 8800,
          "valueOut": 5000,
        },
        "weeksConsidered": 0,
      }
    `);
    expect(mocks.pipeline).toHaveBeenCalledTimes(1);
  });

  it("returns a null grade when Signal Check is off", async () => {
    mocks.settings.mockResolvedValue(settingsWith({ enabled: false }));
    expect((await evaluate()).grade).toBeNull();
    expect(mocks.pipeline).not.toHaveBeenCalled();
  });
});

describe("evaluateValidatedTrade, the report behind the grade", () => {
  it("carries it from the same single run, with side a as what the reader receives", async () => {
    const { grade, gradeReport } = await evaluate();
    expect(mocks.pipeline).toHaveBeenCalledTimes(1);
    expect(gradeReport!.view.verdictLabel).toBe(grade!.verdictLabel);
    expect(gradeReport!.view.explanation).toBe(grade!.explanation);
    expect(gradeReport!.view.sides.map((s) => [s.side, s.assets[0]!.name])).toEqual([
      ["a", "Star Receiver"],
      ["b", "Solid Back"],
    ]);
  });

  it("is null when there is no grade", async () => {
    mocks.settings.mockResolvedValue(settingsWith({ enabled: false }));
    expect((await evaluate()).gradeReport).toBeNull();
  });
});
