import { describe, expect, it } from "vitest";
import type { RankedPlayer } from "@/lib/on-the-clock/board-types";
import {
  buildPlayerEntries,
  draftablePlayers,
  drafterStatsSeason,
  seasonLines,
  type FinishRow,
  type GameRow,
  type PoolRows,
} from "./pool-build";

function ranked(playerId: string, over: Partial<RankedPlayer> = {}): RankedPlayer {
  return {
    playerId,
    sleeperId: `s-${playerId}`,
    name: `First ${playerId}`,
    position: "TE",
    team: "BUF",
    overallRank: 1,
    positionRank: 1,
    tier: 1,
    value: 5000,
    isRookie: false,
    adp: 12,
    ageDecimal: 25.4,
    ...over,
  };
}

const finish = (playerId: string, season: number, rank: number, totalPoints: number): FinishRow => ({
  playerId,
  season,
  position: "TE",
  finish: rank,
  totalPoints,
});

const games = (playerId: string, season: number, count: number, rec = 0): GameRow[] =>
  Array.from({ length: count }, () => ({ playerId, season, gp: 1, rec }));

function rows(over: Partial<PoolRows>): PoolRows {
  return {
    board: [],
    names: new Map(),
    production: new Map(),
    finishes: [],
    games: [],
    accuracy: new Map(),
    statsSeason: 2026,
    tePremiumBonus: 0,
    ...over,
  };
}

describe("drafterStatsSeason", () => {
  it.each([
    [{ season: 2026, currentWeek: 1, gradedSeason: 2025 }, 2025],
    [{ season: 2026, currentWeek: 2, gradedSeason: 2026 }, 2026],
    [{ season: 2026, currentWeek: 19, gradedSeason: 2026 }, 2026],
    [{ season: 2027, currentWeek: 1, gradedSeason: 2026 }, 2026],
    [{ season: null, currentWeek: 1, gradedSeason: 2025 }, 2025],
    // The stats sync has not graded a game of this season yet.
    [{ season: 2027, currentWeek: 2, gradedSeason: 2026 }, 2026],
  ])("%o gives %i", (clock, expected) => {
    expect(drafterStatsSeason(clock)).toBe(expected);
  });
});

describe("seasonLines", () => {
  it("ranks tight ends again with the bonus, ties sharing a finish", () => {
    const finishes = [finish("a", 2026, 1, 100), finish("b", 2026, 2, 96), finish("c", 2026, 3, 90)];
    // With 0.5 a catch: a 100, b 96 + 5 = 101, c 90 + 5 + 5 = 100.
    const played = [...games("b", 2026, 1, 10), ...games("c", 2026, 2, 10)];
    const lines = seasonLines(finishes, played, 0.5);
    expect(lines.get("b|2026")).toEqual({ finish: 1, totalPoints: 101 });
    expect(lines.get("a|2026")).toEqual({ finish: 2, totalPoints: 100 });
    expect(lines.get("c|2026")).toEqual({ finish: 2, totalPoints: 100 });
  });

  it("ties two totals that differ only in floating point", () => {
    // 0.1 + 0.2 is not 0.3 before rounding.
    const lines = seasonLines(
      [finish("a", 2026, 1, 0.3), finish("b", 2026, 2, 0.1)],
      games("b", 2026, 1, 1),
      0.2,
    );
    expect(lines.get("a|2026")?.finish).toBe(1);
    expect(lines.get("b|2026")?.finish).toBe(1);
  });

  it("keeps the stored finish without a bonus", () => {
    const lines = seasonLines([finish("a", 2026, 7, 100)], games("a", 2026, 1, 10), 0);
    expect(lines.get("a|2026")).toEqual({ finish: 7, totalPoints: 100 });
  });
});

describe("buildPlayerEntries", () => {
  it("fills the figures and takes the sort name from the last name", () => {
    const [entry] = buildPlayerEntries(
      rows({
        board: [ranked("a")],
        names: new Map([["a", { firstName: "Josh", lastName: "Allen" }]]),
        production: new Map([["a", { season: 2026, pointsAboveReplacement: null }]]),
        finishes: [finish("a", 2026, 3, 120), finish("a", 2025, 5, 90), finish("a", 2023, 1, 300)],
        games: [...games("a", 2026, 10), ...games("a", 2025, 9)],
        accuracy: new Map([["a", { beatRate: 0.62, weeksPlayed: 4 }]]),
      }),
    );
    expect(entry).toMatchObject({
      entryId: "p:a",
      sortName: "allen josh",
      value: 5000,
      adp: 12,
      production: { season: 2026, pointsAboveReplacement: null },
    });
    expect(entry.stats).toEqual({
      season: 2026,
      positionFinish: 3,
      totalPoints: 120,
      pointsPerGame: 12,
      beatRate: 0.62,
      gradedWeeks: 4,
      missingReason: null,
    });
  });

  it("says why figures are missing and never uses zero", () => {
    const [rookie, hurt] = buildPlayerEntries(
      rows({
        board: [ranked("r", { isRookie: true, value: 0, adp: 999 }), ranked("h", { adp: null })],
        finishes: [finish("h", 2026, 150, 0), finish("h", 2025, 4, 100)],
        games: games("h", 2025, 10),
        accuracy: new Map([["h", { beatRate: 0.5, weeksPlayed: 3 }]]),
      }),
    );
    expect(rookie).toMatchObject({ value: null, adp: null, production: null });
    expect(rookie.stats).toMatchObject({
      positionFinish: null,
      pointsPerGame: null,
      totalPoints: null,
      missingReason: "rookie",
    });
    expect(hurt.stats).toMatchObject({
      positionFinish: null,
      totalPoints: null,
      beatRate: null,
      missingReason: "did_not_play",
    });
  });

  it("rounds to what is shown and leaves out an empty injury", () => {
    const [entry] = buildPlayerEntries(
      rows({
        board: [ranked("a", { ageDecimal: 24.999 })],
        finishes: [finish("a", 2026, 3, 100.04)],
        games: games("a", 2026, 7),
        accuracy: new Map([["a", { beatRate: 0.6249, weeksPlayed: 9 }]]),
      }),
    );
    expect(entry.ageDecimal).toBe(24.99);
    expect(entry.stats).toMatchObject({ totalPoints: 100, pointsPerGame: 14.3, beatRate: 0.62 });
    expect(entry).not.toHaveProperty("injury");
  });

  it("counts a played game with no points", () => {
    const [entry] = buildPlayerEntries(
      rows({ board: [ranked("a")], finishes: [finish("a", 2026, 40, 0)], games: games("a", 2026, 2) }),
    );
    expect(entry.stats).toMatchObject({ totalPoints: 0, pointsPerGame: 0, missingReason: null });
  });
});

describe("draftablePlayers", () => {
  it("leaves out kickers and defenses without a lineup spot", () => {
    const board = [ranked("a"), ranked("k", { position: "K" }), ranked("d", { position: "DEF" })];
    const lineup = { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 2, SUPER_FLEX: 1, K: 0, DEF: 0 };
    expect(draftablePlayers(board, lineup).map((p) => p.playerId)).toEqual(["a"]);
    expect(draftablePlayers(board, { ...lineup, K: 1, DEF: 1 })).toHaveLength(3);
  });
});
