import { describe, expect, it } from "vitest";
import { settleNumberBox } from "./admin-number-box";

describe("settleNumberBox", () => {
  it("puts back the earlier figure for a blank box, never 0", () => {
    expect(settleNumberBox("", 150)).toBe(150);
    expect(settleNumberBox("  ", 150)).toBe(150);
    expect(settleNumberBox("abc", 150)).toBe(150);
  });

  it("keeps a typed number, 0 included", () => {
    expect(settleNumberBox("0", 150)).toBe(0);
    expect(settleNumberBox("2.5", 150)).toBe(2.5);
  });
});
