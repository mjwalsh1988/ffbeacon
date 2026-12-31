import { describe, expect, it } from "vitest";
import { sharedRanks } from "./leaderboard-ranks";

describe("sharedRanks", () => {
  it("gives tied rows one number and skips the numbers they used", () => {
    expect(sharedRanks([9, 9, 9, 5, 5, 1], 0, 1)).toEqual([1, 1, 1, 4, 4, 6]);
  });

  it("carries a tie over from the page before", () => {
    expect(sharedRanks([9, 9, 5], 25, 24)).toEqual([24, 24, 28]);
  });

  it("has nothing to number on an empty page", () => {
    expect(sharedRanks([], 25, 26)).toEqual([]);
  });
});
