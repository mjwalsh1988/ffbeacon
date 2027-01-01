import { describe, expect, it } from "vitest";

import {
  addToQueue,
  filterPool,
  moveDownInQueue,
  moveUpInQueue,
  orderPool,
  poolFilters,
  removeFromQueue,
  type OrderedPool,
} from "./orderings";
import {
  playerEntryId,
  rookiePickEntryId,
  type LineupSlots,
  type PlayerEntry,
  type PoolEntry,
  type RookiePickEntry,
} from "./types";

function player(id: string, rank: number, extra: Partial<PlayerEntry> = {}): PlayerEntry {
  return {
    kind: "player",
    entryId: playerEntryId(id),
    playerId: id,
    sleeperId: null,
    name: id,
    sortName: id.toLowerCase(),
    position: "WR",
    nflTeam: null,
    ageDecimal: null,
    isRookie: false,
    value: 1000 - rank * 100,
    overallRank: rank,
    positionRank: rank,
    tier: 1,
    adp: null,
    production: null,
    stats: null,
    injury: null,
    ...extra,
  };
}

function pick(slot: number, estimatedValue: number | null): RookiePickEntry {
  return {
    kind: "rookie_pick",
    entryId: rookiePickEntryId(2027),
    classYear: 2027,
    round: 1,
    slot,
    estimatedValue,
  };
}

// Values: a 900, b 800, c 700, d 600.
const players = [player("a", 1), player("b", 2), player("c", 3), player("d", 4)];
const context = { teams: 2 };
const names = (result: OrderedPool) => result.rows.map((r) => r.name);
const values = { id: "values", formatSlug: null } as const;
const myBoard = { id: "my_board", boardId: "x" } as const;

describe("orderPool", () => {
  it("orders by overall rank, never by value, then by name", () => {
    const entries = [
      player("zed", 2, { value: 999 }),
      player("amy", 2, { value: 5 }),
      player("low", 1, { value: null }),
    ];
    const result = orderPool(entries, values, context);
    expect(names(result)).toEqual(["low", "amy", "zed"]);
    expect(result.rows.map((r) => r.order)).toEqual([1, 2, 3]);
  });

  it("uses another format's ranks, the rest following in room order", () => {
    const formatRanks = new Map([
      ["c", 1],
      ["a", 2],
    ]);
    const other = { id: "values", formatSlug: "other" } as const;
    const result = orderPool(players, other, { teams: 2, formatRanks });
    expect(names(result)).toEqual(["c", "a", "b", "d"]);
    expect(result.fallback).toBeNull();
    // The room's own format ignores them.
    expect(names(orderPool(players, values, { teams: 2, formatRanks }))).toEqual(["a", "b", "c", "d"]);
  });

  it("says so when another format's ranks are missing", () => {
    const other = { id: "values", formatSlug: "other" } as const;
    for (const formatRanks of [null, new Map<string, number>()]) {
      const result = orderPool(players, other, { teams: 2, formatRanks });
      expect(names(result)).toEqual(["a", "b", "c", "d"]);
      expect(result.fallback).toBe("format_ranks_missing");
    }
    expect(orderPool(players, values, context).fallback).toBeNull();
  });

  it("orders by ADP with players lacking it following in FF Beacon order", () => {
    const entries = [
      player("a", 1),
      player("b", 2, { adp: 9 }),
      player("c", 3),
      player("d", 4, { adp: 1.5 }),
    ];
    expect(names(orderPool(entries, { id: "adp" }, context))).toEqual(["d", "b", "a", "c"]);
  });

  it("breaks an ADP tie by FF Beacon order", () => {
    const entries = [player("b", 2, { adp: 5 }), player("a", 1, { adp: 5 })];
    expect(names(orderPool(entries, { id: "adp" }, context))).toEqual(["a", "b"]);
  });

  it("places a pick among the players in ADP order", () => {
    // Order d 600, b 800, a 900, c 700: after a, only d is out of place.
    const entries = [
      player("a", 1),
      player("b", 2, { adp: 9 }),
      player("c", 3),
      player("d", 4, { adp: 1.5 }),
      pick(1, 750),
    ];
    const result = orderPool(entries, { id: "adp" }, context);
    expect(names(result)).toEqual(["d", "b", "a", "2027 1.01", "c"]);
    expect(result.rows.map((r) => [r.order, r.approxPlace])).toEqual([
      [1, null],
      [2, null],
      [3, null],
      [null, 4],
      [4, null],
    ]);
  });

  it("orders A to Z by sort name, with the picks together under their label", () => {
    const entries: PoolEntry[] = [
      player("1", 1, { name: "Al Zed", sortName: "zed al" }),
      player("2", 2, { name: "Bo Able", sortName: "able bo" }),
      player("3", 3, { name: "Cy \u00c9ze", sortName: "\u00e9ze cy" }),
      pick(2, 100),
      pick(1, 500),
    ];
    expect(names(orderPool(entries, { id: "name" }, context))).toEqual([
      "Bo Able",
      "Cy \u00c9ze",
      "2027 1.01",
      "2027 1.02",
      "Al Zed",
    ]);
    // "About Nth" comes from FF Beacon order, not from the alphabet. Every player
    // is worth more than 500, so both picks rank behind all three.
    const rows = orderPool(entries, { id: "name" }, context).rows;
    expect(rows.map((r) => r.order)).toEqual([1, 2, null, null, 3]);
    expect(rows.map((r) => r.approxPlace)).toEqual([null, null, 4, 4, null]);
  });

  it("places each pick by its estimated value, ties going after the players", () => {
    const entries = [...players, pick(1, 800), pick(2, 650)];
    expect(names(orderPool(entries, values, context))).toEqual([
      "a",
      "b",
      "2027 1.01",
      "c",
      "2027 1.02",
      "d",
    ]);
  });

  it("keeps a pick behind every player tied at the value cap", () => {
    const entries = [
      player("a", 1, { value: 1000 }),
      player("b", 2, { value: 1000 }),
      player("c", 3, { value: 400 }),
      pick(1, 1000),
    ];
    expect(names(orderPool(entries, values, context))).toEqual(["a", "b", "2027 1.01", "c"]);
  });

  it("sorts a pick with no value directly after the previous pick", () => {
    const entries = [...players, pick(1, 800), pick(2, null)];
    expect(names(orderPool(entries, values, context))).toEqual([
      "a",
      "b",
      "2027 1.01",
      "2027 1.02",
      "c",
      "d",
    ]);
  });

  it("handles picks with no value at the front or everywhere", () => {
    const front = [...players, pick(1, null), pick(2, 800)];
    expect(names(orderPool(front, values, context)).slice(2, 4)).toEqual(["2027 1.01", "2027 1.02"]);
    const none = [...players, pick(1, null), pick(2, null)];
    expect(names(orderPool(none, values, context)).slice(4)).toEqual(["2027 1.01", "2027 1.02"]);
  });

  it("never lets a later pick pass an earlier one", () => {
    const entries = [...players, pick(1, 700), pick(2, 900)];
    expect(names(orderPool(entries, values, context)).slice(3, 5)).toEqual(["2027 1.01", "2027 1.02"]);
  });

  it("puts a partial board first with its tiers, then everyone else", () => {
    const board = { playerIds: ["d", "b"], tierBreaks: [1] };
    const result = orderPool(players, myBoard, { teams: 2, board });
    expect(names(result)).toEqual(["d", "b", "a", "c"]);
    expect(result.rows.map((r) => r.boardTier)).toEqual([1, 2, null, null]);
    expect(result.skippedBoardPlayers).toBe(0);
  });

  it("skips and counts board players outside the pool, keeping tier ranks", () => {
    const board = { playerIds: ["lb", "d", "k", "b", "d"], tierBreaks: [2] };
    const result = orderPool(players, { id: "staff_board", boardId: "x" }, { teams: 2, board });
    expect(names(result)).toEqual(["d", "b", "a", "c"]);
    expect(result.rows.map((r) => r.boardTier)).toEqual([1, 2, null, null]);
    expect(result.skippedBoardPlayers).toBe(2);
  });

  it("gives a pick the tier around it in a board order", () => {
    // a 900, d 600, b 800, c 700: after a, nothing is out of place but b and c
    // being worth less than the pick.
    const board = { playerIds: ["a", "d", "b"], tierBreaks: [1] };
    const result = orderPool([...players, pick(1, 850)], myBoard, { teams: 2, board });
    expect(names(result)).toEqual(["a", "2027 1.01", "d", "b", "c"]);
    expect(result.rows.map((r) => r.boardTier)).toEqual([1, 1, 2, 2, null]);
  });

  it("places a pick among its neighbors on a position board", () => {
    const entries = [
      player("w1", 1, { value: 900 }),
      player("w2", 2, { value: 800 }),
      player("r1", 3, { value: 700, position: "RB" }),
      player("w3", 4, { value: 600 }),
      player("r2", 5, { value: 500, position: "RB" }),
      pick(1, 650),
    ];
    // r1, r2, w1, w2, w3. Out of place by slot 0 to 5: 3, 2, 3, 2, 1, 2.
    const board = { playerIds: ["r1", "r2"], tierBreaks: [] };
    const result = orderPool(entries, myBoard, { teams: 2, board });
    expect(names(result)).toEqual(["r1", "r2", "w1", "w2", "2027 1.01", "w3"]);
    expect(result.rows[4].approxPlace).toBe(5);
  });

  it("places a pick on a partial board", () => {
    // d, a, b, c. Out of place by slot 0 to 4: 2, 3, 2, 1, 2.
    const board = { playerIds: ["d", "a"], tierBreaks: [1] };
    const result = orderPool([...players, pick(1, 750)], myBoard, { teams: 2, board });
    expect(names(result)).toEqual(["d", "a", "b", "2027 1.01", "c"]);
  });

  it("takes the earliest of two equally good slots", () => {
    // b, a, c, d. Out of place by slot 0 to 4: 1, 2, 1, 2, 3.
    const board = { playerIds: ["b", "a"], tierBreaks: [] };
    const result = orderPool([...players, pick(1, 850)], myBoard, { teams: 2, board });
    expect(names(result)).toEqual(["2027 1.01", "b", "a", "c", "d"]);
  });

  it("numbers a tier after one made only of skipped players", () => {
    const board = { playerIds: ["d", "x", "y", "b"], tierBreaks: [1, 3] };
    const result = orderPool(players, myBoard, { teams: 2, board });
    expect(result.rows.map((r) => r.boardTier)).toEqual([1, 3, null, null]);
  });

  it("falls back to FF Beacon order when there is no board, and says so", () => {
    const result = orderPool(players, myBoard, context);
    expect(names(result)).toEqual(["a", "b", "c", "d"]);
    expect(result.fallback).toBe("board_missing");
  });

  it("removes taken players by id and picks by count, keeping order numbers", () => {
    const entries = [...players, pick(1, 800), pick(2, 700), { ...pick(1, 600), round: 2 }];
    const result = orderPool(entries, values, {
      teams: 2,
      takenEntryIds: new Set([playerEntryId("b")]),
      rookiePicksTaken: 1,
    });
    expect(result.rows.map((r) => [r.name, r.order, r.approxPlace, r.draftable])).toEqual([
      ["a", 1, null, true],
      ["c", 3, null, true],
      ["2027 1.02", null, 4, true],
      ["d", 4, null, true],
      ["2027 2.01", null, 5, false],
    ]);
    expect(new Set(result.rows.map((r) => r.key)).size).toBe(result.rows.length);
  });

  it("gives a player the same order number with rookie picks on or off", () => {
    const numbers = (entries: PoolEntry[]) =>
      orderPool(entries, values, context)
        .rows.filter((r) => r.entry.kind === "player")
        .map((r) => [r.name, r.order]);
    expect(numbers([...players, pick(1, 800), pick(2, 650)])).toEqual(numbers(players));
  });

  it("gives a pick with no value no approximate place", () => {
    const result = orderPool([...players, pick(1, 800), pick(2, null)], values, context);
    expect(result.rows.filter((r) => r.order === null).map((r) => r.approxPlace)).toEqual([3, null]);
  });

  it("has no pick rows once every rookie pick is taken", () => {
    const { rows } = orderPool([...players, pick(1, 800), pick(2, 700)], values, {
      teams: 2,
      rookiePicksTaken: 2,
    });
    expect(rows.map((r) => [r.name, r.order])).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 3],
      ["d", 4],
    ]);
    expect(filterPool(rows, { filter: "ROOKIE_PICKS" })).toEqual([]);
  });
});

describe("filters", () => {
  const entries: PoolEntry[] = [
    player("1", 1, { name: "Jos\u00e9 D'Andre", position: "QB" }),
    player("2", 2, { name: "Sam Young", position: "RB", isRookie: true }),
    pick(1, 5000),
    pick(2, 10),
  ];
  const { rows } = orderPool(entries, values, context);
  const found = (options: Parameters<typeof filterPool>[1]) => filterPool(rows, options).map((r) => r.name);

  it("searches by name ignoring case, accents and punctuation", () => {
    expect(found({ search: "  jose dandre " })).toEqual(["Jos\u00e9 D'Andre"]);
    expect(found({ search: "1.02", filter: "ROOKIE_PICKS" })).toEqual(["2027 1.02"]);
    expect(found({ search: "1.02" })).toEqual([]);
  });

  it("finds rookie picks by the words rookie and pick", () => {
    for (const search of ["rookie", "Pick", "2027 Rookie Pick 1.01", "2027 1.01"]) {
      expect(found({ search })).toEqual(["2027 1.01"]);
    }
    expect(found({ search: "rookie", filter: "ROOKIE_PICKS" })).toEqual(["2027 1.01", "2027 1.02"]);
  });

  it("filters by chip", () => {
    expect(found({ filter: "QB" })).toEqual(["Jos\u00e9 D'Andre"]);
    expect(found({ filter: "ROOKIES" })).toEqual(["Sam Young"]);
    expect(found({ filter: "ROOKIE_PICKS" })).toEqual(["2027 1.01", "2027 1.02"]);
    expect(found({})).toEqual(["2027 1.01", "Jos\u00e9 D'Andre", "Sam Young"]);
  });

  it("lists only the next pick outside the picks chip after picks are taken", () => {
    const after = orderPool(entries, values, { teams: 2, rookiePicksTaken: 1 }).rows;
    const picks = (filter: "ALL" | "ROOKIE_PICKS") =>
      filterPool(after, { filter })
        .filter((r) => r.entry.kind === "rookie_pick")
        .map((r) => [r.name, r.draftable]);
    expect(picks("ALL")).toEqual([["2027 1.02", true]]);
    expect(picks("ROOKIE_PICKS")).toEqual([["2027 1.02", true]]);
    const before = filterPool(rows, { filter: "ROOKIE_PICKS" }).map((r) => r.draftable);
    expect(before).toEqual([true, false]);
  });

  it("offers K, DEF and Rookie picks only when the room has them", () => {
    const lineup: LineupSlots = { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, SUPER_FLEX: 0, K: 0, DEF: 0 };
    expect(poolFilters(lineup, false)).toEqual(["ALL", "QB", "RB", "WR", "TE", "ROOKIES"]);
    expect(poolFilters({ ...lineup, K: 1, DEF: 1 }, true)).toEqual([
      "ALL",
      "QB",
      "RB",
      "WR",
      "TE",
      "K",
      "DEF",
      "ROOKIE_PICKS",
      "ROOKIES",
    ]);
  });
});

describe("queue", () => {
  it("adds once, removes and moves", () => {
    expect(addToQueue(["r:2027"], "r:2027")).toEqual(["r:2027"]);
    expect(addToQueue(["a"], "b")).toEqual(["a", "b"]);
    expect(removeFromQueue(["a", "b"], "a")).toEqual(["b"]);
    expect(moveUpInQueue(["a", "b", "c"], "b")).toEqual(["b", "a", "c"]);
    expect(moveDownInQueue(["a", "b", "c"], "b")).toEqual(["a", "c", "b"]);
    expect(moveUpInQueue(["a", "b"], "a")).toEqual(["a", "b"]);
    expect(moveDownInQueue(["a", "b"], "b")).toEqual(["a", "b"]);
    expect(moveUpInQueue(["a", "b"], "zz")).toEqual(["a", "b"]);
  });
});
