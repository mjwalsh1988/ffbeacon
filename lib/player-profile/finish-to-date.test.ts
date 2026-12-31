import { describe, expect, it } from "vitest";
import { markFinishesToDate } from "./finish-to-date";
import { buildPlayerSummary } from "./summary";
import { buildDefenderSummary } from "./defender-summary";

const rows = [{ season: 2026 }, { season: 2025 }];

describe("markFinishesToDate", () => {
  it("marks only the season still being played", () => {
    expect(markFinishesToDate(rows, { season: 2026, currentWeek: 16 })).toEqual([
      { season: 2026, toDate: true },
      { season: 2025 },
    ]);
  });

  it("marks nothing once the last week is over, or with no clock", () => {
    expect(markFinishesToDate(rows, { season: 2026, currentWeek: 19 })).toEqual(rows);
    expect(markFinishesToDate(rows, { season: null, currentWeek: 1 })).toEqual(rows);
  });
});

describe("summaries with a season to date", () => {
  const finishes = [
    { season: 2026, finish: 3, toDate: true },
    { season: 2025, finish: 4 },
    { season: 2024, finish: 7 },
  ];

  it("does not call the current season a finish", () => {
    const text = buildPlayerSummary({
      playerName: "Justin Jefferson",
      playerSurname: "Jefferson",
      position: "WR",
      formatDisplay: "Dynasty PPR",
      positionRank: null,
      trendDirection: null,
      trendPct: null,
      nextProjectionWeek: null,
      nextProjectionPoints: null,
      projectionEngineDisplay: null,
      lastThreeFinishes: finishes,
    });
    expect(text).toBe("Justin Jefferson ranks WR3 so far in 2026, and finished WR4 in 2025 and WR7 in 2024.");
  });

  it("does the same for a defender and caps his snap share", () => {
    const text = buildDefenderSummary({
      playerName: "Roquan Smith",
      playerSurname: "Smith",
      position: "LB",
      scoringLabel: "Sleeper default IDP scoring",
      lastThreeFinishes: finishes,
      snapShare: { season: 2025, pct: 1.012 },
      nextWeek: null,
      projectionEngineDisplay: null,
    });
    expect(text).toContain("ranks LB3 among linebackers so far in 2026 in Sleeper default IDP scoring");
    expect(text).toContain("finished LB4 in 2025 and LB7 in 2024");
    expect(text).toContain("100% of team defensive snaps");
  });
});
