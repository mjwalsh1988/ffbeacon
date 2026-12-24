import { describe, expect, it } from "vitest";
import { EMPTY_CHOICES } from "@/lib/league-blueprint/choices";
import type { SleeperLeague } from "@/lib/sleeper";
import { leagueTradeGate } from "@/lib/trade-finder/league-gate";
import type { TradeFinderLeague } from "@/lib/trade-finder-data";
import {
  carriesOver,
  DIRECTION_UNUSED,
  finderChoicesNotice,
  isOwnTeam,
  showsPostSeasonNotice,
  withoutFinishedSeason,
} from "./season-view";

const league = (type: number) =>
  ({ settings: { type } }) as unknown as SleeperLeague;

// What the page knows before the sync: stored settings only.
describe("carriesOver", () => {
  it.each([
    ["redraft", { type: 0 }, false],
    ["keeper", { type: 1 }, true],
    ["dynasty", { type: 2 }, true],
    ["best ball dynasty", { type: 2, best_ball: 1 }, true],
    ["chopped", { type: 3 }, false],
    ["no settings stored", null, false],
  ])("%s", (_label, settings, expected) => {
    expect(carriesOver({ settings } as unknown as SleeperLeague)).toBe(expected);
  });

  it("resyncs exactly the finished leagues that get past the notice", () => {
    for (const type of [0, 1, 2, 3]) {
      expect(carriesOver(league(type))).toBe(
        !showsPostSeasonNotice({ complete: true, sleeperLeague: league(type), isDynasty: type === 2 }),
      );
    }
  });
});

describe("showsPostSeasonNotice", () => {
  it.each([
    ["a finished redraft league", true, 0, false, true],
    ["a finished dynasty league", true, 2, true, false],
    ["a finished keeper league", true, 1, false, false],
    ["a finished chopped league", true, 3, false, true],
    ["a redraft league still playing", false, 0, false, false],
  ])("%s", (_label, complete, type, isDynasty, expected) => {
    expect(
      showsPostSeasonNotice({ complete, sleeperLeague: league(type), isDynasty }),
    ).toBe(expected);
  });

  it("agrees with the trade gate about which leagues carry over", () => {
    for (const type of [0, 1, 2, 3]) {
      for (const isDynasty of [true, false]) {
        // Past the last week, only a league that carries over is still open.
        const { gate } = leagueTradeGate({
          sleeperLeague: league(type),
          status: "complete",
          isDynasty,
          rosters: [],
          myRosterId: null,
          week: 99,
        });
        expect(
          showsPostSeasonNotice({ complete: true, sleeperLeague: league(type), isDynasty }),
        ).toBe(gate.state !== "open");
      }
    }
  });
});

describe("finderChoicesNotice", () => {
  const compete = { ...EMPTY_CHOICES, direction: "compete" as const };
  const said = (over: object) =>
    finderChoicesNotice({ choices: compete, passes: 0, isDynasty: true, gamesDone: false, standard: false, ...over });

  it("names a saved direction as in effect while there are games left", () => {
    expect(said({}).notice).toEqual({ kind: "applied", summary: "Your saved choices: your plan to compete." });
  });

  it("never calls it in effect once the games are done", () => {
    const only = said({ gamesDone: true });
    expect(only.notice).toEqual({ kind: "unused", note: DIRECTION_UNUSED });
    expect(only.inEffect).toEqual(EMPTY_CHOICES);
    expect(said({ gamesDone: true, choices: { ...compete, neverTradeWithRosterIds: [2] } }).notice).toEqual({
      kind: "applied",
      summary: "Your saved choices: 1 team left out.",
      note: DIRECTION_UNUSED,
    });
  });

  it("says saved positions limit the trades here, and never calls that a lean", () => {
    const te = { ...EMPTY_CHOICES, wantPositions: ["TE" as const] };
    expect(said({ choices: te }).notice).toEqual({
      kind: "applied",
      summary: "This page starts with only the trades that bring back tight ends.",
    });
    expect(said({ choices: { ...te, wantPositions: ["QB", "TE"], neverTradeWithRosterIds: [2] } }).notice).toEqual({
      kind: "applied",
      summary:
        "Your saved choices: 1 team left out. This page starts with only the trades that bring back quarterbacks or tight ends.",
    });
  });

  it("keeps the standard view's own notice, and says nothing with nothing set", () => {
    expect(said({ standard: true }).notice).toEqual({ kind: "standard" });
    expect(said({ choices: EMPTY_CHOICES }).notice).toBeNull();
    expect(said({ choices: EMPTY_CHOICES, passes: 1, standard: true }).notice).toMatchObject({ kind: "applied" });
  });
});

describe("isOwnTeam", () => {
  it.each([
    ["no ?roster=", 3, null, 3, true],
    ["?roster= naming their own team", 3, 3, 3, true],
    ["?roster= naming another manager's team", 5, 5, 3, false],
    ["?roster= and no identity", 5, 5, null, false],
    ["?roster= naming no team", 3, 99, 3, true],
  ])("%s", (_label, viewedRosterId, rosterParam, identityRosterId, expected) => {
    expect(isOwnTeam({ viewedRosterId, rosterParam, identityRosterId })).toBe(expected);
  });
});

describe("withoutFinishedSeason", () => {
  it("takes off projections and standing and keeps value, value rank, picks and age", () => {
    const player = { playerId: "p", value: 900, age: 24, projPoints: 12 };
    const out = withoutFinishedSeason({
      seasonDone: false,
      teams: [
        {
          statusKey: "competitor",
          statusLabel: "Contender",
          pulseRank: 2,
          valueRank: 3,
          pulse: { projectedWins: 9 },
          picks: [{ key: "k" }],
          players: [player],
        },
      ],
    } as unknown as TradeFinderLeague);
    expect(out.seasonDone).toBe(true);
    expect(out.teams[0]).toMatchObject({
      statusKey: null,
      statusLabel: null,
      pulseRank: null,
      pulse: null,
      valueRank: 3,
      picks: [{ key: "k" }],
      players: [{ ...player, projPoints: null }],
    });
  });
});
