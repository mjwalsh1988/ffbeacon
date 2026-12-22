import { describe, expect, it } from "vitest";
import { canHaveBlueprint, choppedOutWeek, isOutForWeek } from "./team-state";

describe("choppedOutWeek", () => {
  it("gives the week a chopped team went out", () => {
    expect(choppedOutWeek(true, 12)).toBe(12);
  });

  it("is null for a team still in, and for a league that does not chop", () => {
    expect(choppedOutWeek(true, null)).toBeNull();
    expect(choppedOutWeek(true, undefined)).toBeNull();
    expect(choppedOutWeek(false, 12)).toBeNull();
  });
});

describe("isOutForWeek", () => {
  it("counts the chop week as played and every later week as out", () => {
    expect(isOutForWeek(12, 11)).toBe(false);
    expect(isOutForWeek(12, 12)).toBe(false);
    expect(isOutForWeek(12, 13)).toBe(true);
    expect(isOutForWeek(null, 13)).toBe(false);
  });
});

describe("canHaveBlueprint", () => {
  it("needs players and a team that is still in", () => {
    expect(canHaveBlueprint({ chopped: false, eliminatedWeek: null, playerCount: 20 })).toBe(true);
    expect(canHaveBlueprint({ chopped: true, eliminatedWeek: null, playerCount: 20 })).toBe(true);
    expect(canHaveBlueprint({ chopped: false, eliminatedWeek: null, playerCount: 0 })).toBe(false);
    expect(canHaveBlueprint({ chopped: true, eliminatedWeek: 9, playerCount: 1 })).toBe(false);
    expect(canHaveBlueprint({ chopped: false, eliminatedWeek: 9, playerCount: 1 })).toBe(true);
  });
});
