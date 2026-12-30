import { describe, expect, it } from "vitest";
import { matchupScore, scoreSetByCommissioner, setScoreWeeksNote } from "./matchup-score";

describe("matchupScore", () => {
  it("takes the commissioner's override over the calculated points", () => {
    expect(matchupScore({ points: 133.45, custom_points: 120.5 })).toBe(120.5);
  });

  it("counts an override of 0", () => {
    expect(matchupScore({ points: 133.45, custom_points: 0 })).toBe(0);
  });

  it("falls back to points when there is no override", () => {
    expect(matchupScore({ points: 101.2, custom_points: null })).toBe(101.2);
    expect(matchupScore({ points: 101.2 })).toBe(101.2);
    expect(matchupScore({ points: 101.2, custom_points: "90" as never })).toBe(101.2);
  });

  it("rounds the float noise off an override", () => {
    expect(matchupScore({ points: 10, custom_points: 88.41000366210938 })).toBe(88.41);
  });

  it("is null when Sleeper gave neither figure", () => {
    expect(matchupScore({ points: null, custom_points: null })).toBeNull();
    expect(matchupScore({})).toBeNull();
  });
});

describe("scoreSetByCommissioner", () => {
  it.each([
    ["an override of 0 that is stored", { points: 133.45, custom_points: 0 }, 0, true],
    ["a stored numeric string", { points: 164.34, custom_points: 204.30000305175781 }, "204.30", true],
    ["an override equal to the calculated score", { points: 101.2, custom_points: 101.2 }, 101.2, false],
    ["a row still holding the calculated score", { points: 133.45, custom_points: 0 }, 133.45, false],
    ["no override", { points: 90, custom_points: null }, 90, false],
    ["no metadata", null, 90, false],
  ])("%s", (_label, metadata, stored, expected) => {
    expect(scoreSetByCommissioner(metadata, stored)).toBe(expected);
  });
});

describe("the commissioner notes", () => {
  it("names the weeks", () => {
    expect(setScoreWeeksNote([])).toBeNull();
    expect(setScoreWeeksNote([4])).toContain("In week 4 the commissioner");
    expect(setScoreWeeksNote([2, 4, 6])).toContain("In weeks 2, 4 and 6 the commissioner");
  });
});
