import { describe, expect, it, vi } from "vitest";
import { buildCards, buildLeague, SLOTS } from "./__fixtures__/league";
import { buildBlueprintView, type BlueprintInputs } from "./build";
import { NOTE_NEVER_TRADE } from "./calls";
import { currentGroups } from "./choice-groups";
import {
  adviceFor,
  applyChange,
  choicesKey,
  dealLimits,
  describeChoices,
  EMPTY_CHOICES,
  hasDealLimits,
  isEmptyChoices,
  listLength,
  strategyFor,
  type GamePlanChoices,
} from "./choices";
import { DEFAULT_LEAGUE_BLUEPRINT_SETTINGS } from "./default-settings";
import { buildStrategy } from "./strategy";
import type { TradeFinderResult, TradeGoal } from "@/lib/trade-finder/types";

const set = (over: Partial<GamePlanChoices>): GamePlanChoices => ({ ...EMPTY_CHOICES, ...over });

function inputs(over: Partial<BlueprintInputs> = {}): BlueprintInputs {
  const teams = buildLeague();
  return {
    sleeperLeagueId: "123",
    season: "2026",
    rosterId: 1,
    generatedAt: "2026-10-29T15:00:00.000Z",
    isDynasty: true,
    isSuperflex: false,
    leagueKind: "dynasty",
    isBestBall: false,
    frozenSeasonNote: null,
    signalWindowDays: 30,
    formatTags: [],
    formatDisplay: "Dynasty PPR",
    sourceSlug: "ffbeacon",
    sourceDisplay: "FF Beacon Values",
    pickSourceDisplay: null,
    cards: buildCards(teams),
    finderTeams: teams,
    startingSlots: SLOTS,
    pulse: null,
    ledger: null,
    signals: new Map(),
    trends: new Map(),
    formatTopValue: 9000,
    alignedSlots: SLOTS.map((t) => ({ token: t, label: t, description: t })),
    rawStarterSleeperIds: [],
    reserveSleeperIds: [],
    taxiSleeperIds: [],
    spotlightWeek: null,
    strategy: { entries: [], playerIds: [], runs: 1 },
    settings: DEFAULT_LEAGUE_BLUEPRINT_SETTINGS,
    ...over,
  };
}

const shared = buildBlueprintView(inputs());
const withChoices = (c: GamePlanChoices) => buildBlueprintView(inputs({ member: adviceFor(c, true) }));

describe("the plan with a member's choices", () => {
  it("is byte for byte the shared plan when nothing is chosen", () => {
    expect(JSON.stringify(withChoices(EMPTY_CHOICES))).toBe(JSON.stringify(shared));
  });

  it("stops calling a kept player a sell or a cut, and leaves the rest alone", () => {
    const moved = Object.keys(shared.calls).filter((id) => ["sell", "cut"].includes(shared.calls[id].call));
    expect(moved.length).toBeGreaterThan(1);
    const [kept, other] = moved;
    const view = withChoices(set({ neverTradePlayerIds: [kept] }));
    expect(view.calls[kept]).toEqual({ call: "hold", strength: null, note: NOTE_NEVER_TRADE });
    expect(view.calls[other]).toEqual(shared.calls[other]);
  });

  it("drops an unwanted player and a left out team from the buys and partners", () => {
    const first = shared.buys[0].targets[0];
    const noPlayer = withChoices(set({ neverTargetPlayerIds: [first.playerId] }));
    expect(noPlayer.buys.flatMap((g) => g.targets.map((t) => t.playerId))).not.toContain(first.playerId);

    const partner = shared.partners[0].rosterId;
    const noTeam = withChoices(set({ neverTradeWithRosterIds: [partner] }));
    expect(noTeam.partners.map((p) => p.rosterId)).not.toContain(partner);
    expect(JSON.stringify(noTeam.buys)).not.toContain(`"r${partner}-`);
  });

  it("lists a wanted position first, even where the lineup is not short", () => {
    expect(shared.buys[0].position).not.toBe("TE");
    expect(withChoices(set({ wantPositions: ["TE"] })).buys[0].position).toBe("TE");
  });

  it("never moves a grade, the standing, the header, the lineup or a value", () => {
    const view = withChoices(
      set({
        neverTradePlayerIds: Object.keys(shared.calls).slice(0, 5),
        neverTradePickKeys: ["pick:2027:1:1"],
        neverTargetPlayerIds: [shared.buys[0].targets[0].playerId],
        neverTradeWithRosterIds: [2, 3],
        direction: "rebuild",
        wantPositions: ["TE"],
      }),
    );
    for (const part of ["grades", "standing", "header", "lineup", "capital"] as const) {
      expect(JSON.stringify(view[part])).toBe(JSON.stringify(shared[part]));
    }
    for (const id of Object.keys(shared.calls)) {
      expect(view.players[id].value).toBe(shared.players[id].value);
    }
  });

  it("follows the chosen direction in the calls", () => {
    const rebuild = withChoices(set({ direction: "rebuild" }));
    const compete = withChoices(set({ direction: "compete" }));
    expect(JSON.stringify(rebuild.calls)).not.toBe(JSON.stringify(compete.calls));
  });
});

describe("wanted positions on the trade board", () => {
  const none: TradeFinderResult = { suggestions: [], consideredTeams: 11, lineupUnavailable: false, notice: null };
  const deps = (over: object) => ({
    run: () => none,
    grade: async () => [],
    myRosterId: 1,
    picks: new Map(),
    maxRuns: 3,
    pivotGapPct: 0.12,
    ...over,
  });

  it("asks the narrowed search first and falls back to the ordinary one", async () => {
    const asked: string[] = [];
    const log = (name: string) => (goal?: TradeGoal) => {
      asked.push(`${name}:${goal ?? "base"}`);
      return none;
    };
    await buildStrategy(deps({ run: log("any"), runWanted: log("wanted") }));
    expect(asked).toEqual([
      "wanted:base",
      "wanted:split-assets",
      "wanted:consolidate",
      "any:base",
      "any:split-assets",
      "any:consolidate",
    ]);
  });
});

describe("the choices themselves", () => {
  it("applies one change at a time, and twice is once", () => {
    const add = { kind: "add", list: "never-trade-with", id: "4" } as const;
    const once = applyChange(EMPTY_CHOICES, add);
    expect(once.neverTradeWithRosterIds).toEqual([4]);
    expect(applyChange(once, add)).toEqual(once);
    expect(applyChange(once, { ...add, kind: "remove" })).toEqual(EMPTY_CHOICES);
    expect(applyChange(once, { kind: "pass", key: "x" })).toBe(once);
    expect(applyChange(once, { kind: "reset" })).toEqual(EMPTY_CHOICES);
    expect(EMPTY_CHOICES.neverTradeWithRosterIds).toEqual([]);
  });

  it("counts players and picks as the one list they are shown as", () => {
    const c = set({ neverTradePlayerIds: ["a", "b"], neverTradePickKeys: ["pick:2027:1:1"] });
    expect(listLength(c, "never-trade-player")).toBe(3);
    expect(listLength(c, "never-trade-pick")).toBe(3);
  });

  it("has one key per set, whatever the order", () => {
    expect(choicesKey(set({ neverTradePlayerIds: ["a", "b"] }))).toBe(choicesKey(set({ neverTradePlayerIds: ["b", "a"] })));
    expect(choicesKey(set({ neverTradePlayerIds: ["a"] }))).not.toBe(choicesKey(set({ neverTargetPlayerIds: ["a"] })));
  });

  it("reads a direction in dynasty only", () => {
    const c = set({ direction: "compete" });
    expect(adviceFor(c, true).limits.myDirection).toBe("win-now");
    expect(adviceFor(c, false).limits.myDirection).toBeUndefined();
    expect(strategyFor(c, true)).toBe("contender");
    expect(strategyFor(set({ direction: "rebuild" }), true)).toBe("value");
    expect(strategyFor(c, false)).toBeNull();
  });

  it("tells limits apart from a direction or a position", () => {
    expect(hasDealLimits(set({ direction: "compete", wantPositions: ["QB"] }))).toBe(false);
    expect(hasDealLimits(set({ neverTradePickKeys: ["pick:2027:1:1"] }))).toBe(true);
    expect(dealLimits(set({ neverTradePlayerIds: ["a"], neverTradePickKeys: ["p"] })).neverGiveIds).toEqual(new Set(["a", "p"]));
    expect(isEmptyChoices(set({ direction: "compete" }))).toBe(false);
  });

  it("says what is in effect in one sentence, or nothing", () => {
    expect(describeChoices(EMPTY_CHOICES, 0, true)).toBeNull();
    expect(describeChoices(EMPTY_CHOICES, 1, true)).toBe("Your saved choices: 1 trade idea you passed on.");
    expect(describeChoices(set({ neverTradePlayerIds: ["a", "b"], neverTradeWithRosterIds: [2], direction: "rebuild" }), 0, true)).toBe(
      "Your saved choices: 2 players you will not trade, 1 team left out, and your plan to rebuild.",
    );
  });
});

describe("the named list", () => {
  const options = {
    isDynasty: true,
    players: [
      { id: "a", label: "Ann (WR)", rosterId: 1, teamName: "Mine" },
      { id: "b", label: "Bo (RB)", rosterId: 2, teamName: "Two" },
    ],
    picks: [{ key: "pick:2027:1:1", label: "2027 R1 (own pick)" }],
    teams: [{ rosterId: 2, label: "Two" }],
    positions: [],
  };
  const labels = (c: GamePlanChoices, passes = 0) =>
    currentGroups({ choices: c, passes }, options, { gone: "Cy (TE)" }, 1).flatMap((g) => g.items.map((i) => i.label));

  it("names every item, including ones that have moved on", () => {
    expect(labels(set({ neverTradePlayerIds: ["a", "b", "gone"], neverTradePickKeys: ["pick:2027:1:1", "pick:2028:2:3"] }))).toEqual([
      "Ann (WR)",
      "Bo (RB), not on your team now",
      "Cy (TE), not on a team now",
      "2027 R1 (own pick)",
      "2028 R2, no longer yours",
    ]);
    expect(labels(set({ neverTargetPlayerIds: ["a"], neverTradeWithRosterIds: [2] }), 3)).toEqual([
      "Ann (WR), on your team now",
      "Two",
      "3 hidden for two weeks from the day you passed",
    ]);
  });

  it("gives each remove button the item's name and its list", () => {
    const [group] = currentGroups({ choices: set({ neverTradePlayerIds: ["a"] }), passes: 0 }, options, {}, 1);
    expect(group.items[0].removeName).toBe("Remove Ann (WR) from players I will not trade");
  });
});

vi.mock("server-only", () => ({}));
