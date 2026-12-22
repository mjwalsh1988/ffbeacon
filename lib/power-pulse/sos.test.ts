import { describe, expect, it } from "vitest";
import { readSos, regularSeasonOver, withoutEmptySosDrivers } from "./sos";

describe("readSos", () => {
  it("passes a real schedule through, including numeric strings", () => {
    expect(readSos(112.4, 3)).toEqual({ points: 112.4, rank: 3 });
    expect(readSos("112.40", "3")).toEqual({ points: 112.4, rank: 3 });
  });

  it("reads a stored zero, a null or junk as no schedule at all", () => {
    const none = { points: null, rank: null };
    expect(readSos(0, 1)).toEqual(none);
    expect(readSos("0.00", "1")).toEqual(none);
    expect(readSos(null, 1)).toEqual(none);
    expect(readSos(undefined, undefined)).toEqual(none);
    expect(readSos("abc", 2)).toEqual(none);
    expect(readSos(-1, 2)).toEqual(none);
  });
});

describe("withoutEmptySosDrivers", () => {
  it("drops only the sentence the zero wrote", () => {
    const real = {
      label: "Brutal remaining schedule",
      detail: "Opponents average 110.0 points per week, 1st toughest in the league.",
    };
    const empty = {
      label: "Brutal remaining schedule",
      detail: "Opponents average 0.0 points per week, 1st toughest in the league.",
    };
    const other = { label: "QB edge", detail: "1st in weekly QB output at 0.0 points per week." };
    expect(withoutEmptySosDrivers([real, empty, other])).toEqual([real, other]);
  });

  it("drops both schedule drivers once the regular season is over", () => {
    const easy = { label: "Easy remaining schedule", detail: "Opponents average 90.0 points." };
    const brutal = { label: "Brutal remaining schedule", detail: "Opponents average 130.0 points." };
    const other = { label: "QB edge", detail: "1st in weekly QB output." };
    expect(withoutEmptySosDrivers([easy, brutal, other], true)).toEqual([other]);
    expect(withoutEmptySosDrivers([easy, brutal, other], false)).toEqual([easy, brutal, other]);
  });
});

describe("regularSeasonOver", () => {
  it("is true only for a stored phase past the regular season", () => {
    expect(regularSeasonOver({ phase: "playoffs" })).toBe(true);
    expect(regularSeasonOver({ phase: "complete" })).toBe(true);
    expect(regularSeasonOver({ phase: "regular" })).toBe(false);
    expect(regularSeasonOver({})).toBe(false);
    expect(regularSeasonOver(null)).toBe(false);
    expect(regularSeasonOver(undefined)).toBe(false);
  });

  it("hides a positive stored figure once the season is over", () => {
    expect(readSos(112.4, 3, true)).toEqual({ points: null, rank: null });
  });
});
