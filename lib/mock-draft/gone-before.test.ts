import { describe, expect, it } from "vitest";
import { resolveRoomCpu } from "./cpu-plans";
import { goneBefore, nextTurnOf, rankedPool, type GoneLevel } from "./gone-before";
import { dynastyDefaultLineup } from "./kinds/dynasty-startup";
import { seatForRoomPick } from "./order";
import { starterNeed } from "./starter-need";
import { buildSyntheticPool, simulateDraft, syntheticFormat } from "./test-fixtures";
import type { DraftOrderType, InjuryInfo, PlayerEntry, PoolEntry, RoomPick } from "./types";

const pool = buildSyntheticPool({ superflex: false });
const ranked = rankedPool(pool, 12);
const LINEUP = dynastyDefaultLineup({ isSuperflex: false });
const need = starterNeed(LINEUP, false);

/** The first picks of a draft, best rank first. */
const made = (count: number, order: DraftOrderType = "snake", from: readonly PoolEntry[] = ranked) =>
  from.slice(0, count).map((entry, i) => ({
    kind: entry.kind,
    entryId: entry.entryId,
    position: entry.kind === "player" ? entry.position : undefined,
    seat: seatForRoomPick(i + 1, 12, order),
    pickNo: i + 1,
    seq: i + 1,
  })) as RoomPick[];
const turnAt = (seat: number, count: number, draftOrder: DraftOrderType = "snake", rounds = 20) =>
  nextTurnOf({ seat, picks: made(count, draftOrder), teams: 12, rounds, draftOrder });

describe("the turn a mark is about", () => {
  it("is the turn after this one on the clock, and the coming one otherwise", () => {
    expect(turnAt(3, 2)).toMatchObject({ pickNo: 22, onClock: true });
    expect(turnAt(3, 2)!.seats).toHaveLength(18);
    expect(turnAt(3, 5)).toMatchObject({ pickNo: 22, onClock: false });
    expect(turnAt(3, 5)!.seats).toHaveLength(16);
  });

  it("follows the order of the room", () => {
    expect(turnAt(3, 2, "linear")).toMatchObject({ pickNo: 15 });
    // With third round reversal, seat 12 picks 12, 13, then 25 and not 36.
    expect(turnAt(12, 13, "snake_3rr")).toMatchObject({ pickNo: 25, onClock: false });
    expect(turnAt(12, 11)).toMatchObject({ pickNo: 13, onClock: true, seats: [] });
  });

  it("is null with no pick left", () => {
    expect(turnAt(3, 21, "snake", 2)).toBeNull();
    expect(turnAt(3, 24, "snake", 2)).toBeNull();
  });
});

const marksAt = (seat: number, count: number, from = ranked, picks = made(count)) => {
  const { seats } = nextTurnOf({ seat, picks, teams: 12, rounds: 20, draftOrder: "snake" })!;
  return goneBefore({ ranked: from, picks, seats, need });
};

describe("who is likely gone", () => {
  it("goes from likely to no mark down the list, and leaves out the drafted", () => {
    const marks = marksAt(1, 24);
    expect(marks.get(ranked[24].entryId)).toBe("likely");
    expect(marks.has(ranked[0].entryId)).toBe(false);
    expect(marks.has(ranked[200].entryId)).toBe(false);
  });

  it("marks nobody when the next pick is under three picks away", () => {
    expect(marksAt(12, 11).size).toBe(0);
    expect(marksAt(3, 19).size).toBe(0);
    expect(marksAt(3, 18).size).toBeGreaterThan(0);
  });

  it("holds back a position the teams in between are full at", () => {
    const best = ranked.find((entry): entry is PlayerEntry => entry.kind === "player" && entry.position === "TE")!;
    const from = [best, ...ranked.filter((entry) => entry !== best)];
    const seats = Array.from({ length: 12 }, (_, i) => i + 1);
    const marks = (tightEndsEach: number) => {
      const picks = seats.flatMap((seat) =>
        Array.from({ length: tightEndsEach }, (_, i) => ({ kind: "player", entryId: `x${seat}-${i}`, position: "TE", seat })),
      ) as RoomPick[];
      return goneBefore({ ranked: from, picks, seats, need }).get(best.entryId);
    };
    expect(marks(0)).toBe("likely");
    expect(marks(4)).toBe("maybe");
  });

  it("does not expect a player listed out to go first", () => {
    const injury = { status: "IR", bodyPart: "Achilles", level: null, missedBySeason: null, limitedHistory: false } as unknown as InjuryInfo;
    const from = ranked.map((entry, i) => (i === 24 && entry.kind === "player" ? { ...entry, injury } : entry));
    expect(marksAt(1, 24, from).get(ranked[24].entryId)).not.toBe("likely");
  });

  it("uses average draft position where the pool has it", () => {
    const late = ranked.map((entry, i) =>
      entry.kind === "player" ? { ...entry, adp: i === 30 ? 1 : i + 2 } : entry,
    );
    const plain = ranked.map((entry, i) => (entry.kind === "player" ? { ...entry, adp: i + 1 } : entry));
    const order: GoneLevel[] = ["likely", "maybe", "safe"];
    const id = ranked[30].entryId;
    expect(order.indexOf(marksAt(1, 20, late).get(id)!)).toBeLessThanOrEqual(order.indexOf(marksAt(1, 20, plain).get(id)!));
  });

  it("counts rookie picks as picks that will be used, and never marks them", () => {
    const withRookies = rankedPool(buildSyntheticPool({ superflex: false, teams: 12, rookieRounds: 4 }), 12);
    const marks = goneBefore({ ranked: withRookies, picks: [], seats: Array.from({ length: 22 }, (_, i) => (i % 12) + 1), need });
    expect([...marks.keys()].some((id) => id.startsWith("r:"))).toBe(false);
  });
});

/**
 * Measured on real pools (scripts/mock-draft-reads-sim.ts --seed): "Likely gone" went 79 to
 * 93 percent of the time and "Should be there" stayed 73 to 76, by format and order.
 */
describe("on whole simulated drafts", () => {
  it.each([
    ["1QB", false, false],
    ["superflex", true, false],
    ["1QB TE premium", false, true],
    ["superflex TE premium", true, true],
  ] as const)("%s: likely gone is right at least 60 percent of the time", (name, superflex, tePremium) => {
    const entries = buildSyntheticPool({ superflex });
    const lineup = dynastyDefaultLineup({ isSuperflex: superflex });
    const own = starterNeed(lineup, superflex);
    const line = rankedPool(entries, 12);
    const count = { likely: [0, 0], maybe: [0, 0], safe: [0, 0] };
    for (const draftOrder of ["snake", "linear", "snake_3rr"] as const) {
      const roomId = `gone-${name}-${draftOrder}`;
      const teams = Array.from({ length: 12 }, (_, i) => ({ seat: i + 1, plan: "mix" as const }));
      const { weights, plans } = resolveRoomCpu({ roomId, override: null, teams });
      const picks = simulateDraft({
        roomId, pool: entries, lineup, draftOrder, weights,
        format: syntheticFormat(superflex, tePremium),
        planForSeat: (seat) => plans.get(seat)!,
      });
      const pickOf = new Map(picks.map((pick) => [pick.entryId, pick]));
      for (let at = 0; at < picks.length; at += 1) {
        const before = picks.slice(0, at);
        const seat = picks[at].seat;
        const turn = nextTurnOf({ seat, picks: before, teams: 12, rounds: 20, draftOrder });
        if (!turn) continue;
        for (const [id, level] of goneBefore({ ranked: line, picks: before, seats: turn.seats, need: own })) {
          const pick = pickOf.get(id);
          if (pick?.pickNo === at + 1) continue;
          count[level][0] += 1;
          if (pick && pick.pickNo < turn.pickNo) count[level][1] += 1;
        }
      }
    }
    expect(count.likely[1] / count.likely[0]).toBeGreaterThan(0.6);
    expect(count.safe[1] / count.safe[0]).toBeLessThan(0.4);
  }, 60_000);
});
