import { describe, expect, it } from "vitest";
import { currentInjuryText, injurySentence } from "./injury-words";
import type { InjuryInfo } from "./types";

const NOW = new Date("2026-12-31T17:00:00Z");

const info = (over: Partial<InjuryInfo>): InjuryInfo => ({
  status: null,
  bodyPart: null,
  startedOn: null,
  level: null,
  missedBySeason: null,
  seasonsMissed: 0,
  limitedHistory: false,
  ...over,
});

const seasons = (a: number, b: number, c: number) => [
  { season: 2026, gamesMissed: c },
  { season: 2024, gamesMissed: a },
  { season: 2025, gamesMissed: b },
];

const say = (over: Partial<InjuryInfo>) => injurySentence(info(over), NOW);

describe("injurySentence", () => {
  it("level 1, hurt now", () => {
    expect(
      say({ level: 1, status: "Questionable", bodyPart: "Ankle", startedOn: "2026-12-28" }),
    ).toBe("Hurt now. No pattern of missed games. Listed as questionable, ankle. Listed this week.");
  });

  it("leaves out a missing body part and date", () => {
    expect(say({ level: 1, status: "Out" })).toBe(
      "Hurt now. No pattern of missed games. Listed as out.",
    );
  });

  it("uses the date after a week, with the year when it is not this year", () => {
    const text = (startedOn: string) =>
      currentInjuryText(info({ status: "Out", startedOn }), NOW);
    expect(text("2026-12-24")).toBe("Listed as out. Listed this week.");
    expect(text("2026-12-03")).toBe("Listed as out. Listed since Dec 3.");
    expect(text("2025-12-03")).toBe("Listed as out. Listed since Dec 3, 2025.");
  });

  it("level 2 with counts, healthy today", () => {
    expect(say({ level: 2, missedBySeason: seasons(0, 4, 2), seasonsMissed: 2 })).toBe(
      "Repeat injuries. Missed games in 2 of the last 3 seasons: 4 in 2025, 2 in 2026. Not hurt now.",
    );
  });

  it("level 3 in all three seasons, hurt now", () => {
    expect(
      say({
        level: 3,
        missedBySeason: seasons(4, 8, 2),
        seasonsMissed: 3,
        status: "Out",
        bodyPart: "Knee",
        startedOn: "2026-12-03",
      }),
    ).toBe(
      "High risk. Missed games in each of the last 3 seasons, 14 in total. Listed as out, knee. Listed since Dec 3.",
    );
  });

  it("level 3 by total", () => {
    expect(say({ level: 3, missedBySeason: seasons(0, 14, 2), seasonsMissed: 2 })).toBe(
      "High risk. Missed 16 games to injury over the last 3 seasons. Not hurt now.",
    );
  });

  it("never prints a zero or a blank for a missing count", () => {
    for (const level of [2, 3] as const) {
      const text = say({ level, missedBySeason: null })!;
      expect(text).toContain("Missed games to injury over the last 3 seasons. Not hurt now.");
      expect(text).not.toMatch(/\b0\b|null|undefined/);
    }
  });

  it("treats suspensions and roster statuses as not hurt", () => {
    for (const status of ["Sus", "NA", "DNR", "COV"]) {
      expect(say({ level: 2, status, missedBySeason: seasons(3, 3, 0) })).toMatch(/Not hurt now\.$/);
    }
    expect(currentInjuryText(info({ status: "Sus", bodyPart: "Knee" }), NOW)).toBe("Suspended.");
  });

  it("falls back to the raw status and keeps acronyms", () => {
    expect(currentInjuryText(info({ status: "Limited", bodyPart: "Knee - ACL" }), NOW)).toBe(
      "Limited, knee - ACL.",
    );
  });

  it("follows the seasons the server counted when the admin raises the threshold to 3", () => {
    expect(say({ level: 2, missedBySeason: seasons(4, 4, 2), seasonsMissed: 2 })).toBe(
      "Repeat injuries. Missed 10 games over the last 3 seasons: 4 in 2024, 4 in 2025, 2 in 2026. Not hurt now.",
    );
  });

  it("follows the seasons the server counted when the admin lowers the threshold to 1", () => {
    expect(say({ level: 3, missedBySeason: seasons(4, 4, 1), seasonsMissed: 3 })).toBe(
      "High risk. Missed games in each of the last 3 seasons, 9 in total. Not hurt now.",
    );
    expect(say({ level: 2, missedBySeason: seasons(1, 1, 0), seasonsMissed: 2 })).toBe(
      "Repeat injuries. Missed games in 2 of the last 3 seasons: 1 in 2024, 1 in 2025. Not hurt now.",
    );
  });

  it("lists every missed game when an uncounted season has one", () => {
    expect(say({ level: 2, missedBySeason: seasons(4, 4, 1), seasonsMissed: 2 })).toBe(
      "Repeat injuries. Missed 9 games over the last 3 seasons: 4 in 2024, 4 in 2025, 1 in 2026. Not hurt now.",
    );
  });

  it("says the history is limited, never that there is no pattern", () => {
    expect(say({ level: 1, status: "Out", bodyPart: "Knee", limitedHistory: true })).toBe(
      "Hurt now. Limited injury history. Listed as out, knee.",
    );
  });

  it("leaves out a start date in the future or one that does not exist", () => {
    for (const startedOn of ["2027-02-03", "2026-02-31"]) {
      expect(currentInjuryText(info({ status: "Out", startedOn }), NOW)).toBe("Listed as out.");
    }
  });

  it("says nothing with no level", () => {
    expect(say({})).toBeNull();
    expect(currentInjuryText(info({}), NOW)).toBeNull();
  });
});
