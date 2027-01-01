import { describe, expect, it } from "vitest";
import { rangeBar, realDraftsShort, realDraftsWords, roomPicks, trendShort, trendWords } from "./market-words";

describe("trendWords", () => {
  it("says up, down, flat and no history in words with the figure", () => {
    expect(trendWords({ change: 1340 })).toEqual({ way: "up", words: "Up 1,340 in 30 days" });
    expect(trendWords({ change: -50 })).toEqual({ way: "down", words: "Down 50 in 30 days" });
    expect(trendWords({ change: -12, flat: true })).toEqual({ way: "flat", words: "About the same, down 12 in 30 days" });
    expect(trendWords({ change: 0, flat: true })?.words).toBe("No change in 30 days");
    expect(trendWords(null)).toEqual({ way: "unknown", words: "No 30 day value history" });
  });

  it("has nothing to say for a room with no trends", () => {
    expect(trendWords(undefined)).toBeNull();
  });

  it("drops the days in a table cell", () => {
    expect([trendShort({ change: 340 }), trendShort(null)]).toEqual(["Up 340", "No history"]);
  });
});

describe("real drafts", () => {
  it("says the range, and one pick when there is no range", () => {
    expect(realDraftsWords([113, 18, 41, 27, 2026])).toBe(
      "In 113 real startup drafts in 2026 he went from pick 18 to 41.",
    );
    expect(realDraftsWords([10, 1, 1, 1, 2026])).toContain("at pick 1 every time");
    expect(realDraftsShort([113, 18, 41, 27, 2026])).toBe("Picks 18 to 41 in 113 drafts");
  });

  it("keeps the bar inside its scale", () => {
    const bar = rangeBar([113, 1, 60, 30, 2026], 12);
    expect(bar).toMatchObject({ end: 60, left: 0, width: 100 });
    expect(rangeBar([20, 50, 61, 55, 2026], 12).end).toBe(120);
    expect(rangeBar([20, 1, 41, 27, 2026], 10).end).toBe(50);
    expect(bar.middleWords).toBe("His middle pick is 30, the narrow mark on the bar.");
  });

  it("puts the picks in the room's own team count", () => {
    expect(roomPicks([113, 18, 49, 27, 2026], 10)).toEqual([113, 15, 41, 23, 2026]);
    expect(roomPicks([113, 18, 49, 27, 2026], 12)).toEqual([113, 18, 49, 27, 2026]);
    expect(roomPicks([113, 1, 13, 7, 2026], 16)).toEqual([113, 1, 17, 9, 2026]);
  });
});
