import { describe, expect, it } from "vitest";
import { transactionWalkArgs } from "./transaction-walk";

const args = (liveWeek: number | null, storedLeg: unknown = 1, season: number | null = 2026) =>
  transactionWalkArgs({ season, liveWeek, storedLeg });

describe("transactionWalkArgs", () => {
  it("reads weeks 0 and 1 in week 1, never stopping on a quiet week", () => {
    expect(args(1)).toEqual([1, Number.POSITIVE_INFINITY, 0]);
    expect(args(4)).toEqual([4, Number.POSITIVE_INFINITY, 0]);
  });

  it("takes the stored leg when it is ahead of the calendar", () => {
    expect(args(1, 3)).toEqual([3, Number.POSITIVE_INFINITY, 0]);
  });

  it("reads a missing or unusable stored leg as 1", () => {
    for (const leg of [null, undefined, 0, "x", 2.5]) {
      expect(args(2, leg)).toEqual([2, Number.POSITIVE_INFINITY, 0]);
    }
  });

  it("makes the default call from week 5 on and for a finished season", () => {
    expect(args(5)).toBeNull();
    expect(args(16)).toBeNull();
    expect(args(19)).toBeNull();
    expect(args(1, 5)).toBeNull();
  });

  it("makes the default call with no season or no calendar week", () => {
    expect(args(1, 1, null)).toBeNull();
    expect(args(null)).toBeNull();
  });
});
