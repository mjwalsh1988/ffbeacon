import { describe, expect, it } from "vitest";
import { blueprintBlock } from "./team-eligibility";

describe("blueprintBlock", () => {
  it.each([
    [true, 12, 0, { kind: "chopped", week: 12 }],
    [true, 12, 1, { kind: "chopped", week: 12 }],
    [false, null, 0, { kind: "empty" }],
    [false, 12, 20, null],
    [true, null, 20, null],
  ])("chopped %s, out week %s, %s players", (chopped, eliminatedWeek, playerCount, expected) => {
    expect(blueprintBlock(chopped, { eliminatedWeek, playerCount })).toEqual(expected);
  });
});
