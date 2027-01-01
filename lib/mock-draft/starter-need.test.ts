import { describe, expect, it } from "vitest";
import { lastCallOf, requiredStarters, runningOutOf, scarcityOf, someTeamShort, starterNeed, startsTwoQuarterbacks } from "./starter-need";
import { buildSyntheticPool } from "./test-fixtures";
import type { LineupSlots, PlayerEntry, RoomPick } from "./types";

const LINEUP: LineupSlots = { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 2, SUPER_FLEX: 0, K: 0, DEF: 0 };

describe("starter need", () => {
  it("comes from the lineup, with flex spots shared between backs and receivers", () => {
    const need = starterNeed(LINEUP, false);
    expect(need.QB).toBe(1);
    expect(need.TE).toBe(1);
    expect(need.RB + need.WR).toBeCloseTo(7);
    expect(starterNeed({ ...LINEUP, TE: 2 }, false).TE).toBe(2);
    expect(starterNeed({ ...LINEUP, FLEX: 3 }, false).WR).toBeGreaterThan(need.WR);
  });

  it("counts two quarterback spots the same as superflex", () => {
    expect(startsTwoQuarterbacks(false, LINEUP)).toBe(false);
    expect(startsTwoQuarterbacks(true, LINEUP)).toBe(true);
    expect(startsTwoQuarterbacks(false, { ...LINEUP, QB: 2 })).toBe(true);
    expect(startsTwoQuarterbacks(false, { ...LINEUP, SUPER_FLEX: 1 })).toBe(true);
    expect(starterNeed({ ...LINEUP, QB: 2 }, true).QB).toBe(2);
  });
});

describe("the last call for a starter", () => {
  const pool = buildSyntheticPool();
  const tightEnds = pool.filter((entry): entry is PlayerEntry => entry.kind === "player" && entry.position === "TE");
  const NONE = { QB: 0, RB: 0, WR: 0, TE: 0 };
  /** Seats 1 up each took one of the best tight ends, and this team is seat 12. */
  const at = (taken: number, have = 0, spots = 1) => {
    const picks = tightEnds.slice(0, taken).map((entry, i) => ({
      kind: "player", entryId: entry.entryId, position: "TE", seat: (i % 11) + 1, pickNo: i + 1,
    })) as RoomPick[];
    const gone = new Set(picks.map((pick) => pick.entryId));
    const board = pool.filter((entry) => !gone.has(entry.entryId));
    const lineup = { ...LINEUP, TE: spots };
    return lastCallOf({ board, picks, teams: 12, need: starterNeed(lineup, false), have: { ...NONE, TE: have }, lineup });
  };

  it("comes when the good ones left are about as many as the teams without one", () => {
    // 15 good ones for 12 teams. With none taken, all teams wait and 15 are left.
    expect(at(0)(tightEnds[14])).toBe(false);
    // Seat 1 to 11 have one, 12 are gone: 3 are left for the last team. 14 gone leaves 1.
    expect(at(12)(tightEnds[14])).toBe(false);
    expect(at(14)(tightEnds[14])).toBe(true);
    // The next one down is no longer a good one.
    expect(at(14)(tightEnds[15])).toBe(false);
  });

  it("comes a little sooner in a league that starts two, but never at the start", () => {
    // 12 gone to 11 teams: 3 good ones left for 1 team.
    expect(at(12, 0, 1)(tightEnds[14])).toBe(false);
    expect(at(12, 0, 2)(tightEnds[14])).toBe(true);
    for (const teams of [10, 12, 14, 16]) {
      const lineup = { ...LINEUP, TE: 2 };
      const lastCall = lastCallOf({ board: pool, picks: [], teams, need: starterNeed(lineup, false), have: NONE, lineup });
      expect(tightEnds.some(lastCall)).toBe(false);
    }
  });

  it("is over once the team has one, and comes again for a second starting spot", () => {
    expect(at(14, 1)(tightEnds[14])).toBe(false);
    // Two spots: 30 good ones, and 29 are gone.
    expect(at(29, 1, 2)(tightEnds[29])).toBe(true);
    expect(at(29, 2, 2)(tightEnds[29])).toBe(false);
  });
});

describe("scarcity", () => {
  const pool = buildSyntheticPool();
  const tightEnds = pool.filter((entry): entry is PlayerEntry => entry.kind === "player" && entry.position === "TE");
  const at = (spots: number, picks: readonly RoomPick[] = [], board = pool) =>
    scarcityOf({ board, picks, teams: 12, need: starterNeed({ ...LINEUP, TE: spots }, false) });

  it("rises for a good tight end when the lineup starts two", () => {
    expect(at(2)(tightEnds[0])).toBeGreaterThan(at(1)(tightEnds[0]));
    expect(at(1)(tightEnds[0])).toBeGreaterThan(at(1)(tightEnds[5]));
  });

  it("is 0 for a player no better than what will be left, a spot nobody starts and a rookie pick", () => {
    expect(at(1)(tightEnds[20])).toBe(0);
    expect(at(0)(tightEnds[3])).toBe(0);
    const rookiePick = buildSyntheticPool({ rookieRounds: 4 }).find((entry) => entry.kind === "rookie_pick")!;
    expect(at(1)(rookiePick)).toBe(0);
  });

  it("counts only the spots teams still have open", () => {
    // Eleven teams took a poor tight end, so one good one is wanted and plenty are left.
    const picks = tightEnds.slice(-11).map((entry, i) => ({
      kind: "player", entryId: entry.entryId, position: "TE", seat: i + 1, pickNo: i + 1,
    })) as RoomPick[];
    const taken = new Set(picks.map((pick) => pick.entryId));
    const board = pool.filter((entry) => !taken.has(entry.entryId));
    expect(at(1, picks, board)(tightEnds[0])).toBeLessThan(at(1)(tightEnds[0]));
  });
});

describe("a required starter who is running out", () => {
  const pool = buildSyntheticPool();
  const NONE = { QB: 0, RB: 0, WR: 0, TE: 0 };
  const EVEN = { QB: 1, RB: 1, WR: 1, TE: 1 };
  const of = (position: string) =>
    pool.filter((entry): entry is PlayerEntry => entry.kind === "player" && entry.position === position);
  /** Seats 1 to 11 took the best ones in turn, and this team is seat 12. */
  const taken = (position: string, count: number) =>
    of(position).slice(0, count).map((entry, i) => ({
      kind: "player", entryId: entry.entryId, position, seat: (i % 11) + 1, pickNo: i + 1,
    })) as RoomPick[];
  const due = (position: "QB" | "RB" | "WR" | "TE", count: number, lineup = LINEUP, have = 0) => {
    const picks = taken(position, count);
    const gone = new Set(picks.map((pick) => pick.entryId));
    const board = pool.filter((entry) => !gone.has(entry.entryId));
    const isDue = runningOutOf({
      pool, board, picks, teams: 12, need: requiredStarters(lineup, false), have: { ...NONE, [position]: have }, hurry: EVEN,
    });
    return board.filter(isDue).map((entry) => entry.entryId);
  };

  it("is nobody at the start, at any position", () => {
    for (const position of ["QB", "RB", "WR", "TE"] as const) expect(due(position, 0)).toEqual([]);
  });

  it.each(["QB", "TE"] as const)("names the best %s left for the last team without one, and nobody once it has him", (position) => {
    // Eleven teams have one, so one spot is open and one player is named, good or not.
    for (const count of [14, 20]) expect(due(position, count)).toEqual([of(position)[count].entryId]);
    expect(due(position, 14, LINEUP, 1)).toEqual([]);
  });

  it("works the same for backs and receivers, all their spots together", () => {
    expect(due("RB", 30).length).toBeGreaterThan(0);
    expect(due("WR", 40).length).toBeGreaterThan(0);
    expect(due("RB", 30, LINEUP, 2)).toEqual([]);
  });

  it("never asks for a position the lineup does not start", () => {
    expect(due("TE", 20, { ...LINEUP, TE: 0 })).toEqual([]);
  });

  /** Who is due for a team with `have` tight ends, out of 12 teams of which `without` have none. */
  const tightEndsDue = ({ without, good, have = 0, spots = 1, hurry = 1 }: {
    without: number; good: number; have?: number; spots?: number; hurry?: number;
  }) => {
    const ends = of("TE").map((entry, i) => ({ ...entry, value: i < 12 - without ? 3000 : i < 12 - without + good ? 1000 : 100 }));
    const picks = ends.slice(0, 12 - without).map((entry, i) => ({
      kind: "player", entryId: entry.entryId, position: "TE", seat: i + 1, pickNo: i + 1,
    })) as RoomPick[];
    const board = ends.slice(12 - without);
    const isDue = runningOutOf({
      pool: ends, board, picks, teams: 12, need: { ...NONE, TE: spots }, have: { ...NONE, TE: have }, hurry: { ...EVEN, TE: hurry },
    });
    return board.filter(isDue).length;
  };

  it("comes once the good ones left are no more than the open spots", () => {
    expect(tightEndsDue({ without: 4, good: 5 })).toBe(0);
    expect(tightEndsDue({ without: 4, good: 4 })).toBe(4);
  });

  it("comes sooner for a team with nobody where two start", () => {
    // Four good ones for three open spots, and a half more than that is 4.5.
    expect(tightEndsDue({ without: 3, good: 4, spots: 1 })).toBe(0);
    expect(tightEndsDue({ without: 3, good: 4, spots: 2 })).toBe(3);
    expect(tightEndsDue({ without: 3, good: 5, spots: 2 })).toBe(0);
  });

  it("comes sooner where the format gives the position a head start", () => {
    expect(tightEndsDue({ without: 4, good: 5, hurry: 1.15 })).toBe(0);
    expect(tightEndsDue({ without: 4, good: 5, hurry: 1.25 })).toBe(4);
  });

  it("never comes while more than half of the starters the league needs are left", () => {
    expect(tightEndsDue({ without: 6, good: 6 })).toBe(6);
    expect(tightEndsDue({ without: 7, good: 7 })).toBe(0);
  });

  it("knows when a team is still short", () => {
    expect(someTeamShort(taken("TE", 11), 12, "TE", 1)).toBe(true);
    const all = [...taken("TE", 11), { kind: "player", position: "TE", seat: 12 } as RoomPick];
    expect(someTeamShort(all, 12, "TE", 1)).toBe(false);
    expect(someTeamShort(all, 12, "TE", 2)).toBe(true);
  });
});
