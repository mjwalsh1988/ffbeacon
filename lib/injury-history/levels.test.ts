import { describe, expect, it } from "vitest";
import {
  injuryLevel,
  isMissedGameStatus,
  parseInjuryThresholds,
  seasonVariation,
  summarizeHistory,
  tallySeason,
  DEFAULT_INJURY_THRESHOLDS,
  type WeekStatus,
} from "./levels";

/** One entry per season, from games missed, each with a full 17 weeks of data. */
const seasons = (...missed: number[]) => missed.map((gamesMissed) => ({ gamesMissed, weeksWithData: 17 }));

describe("missed games", () => {
  it("counts Out, IR and PUP only", () => {
    for (const status of ["Out", "IR", "PUP"]) expect(isMissedGameStatus(status)).toBe(true);
    for (const status of ["Sus", "NA", "DNR", "Questionable", "Doubtful", "Active", null]) {
      expect(isMissedGameStatus(status)).toBe(false);
    }
  });

  it("does not count a week the player played", () => {
    const rows: WeekStatus[] = [
      { playerId: "a", week: 1, status: "Out", played: true },
      { playerId: "a", week: 2, status: "IR" },
    ];
    expect(tallySeason(rows).get("a")).toEqual({ gamesMissed: 1, weeksWithData: 2 });
  });

  it("counts a week once and every week as data", () => {
    const rows: WeekStatus[] = [
      { playerId: "a", week: 1, status: "Out" },
      { playerId: "a", week: 1, status: "Out" },
      { playerId: "a", week: 2, status: "Sus" },
      { playerId: "a", week: 3, status: null },
      { playerId: "a", week: 4, status: "IR" },
    ];
    expect(tallySeason(rows).get("a")).toEqual({ gamesMissed: 2, weeksWithData: 4 });
  });
});

describe("summarizeHistory", () => {
  it("needs two missed games for a season to count", () => {
    expect(summarizeHistory(seasons(1, 1, 1))).toMatchObject({ seasonsMissed: 0, historyLevel: null });
    expect(summarizeHistory(seasons(2, 1, 0))).toMatchObject({ seasonsMissed: 1, historyLevel: null });
  });

  it("is level 2 at two of three seasons", () => {
    expect(summarizeHistory(seasons(2, 0, 2))).toMatchObject({ historyLevel: 2, gamesMissedTotal: 4 });
    expect(summarizeHistory(seasons(4, 2))).toMatchObject({ historyLevel: 2, limitedHistory: false });
  });

  it("is level 3 with all three seasons", () => {
    expect(summarizeHistory(seasons(2, 2, 2))).toMatchObject({ historyLevel: 3, seasonsMissed: 3 });
  });

  it("gives one long absence no history level", () => {
    expect(summarizeHistory(seasons(17, 0, 0))).toMatchObject({ seasonsMissed: 1, historyLevel: null });
    // A single missed game in another season does not make it a second one.
    expect(summarizeHistory(seasons(17, 1, 0)).historyLevel).toBeNull();
  });

  it("still needs two seasons for level 3 by total when repeatSeasons is 1", () => {
    const t = { ...DEFAULT_INJURY_THRESHOLDS, repeatSeasons: 1, highRiskGames: 8 };
    expect(summarizeHistory(seasons(17, 0, 0), t).historyLevel).toBe(2);
  });

  it("is level 3 from 16 games in two seasons, not from 15", () => {
    expect(summarizeHistory(seasons(14, 2, 0))).toMatchObject({ historyLevel: 3, gamesMissedTotal: 16 });
    expect(summarizeHistory(seasons(13, 2, 0))).toMatchObject({ historyLevel: 2, gamesMissedTotal: 15 });
    // 13 + 2 + 1 = 16: single missed games still add to the total.
    expect(summarizeHistory(seasons(13, 2, 1)).historyLevel).toBe(3);
    expect(summarizeHistory(seasons(14, 2)).historyLevel).toBe(3);
  });

  it("is level 3 with three seasons and only 6 games", () => {
    expect(summarizeHistory(seasons(2, 2, 2))).toMatchObject({ historyLevel: 3, gamesMissedTotal: 6 });
  });

  it("gives one season of data no history level", () => {
    expect(summarizeHistory(seasons(17))).toMatchObject({ historyLevel: null, limitedHistory: true });
    expect(summarizeHistory([])).toMatchObject({ historyLevel: null, limitedHistory: true });
  });

  it("follows changed thresholds", () => {
    const t = { minGamesPerSeason: 3, repeatSeasons: 1, highRiskGames: 8 };
    expect(summarizeHistory(seasons(2, 2, 2), t)).toMatchObject({ seasonsMissed: 0, historyLevel: null });
    expect(summarizeHistory(seasons(3, 0, 0), t).historyLevel).toBe(2);
    expect(summarizeHistory(seasons(4, 4, 0), t).historyLevel).toBe(3);
  });
});

describe("injuryLevel", () => {
  it("keeps a history level when healthy today", () => {
    expect(injuryLevel(2, null)).toBe(2);
    expect(injuryLevel(3, "Questionable")).toBe(3);
  });

  it("is level 1 for a current injury with no pattern, and nothing otherwise", () => {
    for (const status of ["Questionable", "Doubtful", "Out", "IR", "PUP"]) {
      expect(injuryLevel(null, status)).toBe(1);
    }
    for (const status of ["Sus", "NA", "DNR", "COV", null]) expect(injuryLevel(null, status)).toBeNull();
  });
});

describe("seasonVariation", () => {
  const season = (players: number, changing: number): WeekStatus[] =>
    Array.from({ length: players }, (_, i) => [
      { playerId: `p${i}`, week: 1, status: "IR" },
      { playerId: `p${i}`, week: 2, status: i < changing ? null : "IR" },
      { playerId: `p${i}`, week: 3, status: "IR" },
    ]).flat();

  it("calls a season where nothing changes a snapshot", () => {
    expect(seasonVariation(season(20, 0))).toMatchObject({ snapshot: true, playersWithStatus: 20 });
  });

  it("keeps a season at five percent changing, or with too few to judge", () => {
    expect(seasonVariation(season(20, 1)).snapshot).toBe(false);
    expect(seasonVariation(season(19, 0)).snapshot).toBe(false);
  });

  it("does not judge a season with one or two played weeks", () => {
    const oneWeek = season(25, 0).filter((r) => r.week === 1);
    expect(seasonVariation(oneWeek).snapshot).toBe(false);
    expect(seasonVariation(season(25, 0).filter((r) => r.week <= 2)).snapshot).toBe(false);
  });
});

describe("parseInjuryThresholds", () => {
  it("defaults the high risk total to 16", () => {
    expect(parseInjuryThresholds(undefined).highRiskGames).toBe(16);
  });

  it("defaults what is missing or unusable", () => {
    expect(parseInjuryThresholds(undefined)).toEqual(DEFAULT_INJURY_THRESHOLDS);
    expect(parseInjuryThresholds({ highRiskGames: 10, repeatSeasons: 0 })).toEqual({
      ...DEFAULT_INJURY_THRESHOLDS,
      highRiskGames: 10,
    });
  });

  it.each([
    ["minGamesPerSeason", 18],
    ["repeatSeasons", 2],
    ["highRiskGames", 54],
  ] as const)("takes %s up to %i and the default above it", (key, max) => {
    expect(parseInjuryThresholds({ [key]: max })[key]).toBe(max);
    expect(parseInjuryThresholds({ [key]: max + 1 })[key]).toBe(DEFAULT_INJURY_THRESHOLDS[key]);
  });
});
