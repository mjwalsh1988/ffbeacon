/**
 * The rules that decide a computer team's pick near a shortage, one built board for each.
 *
 * Every board is made so that the one rule named in the test decides the pick, and each
 * test has a twin where the rule does not apply and the pick is another. Taking the rule
 * out of cpu.ts or starter-need.ts fails its test. Whole drafts are in cpu-lineups.test.ts
 * and simulation.test.ts, where no single rule can be told apart.
 */

import { describe, expect, it } from "vitest";
import { chooseCpuPick } from "./cpu";
import { takeoverCpuMode } from "./cpu-modes";
import { DEFAULT_CPU_WEIGHTS, withWeight, type RoomCpuWeights } from "./cpu-weights";
import { positionLeans } from "./cpu-worth";
import { syntheticFormat } from "./test-fixtures";
import type { LineupSlots, PlayerEntry, RoomPick, TeamCount } from "./types";

type Position = "QB" | "RB" | "WR" | "TE";
/** Position, value and NFL team. */
type Man = readonly [Position, number, string?];

const LINEUP: LineupSlots = { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 2, SUPER_FLEX: 0, K: 0, DEF: 0 };
const PLAN = takeoverCpuMode("dynasty-startup").slug;
/** No opinions and no luck, so the best option by the rules is always the pick. */
const CALM: RoomCpuWeights = withWeight(
  withWeight({ ...DEFAULT_CPU_WEIGHTS, topPickOdds: [100, 0, 0] }, `modes.${PLAN}.taste`, 0),
  `modes.${PLAN}.positionLean`,
  0,
);

/** The same player this many times. */
const many = (count: number, man: Man): Man[] => Array<Man>(count).fill(man);
/** One of these for each of the seats, first to last. */
const each = (seats: readonly number[], man: Man): [number, Man][] => seats.map((seat) => [seat, man]);
const seats = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

interface Board {
  /** Team 1's picks, in order. Team 1 is on the clock. */
  mine: readonly Man[];
  /** Picks of the other teams, by seat. */
  others: readonly (readonly [number, Man])[];
  /** Players left, best first at each position. */
  left: readonly Man[];
  lineup?: LineupSlots;
  teams?: TeamCount;
  superflex?: boolean;
  tePremium?: boolean;
  weights?: RoomCpuWeights;
  roomId?: string;
  seat?: number;
}

function choose(board: Board) {
  const { mine, others, left, lineup = LINEUP, teams = 12, superflex = false, tePremium = false, seat = 1 } = board;
  const pickNo = mine.length * teams + 1;
  const ranks = new Map<Position, number>();
  const player = ([position, value, nflTeam = undefined]: Man, overallRank: number, id: string): PlayerEntry => {
    const positionRank = (ranks.get(position) ?? 0) + 1;
    ranks.set(position, positionRank);
    return {
      kind: "player", entryId: `p:${id}`, playerId: id, sleeperId: null,
      name: `${position} ${positionRank}`, sortName: "", position, nflTeam: nflTeam ?? null, ageDecimal: null,
      isRookie: false, value, overallRank, positionRank, tier: 1, adp: null, production: null, stats: null, injury: null,
    };
  };
  const all = [...others, ...mine.map((man) => [seat, man] as const)].sort((a, b) => b[1][1] - a[1][1]);
  const taken = all.map(([by, man], i) => ({ by, man, entry: player(man, i + 1, `taken-${i}`) }));
  // From the pick on the clock down, so nobody left has fallen or is a reach.
  const onBoard = left.map((man, i) => player(man, pickNo + i, `left-${i}`));
  const turn = new Map<Man, number>();
  const picks = taken.map(({ by, man, entry }, i) => {
    let order = i;
    if (by === seat) {
      order = mine.findIndex((own, n) => own === man && n >= (turn.get(man) ?? 0));
      turn.set(man, order + 1);
    }
    return {
      kind: "player", entryId: entry.entryId, position: entry.position, nflTeam: entry.nflTeam, seat: by,
      round: order + 1, pickNo: order * teams + 1, seq: i + 1,
    };
  }) as RoomPick[];
  const { entry, explanation } = chooseCpuPick({
    roomId: board.roomId ?? "rules", kind: "dynasty-startup", pickNo, seat, plan: PLAN,
    settings: { teams, rounds: 20, lineup }, format: syntheticFormat(superflex, tePremium),
    pool: [...taken.map((one) => one.entry), ...onBoard], picks, weights: board.weights ?? CALM,
  })!;
  return {
    position: entry.kind === "player" ? entry.position : null,
    reason: explanation.reason,
    weighed: new Set(explanation.candidates.map((one) => (one.entry.kind === "player" ? one.entry.position : null))),
  };
}

describe("spare hoarding", () => {
  const mine: Man[] = [
    ["TE", 3000], ["TE", 3000], ["QB", 3000], ...many(3, ["RB", 3000]), ...many(4, ["WR", 3000]),
  ];
  // A tight end worth nine times the next player is still the best one after the spare markdowns.
  const left: Man[] = [["TE", 9000], ...many(30, ["RB", 1000]), ...many(30, ["WR", 900])];

  it("passes on a second spare tight end while another team has no starter", () => {
    expect(choose({ mine, left, others: each(seats(2, 11), ["TE", 3000]) }).position).toBe("RB");
  });

  it("takes him once every team has one", () => {
    expect(choose({ mine, left, others: each(seats(2, 12), ["TE", 3000]) }).position).toBe("TE");
  });
});

describe("a starter at a position that is running out", () => {
  // Every other team has both its backs, so this team's open spot is the last one.
  const others = each([...seats(2, 12), ...seats(2, 12)], ["RB", 3000]);
  const mine: Man[] = [["QB", 3000], ["TE", 3000], ...many(3, ["WR", 3000]), ["RB", 3000]];
  const left = (backs: number): Man[] => [...many(6, ["WR", 1000]), ...many(backs, ["RB", 810]), ...many(20, ["RB", 100])];

  it("comes before a better player elsewhere when he is the last good one", () => {
    expect(choose({ mine, others, left: left(1) })).toMatchObject({ position: "RB", reason: "need" });
  });

  it("waits while there are more good ones than open spots", () => {
    expect(choose({ mine, others, left: left(2) })).toMatchObject({ position: "WR", reason: "draw" });
  });
});

describe("the late settle", () => {
  const six: Man[] = [["QB", 3000], ...many(2, ["RB", 3000]), ...many(3, ["WR", 3000])];
  const others = each(seats(2, 12), ["TE", 3000]);
  // The last good tight end is worth 60 percent of the best player who fills a spot. The
  // usual least is 80 percent, and 56 once it is late.
  const left: Man[] = [...many(6, ["WR", 1000]), ["TE", 600], ...many(20, ["TE", 100])];

  it("takes a starter worth less by the round that could have filled every required spot", () => {
    expect(choose({ mine: [...six, ["WR", 3000]], others, left })).toMatchObject({ position: "TE", reason: "need" });
  });

  it("holds out for a better one a round before that", () => {
    expect(choose({ mine: six, others, left })).toMatchObject({ position: "WR", reason: "draw" });
  });
});

describe("a third player from one NFL team", () => {
  const mine: Man[] = [["QB", 3000], ["TE", 3000], ...many(2, ["RB", 3000]), ...many(2, ["WR", 3000, "AAA"])];
  const others = each([...seats(2, 12), ...seats(2, 12), ...seats(2, 12)], ["WR", 3000]);
  // Worth 1,200 to the team either way: a third from one NFL team counts at 60 percent.
  const left = (receiver: Man): Man[] => [receiver, ...many(6, ["RB", 1490]), ...many(20, ["WR", 100])];

  it("is not taken only because his position is running out", () => {
    expect(choose({ mine, others, left: left(["WR", 2000, "AAA"]) })).toMatchObject({ position: "RB", reason: "draw" });
  });

  it("does not stop a receiver from another NFL team", () => {
    expect(choose({ mine, others, left: left(["WR", 1200, "BBB"]) })).toMatchObject({ position: "WR", reason: "need" });
  });
});

describe("the head start a format gives", () => {
  // The standard numbers give none since MD-T138. An owner can still turn it on.
  const HEAD_START = withWeight(
    withWeight(withWeight(CALM, "superflexQbNudge", 1.25), "tePremiumTeNudge", 1.15),
    `modes.${PLAN}.patience`,
    0,
  );

  it("calls a superflex quarterback while there are a few more good ones than teams without one", () => {
    // Three teams have none and five good ones are left. 3 x 1.5 is under five, and 1.25 times that is over.
    const board: Board = {
      weights: HEAD_START,
      superflex: true,
      lineup: { ...LINEUP, SUPER_FLEX: 1 },
      mine: [...many(2, ["RB", 3000]), ...many(3, ["WR", 3000]), ["TE", 3000]],
      others: each(seats(2, 10), ["QB", 3000]),
      left: [...many(6, ["RB", 1100]), ...many(5, ["QB", 1000]), ...many(20, ["QB", 100])],
    };
    expect(choose(board)).toMatchObject({ position: "QB", reason: "need" });
    expect(choose({ ...board, weights: withWeight(HEAD_START, "superflexQbNudge", 1) }).reason).toBe("draw");
  });

  it("does the same for a tight end in tight end premium", () => {
    // Sixteen teams, seven with none, and eight good ones left. 7 x 1.15 is just over eight.
    const board: Board = {
      weights: HEAD_START,
      tePremium: true,
      teams: 16,
      mine: [["QB", 3000], ...many(2, ["RB", 3000]), ...many(3, ["WR", 3000])],
      others: each(seats(2, 10), ["TE", 3000]),
      left: [...many(6, ["RB", 1100]), ...many(8, ["TE", 1000]), ...many(20, ["TE", 100])],
    };
    expect(choose(board)).toMatchObject({ position: "TE", reason: "need" });
    expect(choose({ ...board, weights: withWeight(HEAD_START, "tePremiumTeNudge", 1) }).reason).toBe("draw");
    expect(choose({ ...board, tePremium: false }).reason).toBe("draw");
  });
});

describe("the last call", () => {
  const mine: Man[] = [["QB", 3000], ...many(2, ["RB", 3000]), ...many(3, ["WR", 3000])];
  // Patience pulls the other way, and has tests of its own.
  const weights = withWeight(CALM, `modes.${PLAN}.patience`, 0);
  // Every other team has a tight end. Thirteen or twelve of the top fifteen are gone, and two
  // good ones for one open spot is not running out yet.
  const others = (spares: number) => [...each(seats(2, 12), ["TE", 3000]), ...each(seats(2, 1 + spares), ["TE", 900])];
  const left = (good: number): Man[] => [...many(6, ["RB", 1000]), ...many(good, ["TE", 850]), ...many(20, ["TE", 100])];

  it("lifts a tight end over a slightly better back when the top fifteen are nearly gone", () => {
    expect(choose({ mine, others: others(2), left: left(2), weights })).toMatchObject({ position: "TE", reason: "draw" });
  });

  it("does not lift him with one more of them left", () => {
    expect(choose({ mine, others: others(1), left: left(3), weights })).toMatchObject({ position: "RB", reason: "draw" });
  });
});

describe("what a team leans toward", () => {
  const roomId = "lean-room";
  const mine: Man[] = [["TE", 3000], ["QB", 3000], ...many(3, ["RB", 3000]), ...many(4, ["WR", 3000])];
  const board = (seat: number, positionLean: number): Board => ({
    roomId, seat, mine,
    others: [],
    left: [...many(10, ["TE", 2000]), ...many(10, ["RB", 1000]), ...many(10, ["WR", 1000])],
    weights: withWeight(CALM, `modes.${PLAN}.positionLean`, positionLean),
  });
  const seatWhere = (test: (lean: number) => boolean) =>
    seats(1, 12).find((seat) => test(positionLeans(roomId, seat).TE))!;

  it("keeps a team with little interest in tight ends to one, and only such a team", () => {
    const cold = seatWhere((lean) => lean < -0.25);
    const usual = seatWhere((lean) => Math.abs(lean) < 0.25);
    expect(choose(board(cold, 0.14)).weighed).not.toContain("TE");
    expect(choose(board(cold, 0)).weighed).toContain("TE");
    expect(choose(board(usual, 0.14)).weighed).toContain("TE");
  });
});
