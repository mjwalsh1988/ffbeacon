import { describe, expect, it } from "vitest";
import { dynastyDefaultLineup } from "./kinds/dynasty-startup";
import { adpPlaces, bestPicks, compareSteals, judgePick, judgePicks, markWords, pickBar, rankGapWords, STEAL_ORDER_WORDS, STEAL_RULE_WORDS, stealWords, timesMark } from "./pick-value";
import { buildSyntheticPool, simulateDraft, syntheticFormat } from "./test-fixtures";
import type { PoolEntry, RoomPick } from "./types";

const at = (place: number, overallRank: number, adpPlace: number | null = null) =>
  judgePick({ place, overallRank, adpPlace });

describe("judgePick", () => {
  it("asks for 5 places early and 15 percent later, rounded up", () => {
    expect([1, 33, 34, 121, 140].map(pickBar)).toEqual([5, 5, 6, 19, 21]);
    expect(at(10, 5).kind).toBe("steal");
    expect(at(10, 6).kind).toBeNull();
    expect(at(10, 15).kind).toBe("reach");
    expect(at(10, 14).kind).toBeNull();
    expect(at(140, 119).kind).toBe("steal");
    expect(at(140, 120).kind).toBeNull();
  });

  it("calls a steal twice as large a big one", () => {
    expect(at(121, 44, 20)).toEqual({ place: 121, rank: 44, rankGap: 77, gap: 77, kind: "big_steal" });
    expect(at(32, 24, 9)).toMatchObject({ gap: 8, kind: "steal" });
  });

  it("needs rank and ADP to agree, and uses the smaller of the two", () => {
    expect(at(50, 20, 48)).toMatchObject({ rankGap: 30, gap: 2, kind: null });
    expect(at(50, 20, 60)).toMatchObject({ gap: 0, kind: null });
    expect(at(50, 80, 62)).toMatchObject({ rankGap: -30, gap: -12, kind: "reach" });
    expect(at(50, 80, 40)).toMatchObject({ gap: 0, kind: null });
  });

  it("cannot find a steal among the first five picks", () => {
    for (let place = 1; place <= 5; place += 1) expect(at(place, 1).kind).toBeNull();
  });
});

const player = (n: number, over: object = {}) =>
  ({ kind: "player", playerId: `p${n}`, overallRank: n, adp: n, position: "WR", ...over }) as PoolEntry;
const pick = (pickNo: number, rank: number, over: object = {}) =>
  ({ kind: "player", pickNo, playerId: `p${rank}`, overallRank: rank, position: "WR", seat: 1, ...over }) as RoomPick;
const rookie = (pickNo: number) => ({ kind: "rookie_pick", pickNo, seat: 1, classYear: 2027 }) as RoomPick;

describe("judgePicks", () => {
  it("does not count rookie picks drafted before", () => {
    const judged = judgePicks([rookie(1), rookie(2), pick(4, 2), pick(3, 1)]);
    expect([...judged.keys()].sort()).toEqual([3, 4]);
    expect(judged.get(4)).toMatchObject({ place: 2, rankGap: 0 });
  });

  it("never judges or counts a kicker or a defense, so they give later players no free places", () => {
    const early = Array.from({ length: 24 }, (_, i) => pick(i + 1, 310 + i, { position: i % 2 ? "K" : "DEF" }));
    const filler = Array.from({ length: 199 }, (_, i) => pick(i + 25, i + 1));
    const judged = judgePicks([...early, ...filler, pick(224, 190)]);
    expect(judged.size).toBe(200);
    expect(judged.get(224)).toMatchObject({ place: 200, rankGap: 10, kind: null });
  });

  it("leaves kickers and defenses out of the places by ADP", () => {
    const pool = [player(1, { position: "K" }), player(2, { position: "DEF" }), player(3)];
    expect([...adpPlaces(pool)]).toEqual([["p3", 1]]);
  });

  it("places players by ADP and leaves out those with none", () => {
    const places = adpPlaces([player(1, { adp: 8.5 }), player(2, { adp: 3.1 }), player(3, { adp: null }), player(4, { adp: 0 })]);
    expect([...places]).toEqual([["p2", 1], ["p1", 2]]);
  });
});

describe("the order of steals", () => {
  const steal = (rank: number, place: number) => ({ rank, place, gap: place - rank, pickNo: place });
  const order = (...steals: ReturnType<typeof steal>[]) => [...steals].sort(compareSteals).map((one) => one.rank);

  it("puts a high ranked player who fell far ahead of a late bench player with more places", () => {
    expect(order(steal(182, 229), steal(43, 85))).toEqual([43, 182]);
    expect(order(steal(182, 229), steal(15, 39))).toEqual([15, 182]);
    expect(order(steal(132, 186), steal(30, 78))).toEqual([30, 132]);
  });

  it("prints the measure the order goes by, which falls from the top of the list down", () => {
    const list = [steal(115, 150), steal(4, 30), steal(28, 40), steal(182, 229)].sort(compareSteals);
    const times = list.map(timesMark);
    expect(list[0].rank).toBe(4);
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(markWords(times[0])).toBe("5.2 times the steal mark");
    expect(STEAL_ORDER_WORDS).toContain("20 places early can beat 30 places late");
    // The example in that sentence holds.
    expect(order(steal(170, 200), steal(10, 30))).toEqual([10, 170]);
  });

  it("goes by more places, then the earlier pick, when two are equal against the bar", () => {
    // 12 places over a bar of 6, and 10 over a bar of 5.
    expect(order(steal(20, 30), steal(28, 40))).toEqual([28, 20]);
    expect([{ gap: 6, place: 20, pickNo: 24 }, { gap: 6, place: 20, pickNo: 21 }].sort(compareSteals)[0].pickNo).toBe(21);
  });

  it("fills a team's best picks by the same measure", () => {
    const row = (playerId: string, rank: number, place: number) => ({ playerId, place, gap: place - rank });
    const rows = [row("late", 190, 215), row("early", 16, 20), row("steal", 50, 60), row("mid", 90, 100)];
    expect(bestPicks(rows, [{ playerId: "steal" }]).map((one) => one.playerId)).toEqual(["steal", "early", "late"]);
  });
});

it("says both halves of the rule", () => {
  expect(STEAL_RULE_WORDS).toContain("past his rank");
  expect(STEAL_RULE_WORDS).toContain("Sleeper ADP");
});

describe("a whole draft", () => {
  const lineup = dynastyDefaultLineup({ isSuperflex: true });
  // ADP that strays from rank by more as the draft goes on, as the real lists do.
  const pool = buildSyntheticPool({ rookieRounds: 4 }).map((entry) =>
    entry.kind === "player"
      ? { ...entry, adp: Math.max(1, entry.overallRank * (1 + (((entry.overallRank * 37) % 41) - 20) / 100)) }
      : entry,
  );

  it.each(["steals-a", "steals-b", "steals-c"])("calls 5 to 20 percent of picks a steal, %s", (roomId) => {
    const picks = simulateDraft({ roomId, pool, format: syntheticFormat(true), lineup });
    const share = (judged: ReturnType<typeof judgePicks>) => {
      const all = [...judged.values()];
      return all.filter((one) => one.kind === "steal" || one.kind === "big_steal").length / all.length;
    };
    const live = share(judgePicks(picks, adpPlaces(pool)));
    expect(live).toBeGreaterThanOrEqual(0.05);
    expect(live).toBeLessThanOrEqual(0.2);
    // What a finished draft gets, with its pool gone.
    const saved = share(judgePicks(picks));
    expect(saved).toBeGreaterThanOrEqual(live);
    expect(saved).toBeLessThanOrEqual(0.2);
  });
});

it("says a gap in words", () => {
  expect([1, 23, 0, -9].map(rankGapWords)).toEqual([
    "1 place after his rank",
    "23 places after his rank",
    "right at his rank",
    "9 places before his rank",
  ]);
  expect(stealWords(77, true)).toBe("Big steal, 77 places");
});
