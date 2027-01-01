import { describe, expect, it } from "vitest";
import { mockBoardsSentence } from "./copy";

describe("mockBoardsSentence", () => {
  it("is shared copy, dated while the paywall date is ahead", () => {
    expect(mockBoardsSentence("February 1, 2027")).toBe(
      "From February 1, 2027, using your own rankings or a staff member's in a mock draft is part of Beacon Plus too.",
    );
    expect(mockBoardsSentence(null)).toBe(
      "With Beacon Plus you can also use your own rankings, or a staff member's, in a mock draft.",
    );
  });
});
