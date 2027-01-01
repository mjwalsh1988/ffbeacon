import { describe, expect, it } from "vitest";
import { seatOrderAfterMove } from "./seat-order";

describe("seatOrderAfterMove", () => {
  it("swaps the two teams and leaves the rest", () => {
    expect(seatOrderAfterMove(3, 1, 2)).toEqual([2, 1, 3]);
    expect(seatOrderAfterMove(4, 4, 3)).toEqual([1, 2, 4, 3]);
  });
});
