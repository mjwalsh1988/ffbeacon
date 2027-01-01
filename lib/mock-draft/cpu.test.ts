import { describe, expect, it } from "vitest";
import {
  chooseCpuPick,
  MIN_QB_SUPERFLEX,
  type CandidateScore,
  type CpuPickInput,
} from "./cpu";
import { CPU_MODES, RANDOM_CPU_PLAN } from "./cpu-modes";
import { FIRST_CPU_WEIGHTS } from "./cpu-modes/first-numbers-fixture";
import { resolveRoomCpu } from "./cpu-plans";
import { DEFAULT_CPU_WEIGHTS, validateCpuWeights, withWeight, type RoomCpuWeights } from "./cpu-weights";
import { dynastyDefaultLineup } from "./kinds/dynasty-startup";
import { buildRookiePickEntries } from "./rookie-picks";
import { buildTeamRoster } from "./roster";
import { maxAtPosition } from "./settings";
import { buildSyntheticPool, simulateDraft, syntheticFormat } from "./test-fixtures";
import {
  playerEntryId,
  rookiePickEntryId,
  savedPickFields,
  starterCount,
  type LineupSlots,
  type PlayerEntry,
  type PoolEntry,
  type RoomPick,
} from "./types";

const NO_SPOTS: LineupSlots = { QB: 0, RB: 0, WR: 0, TE: 0, FLEX: 0, SUPER_FLEX: 0, K: 0, DEF: 0 };
const ONE_QB = dynastyDefaultLineup({ isSuperflex: false });
/**
 * The rules are tested with round numbers and with injuries, taste, falling value and
 * roster targets off, so each one can be read alone. Those are in cpu-human.test.ts.
 */
const RULE_WEIGHTS = FIRST_CPU_WEIGHTS;
/** Always takes the best total, so a rule can be read from the pick. */
const NO_VARIETY: RoomCpuWeights = { ...RULE_WEIGHTS, topPickOdds: [1, 0, 0] };

function player(position: PlayerEntry["position"], overallRank: number, value: number | null, more: Partial<PlayerEntry> = {}): PlayerEntry {
  const playerId = `${position}-${overallRank}`;
  return {
    kind: "player",
    entryId: playerEntryId(playerId),
    playerId,
    sleeperId: null,
    name: playerId,
    sortName: playerId,
    position,
    nflTeam: null,
    ageDecimal: 25,
    isRookie: false,
    value,
    overallRank,
    positionRank: overallRank,
    tier: 1,
    adp: null,
    production: null,
    stats: null,
    injury: null,
    ...more,
  };
}

const scored = (points: number): Partial<PlayerEntry> => ({
  production: { season: 2026, pointsAboveReplacement: points },
});

const rookiePicks = (value: number | null) => buildRookiePickEntries(2027, 12, 4, () => value);

function made(entries: PoolEntry[], seat = 1): RoomPick[] {
  return entries.map((entry, i) => ({
    ...savedPickFields(entry),
    pickNo: i + 1,
    round: i + 1,
    seat,
    seq: seat * 100 + i,
    pickedAt: "2026-12-30T12:00:00.000Z",
    madeBy: "computer",
    changed: false,
  }));
}

/** Players already on a roster. They are not in the pool, which does not matter. */
const rostered = (...positions: PlayerEntry["position"][]) =>
  made(positions.map((position, i) => player(position, 900 + i, 100)));

function input(pool: PoolEntry[], more: Partial<CpuPickInput> = {}): CpuPickInput {
  return {
    roomId: "room",
    pickNo: 1,
    seat: 1,
    settings: { teams: 12, rounds: 20, lineup: ONE_QB },
    format: { isSuperflex: false, isTePremium: false },
    pool,
    picks: [],
    weights: NO_VARIETY,
    ...more,
  };
}

function choose(pool: PoolEntry[], more: Partial<CpuPickInput> = {}) {
  const choice = chooseCpuPick(input(pool, more));
  if (!choice) throw new Error("no pick");
  const scores = new Map<string, CandidateScore>(
    choice.explanation.candidates.map((c) => [c.entry.kind === "player" ? c.entry.playerId : "rookie", c]),
  );
  const of = (id: string) => {
    const score = scores.get(id);
    if (!score) throw new Error(`${id} was not a candidate`);
    return score;
  };
  const taken = choice.entry.kind === "player" ? choice.entry.playerId : "rookie";
  return { ...choice.explanation, taken, scores, of };
}

const FULL_POSITIONS = ["QB", "RB", "RB", "WR", "WR", "WR", "TE", "RB", "WR"] as const;
const FULL = rostered(...FULL_POSITIONS);
const FULL_ENTRIES = FULL_POSITIONS.map((position, i) => player(position, 900 + i, 100));

describe("the rules of plan 9.3", () => {
  it("rule 1: considers the 30 best by rank and the next rookie pick only", () => {
    const players = Array.from({ length: 40 }, (_, i) => player("WR", i + 1, 5000 - i));
    const { scores } = choose([...players, ...rookiePicks(100)], { picks: made([players[0]], 2) });
    expect(scores.size).toBe(31);
    expect(scores.has("WR-1")).toBe(false);
    expect(scores.has("WR-31")).toBe(true);
    expect(scores.has("WR-32")).toBe(false);
    expect(scores.has("rookie")).toBe(true);
  });

  it("rule 2: scores value against the best value left on the board", () => {
    const { of } = choose([player("WR", 1, 8000), player("RB", 2, 6000), player("TE", 3, null)]);
    expect(of("WR-1").value).toBe(1);
    expect(of("RB-2").value).toBe(0.75);
    expect(of("TE-3").planValue).toBeNull();
  });

  it("rule 3: need is 1 for an own spot, 0.7 for a flex and 0.25 for the bench", () => {
    const pool = [player("WR", 1, 900), player("RB", 2, 900), player("QB", 3, 900)];
    const { of } = choose(pool, { picks: rostered("QB", "RB", "RB") });
    expect(of("WR-1")).toMatchObject({ need: 1, slot: "WR" });
    expect(of("RB-2")).toMatchObject({ need: 0.7, slot: "FLEX" });
    expect(of("QB-3")).toMatchObject({ need: 0.25, slot: null });
  });

  it("rule 4: lifts QB need in superflex and TE need in TE premium, and nothing else", () => {
    const pool = [player("QB", 1, 900), player("TE", 2, 900), player("RB", 3, 900)];
    const plain = choose(pool);
    const nudged = choose(pool, { format: { isSuperflex: true, isTePremium: true } });
    expect(nudged.of("QB-1").need).toBe(1.25);
    expect(nudged.of("TE-2").need).toBe(1.15);
    expect(nudged.of("RB-3").need).toBe(1);
    expect(nudged.of("QB-1").value).toBe(plain.of("QB-1").value);
    expect(plain.of("QB-1").need).toBe(1);
  });

  it("rule 4: a superflex spot in a one quarterback format lifts QB need too", () => {
    const settings = { teams: 12 as const, rounds: 20, lineup: { ...ONE_QB, SUPER_FLEX: 1 } };
    const { of } = choose([player("QB", 1, 900), player("RB", 2, 900)], { settings, picks: rostered("QB") });
    // 0.7 for an open superflex spot, times 1.25.
    expect(of("QB-1")).toMatchObject({ slot: "SUPER_FLEX", need: 0.875 });
    expect(of("RB-2").need).toBe(1);
  });

  it("still picks on need when no value is stored for anyone", () => {
    const { of, taken } = choose([player("QB", 1, null), player("WR", 2, null)], { picks: rostered("QB") });
    expect(of("WR-2")).toMatchObject({ planValue: null, value: 0 });
    // 0.3 x 1 for need and 0.1 x 0.5 for production.
    expect(of("WR-2").total).toBeCloseTo(0.35);
    expect(taken).toBe("WR-2");
  });

  it("rule 5: production splits players of the same value, and a missing figure scores the middle", () => {
    const pool = [
      player("WR", 1, 900, scored(-40)),
      player("WR", 2, 900, scored(10)),
      player("WR", 3, 900, scored(80)),
      player("WR", 4, 900, { isRookie: true }),
    ];
    const { of, taken } = choose(pool);
    expect(["WR-1", "WR-2", "WR-3", "WR-4"].map((id) => of(id).production)).toEqual([0, 0.5, 1, 0.5]);
    expect(taken).toBe("WR-3");
  });

  it("rule 6: penalizes a pick more than one tier below the best left at its position", () => {
    const pool = [
      player("WR", 1, 900, { tier: 1 }),
      player("WR", 2, 800, { tier: 2 }),
      player("WR", 3, 700, { tier: 4 }),
      player("RB", 4, 600, { tier: 4 }),
    ];
    const { of } = choose(pool);
    expect(["WR-1", "WR-2", "WR-3", "RB-4"].map((id) => of(id).reach)).toEqual([0, 0, 0.5, 0]);
  });

  it("rule 7: uses the open lineup total, then the full lineup total", () => {
    const pool = [player("WR", 1, 1000), player("WR", 2, 500, { tier: 3 })];
    const open = choose(pool).of("WR-2");
    expect(open.total).toBeCloseTo(0.55 * 0.5 + 0.3 * 1 + 0.1 * 0.5 - 0.15 * 0.25);
    const filled = choose(pool, { picks: FULL });
    expect(filled.openStarters).toBe(0);
    // 4 of the 10 receivers a team may take.
    expect(filled.of("WR-2").depth).toBeCloseTo(0.6);
    expect(filled.of("WR-2").total).toBeCloseTo(0.8 * 0.5 + 0.1 * 0.5 + 0.1 * 0.6 - 0.15 * 0.25);
  });

  it("rule 8: takes a value 12 percent above the best lineup-filling option, even for the bench", () => {
    const picks = rostered("QB");
    const over = choose([player("QB", 1, 1120), player("WR", 2, 1000)], { picks, weights: RULE_WEIGHTS });
    expect(over).toMatchObject({ taken: "QB-1", reason: "value" });
    const under = choose([player("QB", 1, 1119), player("WR", 2, 1000)], { picks });
    expect(under).toMatchObject({ taken: "WR-2", reason: "draw" });
  });

  it("rule 8: an exact 12 percent lead is not lost to rounding", () => {
    // In floating point 100 x 1.12 is just over 112, and 2,500 x 1.12 just over 2,800.
    for (const [bench, starter] of [[112, 100], [2800, 2500]]) {
      const pool = [player("QB", 1, bench), player("WR", 2, starter)];
      expect(choose(pool, { picks: rostered("QB") })).toMatchObject({ taken: "QB-1", reason: "value" });
    }
    const under = choose([player("QB", 1, 111), player("WR", 2, 100)], { picks: rostered("QB") });
    expect(under).toMatchObject({ taken: "WR-2", reason: "draw" });
  });

  it("rule 8: a win now team counts a rookie pick at 70 percent, a rebuild team at no more than its stored value", () => {
    const against = (value: number, plan: CpuPickInput["plan"]) =>
      choose([player("WR", 1, 1000), ...rookiePicks(value)], { plan });
    expect(against(1120, "balanced")).toMatchObject({ taken: "rookie", reason: "value" });
    // 1,120 x 0.7 is 784, and 1,600 x 0.7 is exactly the 1,120 it takes.
    expect(against(1120, "win_now")).toMatchObject({ taken: "WR-1", reason: "draw" });
    expect(against(1599, "win_now").taken).toBe("WR-1");
    expect(against(1600, "win_now")).toMatchObject({ taken: "rookie", reason: "value" });
    // 1,100 x 1.2 is 1,320, but its stored value is under 1,120.
    expect(against(1100, "rebuild").taken).toBe("WR-1");
  });

  it("rule 9: never passes a position limit", () => {
    const wr = player("WR", 2, 100);
    const qbs = rostered("QB", "QB", "QB");
    expect(choose([player("QB", 1, 9000), wr], { picks: qbs }).taken).toBe("WR-2");
    const superflex = { format: { isSuperflex: true, isTePremium: false } };
    expect(choose([player("QB", 1, 9000), wr], { picks: qbs, ...superflex }).taken).toBe("QB-1");
    expect(choose([player("TE", 1, 9000), wr], { picks: rostered("TE", "TE", "TE", "TE") }).taken).toBe("WR-2");
    const half = rostered(...Array<"RB">(10).fill("RB"));
    expect(choose([player("RB", 1, 9000), wr], { picks: half }).taken).toBe("WR-2");
  });

  it("rule 10: leaves a rookie pick while more than 2 starting spots are open, unless its value wins", () => {
    const early = choose([player("WR", 1, 1000), ...rookiePicks(1100)]);
    expect(early.of("rookie")).toMatchObject({ need: 0.25, slot: null, heldBack: true });
    // With need switched off it has the best total, so only the hold stops it.
    const weights = withWeight(NO_VARIETY, "modes.balanced.scoring.open.need", 0);
    const held = choose([player("WR", 1, 1000), ...rookiePicks(1100)], { weights });
    expect(held.of("rookie").total).toBeGreaterThan(held.of("WR-1").total);
    expect(held.taken).toBe("WR-1");
    expect(choose([player("WR", 1, 1000), ...rookiePicks(1120)])).toMatchObject({ taken: "rookie", reason: "value" });

    const twoOpen = rostered("QB", "RB", "RB", "WR", "WR", "WR", "TE");
    expect(choose([player("WR", 1, 1000), ...rookiePicks(900)], { picks: twoOpen }).of("rookie").heldBack).toBe(false);
    expect(choose([player("WR", 1, 1000), ...rookiePicks(3000)], { picks: FULL }).taken).toBe("rookie");
  });

  it("rule 10: stops at 20 percent of the rounds in rookie picks when balanced, 30 on the other plans", () => {
    const pool = [player("WR", 1, 10), ...rookiePicks(9000)];
    const holding = (count: number) => made([...FULL_ENTRIES, ...rookiePicks(1).slice(0, count)]);
    for (const [plan, limit] of [["win_now", 6], ["balanced", 4], ["rebuild", 6], [null, 4]] as const) {
      expect(choose(pool, { plan, picks: holding(limit - 1) }).taken).toBe("rookie");
      expect(choose(pool, { plan, picks: holding(limit) }).taken).toBe("WR-1");
    }
    const weights = withWeight(
      withWeight(NO_VARIETY, "modes.rebuild.rookiePicks.maxShare", 0.35),
      "modes.balanced.rookiePicks.maxShare",
      0.25,
    );
    expect(choose(pool, { weights, plan: "rebuild", picks: holding(6) }).taken).toBe("rookie"); // the seventh
    expect(choose(pool, { weights, plan: "balanced", picks: holding(4) }).taken).toBe("rookie"); // the fifth
    // Even with nothing else on the board.
    expect(chooseCpuPick(input(rookiePicks(9000), { picks: holding(6) }))).toBeNull();
  });

  it("rule 10: holds 1 rookie pick while a starting spot is open, 2 on a rebuild plan, whatever its value", () => {
    const pool = [player("WR", 1, 10), ...rookiePicks(9000)];
    const holding = (count: number, starters: number) =>
      made([...FULL_ENTRIES.slice(0, starters), ...rookiePicks(1).slice(0, count)]);
    for (const [plan, limit] of [["win_now", 1], ["balanced", 1], ["rebuild", 2]] as const) {
      expect(choose(pool, { plan, picks: holding(limit - 1, 4) }).taken).toBe("rookie");
      expect(choose(pool, { plan, picks: holding(limit, 4) }).taken).toBe("WR-1");
      expect(choose(pool, { plan, picks: holding(limit, 8) }).taken).toBe("WR-1"); // one flex spot open
      expect(choose(pool, { plan, picks: holding(limit, 9) }).taken).toBe("rookie"); // lineup full
    }
    const weights = withWeight(NO_VARIETY, "modes.balanced.rookiePicks.maxWhileOpen", 2);
    expect(choose(pool, { weights, picks: holding(1, 4) }).taken).toBe("rookie");
  });

  it("rule 10: takes no more than three rookie picks in a row", () => {
    const pool = [player("WR", 1, 10), ...rookiePicks(9000)];
    const rookies = rookiePicks(1).slice(0, RULE_WEIGHTS.maxRookiePicksInARow);
    const run = made([...FULL_ENTRIES, ...rookies]);
    expect(choose(pool, { plan: "rebuild", picks: run, pickNo: run.length + 1 }).taken).toBe("WR-1");
    const broken = made([...FULL_ENTRIES, ...rookies, player("RB", 950, 5)]);
    expect(choose(pool, { plan: "rebuild", picks: broken, pickNo: broken.length + 1 }).taken).toBe("rookie");
  });

  it("rule 10: offers no rookie pick when they are off or all taken", () => {
    const pool = [player("WR", 1, 10), ...rookiePicks(9000)];
    expect(choose(pool, { picks: FULL }).scores.has("rookie")).toBe(true);
    expect(choose([pool[0]], { picks: FULL }).scores.size).toBe(1);
    const gone = [...FULL, ...made(rookiePicks(9000), 2)]; // all 48
    expect([...choose(pool, { picks: gone }).scores.keys()]).toEqual(["WR-1"]);
  });

  it("rule 11: holds a kicker and a defense to the last two rounds, and to an open spot", () => {
    const lineup: LineupSlots = { ...NO_SPOTS, WR: 1, K: 1, DEF: 1 };
    const pool = [player("K", 1, 9000), player("DEF", 2, 9000), player("WR", 3, 10)];
    const at = (rounds: number, ...have: PlayerEntry["position"][]) =>
      choose(pool, { settings: { teams: 12, rounds, lineup }, picks: rostered(...have) }).taken;
    expect(at(10, "WR", "WR", "RB", "RB", "TE", "QB", "RB")).toBe("WR-3");
    expect(at(10, "WR", "WR", "RB", "RB", "TE", "QB", "RB", "RB")).toBe("K-1");
    expect(at(10, "WR", "WR", "RB", "RB", "TE", "QB", "RB", "RB", "K")).toBe("DEF-2");
  });

  it("rule 11: counts the team's own picks, so a removed early pick can be filled last with a kicker", () => {
    const settings = { teams: 12 as const, rounds: 10, lineup: { ...NO_SPOTS, WR: 1, K: 1 } };
    const pool = [player("K", 1, 5), player("WR", 2, 9000)];
    const others = rostered("WR", "WR", "WR", "RB", "RB", "RB", "TE", "TE", "QB");
    // Pick 3 was removed. The other nine are numbered 1, 2 and 4 to 10.
    const picks = others.map((pick, i) => ({ ...pick, pickNo: i < 2 ? i + 1 : i + 2 }));
    expect(choose(pool, { settings, picks, pickNo: 3 })).toMatchObject({ taken: "K-1", mustFillStarter: true });
  });

  it("rule 12: draws the top three totals about 70, 20 and 10 times in 100", () => {
    const pool = [1, 2, 3, 4].map((rank) => player("WR", rank, 1000 - rank));
    const counts: Record<string, number> = {};
    for (let pickNo = 1; pickNo <= 4000; pickNo += 1) {
      const { taken } = choose(pool, { pickNo, weights: RULE_WEIGHTS });
      counts[taken] = (counts[taken] ?? 0) + 1;
    }
    expect(counts["WR-1"] / 4000).toBeCloseTo(0.7, 1);
    expect(counts["WR-2"] / 4000).toBeCloseTo(0.2, 1);
    expect(counts["WR-3"] / 4000).toBeCloseTo(0.1, 1);
    expect(counts["WR-4"]).toBeUndefined();
  });

  it("rule 12: never draws an option worth under 80 percent of the best one that fills a spot, 85 on win now", () => {
    // Always takes the second option when there is one.
    const weights: RoomCpuWeights = { ...RULE_WEIGHTS, topPickOdds: [0, 100, 0] };
    const second = (value: number, plan: CpuPickInput["plan"], more: Partial<CpuPickInput> = {}) =>
      choose([player("WR", 1, 1000), player("RB", 2, value)], { weights, plan, ...more }).taken;
    expect(second(800, "balanced")).toBe("RB-2");
    expect(second(799, "balanced")).toBe("WR-1");
    expect(second(800, "rebuild")).toBe("RB-2");
    expect(second(850, "win_now")).toBe("RB-2");
    expect(second(849, "win_now")).toBe("WR-1");
    // The same once the lineup is full.
    expect(second(800, "balanced", { picks: FULL })).toBe("RB-2");
    expect(second(799, "balanced", { picks: FULL })).toBe("WR-1");
    // A better quarterback who would sit does not raise the bar for the starters.
    const pool = [player("QB", 1, 1100), player("WR", 2, 1000), player("RB", 3, 810)];
    const odds = { ...RULE_WEIGHTS, topPickOdds: [0, 1, 0] as [number, number, number] };
    expect(choose(pool, { picks: rostered("QB"), weights: odds }).taken).toBe("RB-3");
    // A heavy production weight cannot reach past it.
    const reach = [player("WR", 1, 1000, scored(-50)), player("WR", 2, 700, scored(300))];
    const heavy = withWeight(NO_VARIETY, "modes.win_now.scoring.open.production", 2);
    expect(choose(reach, { plan: "win_now", weights: heavy }).taken).toBe("WR-1");
  });

  it("rule 12: a team plan shifts the production and youth weights", () => {
    const pool = [
      player("WR", 1, 1000, { ageDecimal: 27, ...scored(90) }),
      player("WR", 2, 1000, { ageDecimal: 22, ...scored(-20) }),
    ];
    const total = (plan: CpuPickInput["plan"], id: string) => choose(pool, { plan }).of(id).total;
    expect(total("win_now", "WR-1") - total("balanced", "WR-1")).toBeCloseTo(0.15);
    expect(total("rebuild", "WR-2") - total("balanced", "WR-2")).toBeCloseTo(0.2 * ((28.5 - 22) / 7));
    expect(choose(pool, { plan: "win_now" }).taken).toBe("WR-1");
    expect(choose(pool, { plan: "rebuild" }).taken).toBe("WR-2");
    expect(choose(pool)).toEqual(expect.objectContaining({ plan: "balanced" }));
  });
});

describe("timeout picks (plan 9.2)", () => {
  const pool = [player("WR", 1, 5000), player("RB", 2, 400), player("K", 3, 1), ...rookiePicks(50)];

  it("takes the first queued entry still on the board, whatever the engine thinks", () => {
    const picks = made([pool[1]], 2);
    const queue = [pool[1].entryId, pool[2].entryId, pool[0].entryId];
    expect(choose(pool, { picks, queue })).toMatchObject({ taken: "K-3", reason: "queue" });
    expect(choose(pool, { queue: [rookiePickEntryId(2027)] }).taken).toBe("rookie");
  });

  it("falls back to the engine when the queue is empty or gone", () => {
    expect(choose(pool, { queue: [] }).taken).toBe("WR-1");
    expect(choose(pool, { queue: ["p:missing"] })).toMatchObject({ taken: "WR-1", reason: "draw" });
  });
});

describe("filling the lineup", () => {
  it("takes a starter when the picks left equal the open spots", () => {
    const lineup: LineupSlots = { ...NO_SPOTS, WR: 5, RB: 5 };
    const settings = { teams: 12 as const, rounds: 10, lineup };
    const pool = [player("QB", 1, 9000), player("WR", 2, 10), ...rookiePicks(8000)];
    expect(choose(pool, { settings })).toMatchObject({ taken: "WR-2", mustFillStarter: true });
  });

  it("takes a starter when the lineup would miss its deadline", () => {
    const pool = [player("RB", 1, 9000), player("QB", 2, 10)];
    const noQb = rostered("RB", "RB", "WR", "WR", "WR", "TE", "RB", "WR", "WR", "WR");
    expect(starterCount(ONE_QB) + RULE_WEIGHTS.lineupGraceRounds - noQb.length).toBe(2);
    expect(choose(pool, { picks: noQb })).toMatchObject({ taken: "RB-1", reason: "value" });
    const last = rostered("RB", "RB", "WR", "WR", "WR", "TE", "RB", "WR", "WR", "WR", "WR");
    expect(choose(pool, { picks: last })).toMatchObject({ taken: "QB-2", mustFillStarter: true });
  });

  it("goes past a limit only when nothing else is left, and gives null for an empty board", () => {
    expect(choose([player("QB", 1, 10)], { picks: rostered("QB", "QB", "QB") }).taken).toBe("QB-1");
    expect(chooseCpuPick(input([]))).toBeNull();
  });

  it("past the limits, still never takes a kicker or defense early or twice", () => {
    const settings = { teams: 12 as const, rounds: 20, lineup: { ...ONE_QB, K: 1, DEF: 1 } };
    const late = [player("K", 1, 9000), player("DEF", 2, 9000), player("QB", 3, 1)];
    // Three quarterbacks is the limit here, so nothing on this board is allowed.
    expect(choose(late, { settings, picks: rostered("QB", "QB", "QB") }).taken).toBe("QB-3");
    const done = rostered(...FULL_POSITIONS, "QB", "QB", "K", "DEF", "RB", "RB", "RB", "WR", "WR", "TE");
    expect(done).toHaveLength(19);
    expect(choose(late, { settings, picks: done }).taken).toBe("QB-3");
    expect(chooseCpuPick(input(late.slice(0, 2), { settings, picks: done }))).toBeNull();
  });

  it("a superflex team takes its second quarterback before its picks run out", () => {
    const settings = { teams: 12 as const, rounds: 20, lineup: { ...ONE_QB, SUPER_FLEX: 1 } };
    const pool = [player("WR", 1, 9000), player("QB", 2, 1)];
    // A running back is in the superflex spot, so the lineup is full with one quarterback.
    const nineteen = [...FULL_POSITIONS, "RB", "RB", "RB", "RB", "RB", "WR", "WR", "TE", "TE", "TE"] as const;
    const last = choose(pool, { settings, picks: rostered(...nineteen) });
    expect(last).toMatchObject({ openStarters: 0, taken: "QB-2", mustFillStarter: true });
    expect(choose(pool, { settings, picks: rostered(...nineteen.slice(0, 18)) }).taken).toBe("WR-1");
    expect(choose([pool[0]], { settings, picks: rostered(...nineteen) }).taken).toBe("WR-1"); // none left
    expect(choose(pool, { picks: rostered(...nineteen) }).taken).toBe("WR-1"); // one quarterback format
  });

  it("with a spot and a second quarterback both owed, takes one of the two", () => {
    const lineup: LineupSlots = { ...NO_SPOTS, QB: 1, RB: 2, WR: 2, TE: 1, SUPER_FLEX: 1 };
    const settings = { teams: 12 as const, rounds: 10, lineup };
    const picks = rostered("QB", "RB", "RB", "RB", "RB", "WR", "WR", "WR");
    const pool = [player("RB", 1, 9000), player("QB", 2, 20), player("TE", 3, 10)];
    // Two picks left, a tight end spot open and one quarterback short.
    const { scores } = choose(pool, { settings, picks });
    expect([...scores.keys()].sort()).toEqual(["QB-2", "TE-3"]);
    // With one pick left there is no room for both, and the lineup comes first.
    const oneLeft = made([...picks.map((_, i) => player(i === 0 ? "QB" : i < 5 ? "RB" : "WR", 900 + i, 100)), player("RB", 950, 5)]);
    expect(choose(pool, { settings, picks: oneLeft }).taken).toBe("TE-3");
  });
});

describe("full drafts", () => {
  const cases = [
    { name: "superflex", superflex: true, lineup: dynastyDefaultLineup({ isSuperflex: true }), rounds: 20 },
    { name: "one quarterback", superflex: false, lineup: ONE_QB, rounds: 20 },
    { name: "kicker and defense", superflex: true, lineup: { ...ONE_QB, K: 1, DEF: 1 }, rounds: 11 },
  ];

  it.each(cases)("$name: no repeats, full lineups on time and no limit passed", ({ superflex, lineup, rounds }) => {
    const pool = buildSyntheticPool({ superflex, rookieRounds: 4, kickersAndDefenses: lineup.K > 0 });
    const format = syntheticFormat(superflex);
    const picks = simulateDraft({ roomId: "full", pool, format, lineup, rounds });
    expect(picks).toHaveLength(12 * rounds);
    const players = picks.filter((pick) => pick.kind === "player");
    expect(new Set(players.map((pick) => pick.entryId)).size).toBe(players.length);
    for (let seat = 1; seat <= 12; seat += 1) {
      const mine = picks.filter((pick) => pick.seat === seat);
      const deadline = Math.min(rounds, starterCount(lineup) + DEFAULT_CPU_WEIGHTS.lineupGraceRounds);
      expect(buildTeamRoster(lineup, mine.slice(0, deadline)).openStarterCount).toBe(0);
      for (const position of ["QB", "RB", "WR", "TE"] as const) {
        const count = mine.filter((pick) => pick.kind === "player" && pick.position === position).length;
        expect(count).toBeLessThanOrEqual(maxAtPosition(position, rounds, superflex, DEFAULT_CPU_WEIGHTS, lineup));
      }
    }
  });

  it.each([true, false])("mixed plans, superflex %s: rookie picks stay limited and superflex teams get two quarterbacks", (superflex) => {
    const lineup = dynastyDefaultLineup({ isSuperflex: superflex });
    for (let draft = 0; draft < 10; draft += 1) {
      const roomId = `mix-${draft}`;
      const pool = buildSyntheticPool({ superflex, rookieRounds: 4, seed: draft + 1 });
      const teams = Array.from({ length: 12 }, (_, i) => ({ seat: i + 1, plan: RANDOM_CPU_PLAN }));
      const { plans } = resolveRoomCpu({ roomId, override: null, teams });
      const planForSeat = (seat: number) => plans.get(seat)!;
      const picks = simulateDraft({ roomId, pool, format: syntheticFormat(superflex), lineup, planForSeat });
      for (let seat = 1; seat <= 12; seat += 1) {
        const mine = picks.filter((pick) => pick.seat === seat);
        expect(mine.filter((pick) => pick.kind === "rookie_pick").length).toBeLessThanOrEqual(6);
        const runs = mine.map((pick) => (pick.kind === "rookie_pick" ? "R" : "-")).join("").split("-");
        expect(Math.max(...runs.map((run) => run.length))).toBeLessThanOrEqual(DEFAULT_CPU_WEIGHTS.maxRookiePicksInARow);
        const qbs = mine.filter((pick) => pick.kind === "player" && pick.position === "QB").length;
        expect(qbs).toBeGreaterThanOrEqual(superflex ? MIN_QB_SUPERFLEX : 1);
      }
    }
  }, 20_000);

  it("an odd but allowed set of weights still drafts legally", () => {
    const checked = validateCpuWeights({
      candidateCount: 3,
      modes: Object.fromEntries(
        CPU_MODES.map((mode) => [
          mode.slug,
          {
            scoring: {
              open: { value: 0, need: 0, production: 2, reach: 0 },
              filled: { value: 0, production: 0, depth: 0, reach: 2 },
            },
            rookiePicks: { maxShare: 0 },
          },
        ]),
      ),
      maxPositionShare: 0.2,
      topPickOdds: [0, 0, 1],
    });
    if (!checked.ok) throw new Error("these weights are allowed");
    const picks = simulateDraft({
      roomId: "odd",
      pool: buildSyntheticPool({ rookieRounds: 4, kickersAndDefenses: true }),
      format: syntheticFormat(true),
      lineup: dynastyDefaultLineup({ isSuperflex: true }),
      weights: checked.weights,
    });
    // 4 players at each of 4 positions is 16, so the last 4 rounds go past the limits.
    expect(new Set(picks.map((pick) => pick.entryId)).size).toBe(240);
    expect(picks.every((pick) => pick.kind === "player" && pick.position !== "K" && pick.position !== "DEF")).toBe(true);
  });

  it("the same room gives the same draft and another room does not", () => {
    const options = {
      pool: buildSyntheticPool(),
      format: syntheticFormat(true),
      lineup: dynastyDefaultLineup({ isSuperflex: true }),
      rounds: 10,
    };
    const ids = (roomId: string) => simulateDraft({ ...options, roomId }).map((pick) => pick.entryId);
    expect(ids("a")).toEqual(ids("a"));
    expect(ids("a")).not.toEqual(ids("b"));
  });
});
