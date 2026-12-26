import { describe, expect, it } from "vitest";
import { deltaWords } from "./slot-swap-dialog";

describe("the spoken change in the swap preview", () => {
  it("says point for one and points otherwise", () => {
    expect(deltaWords(2.6, "point")).toBe("up 2.6 points");
    expect(deltaWords(-1, "point")).toBe("down 1.0 point");
    expect(deltaWords(3.2, "percentage point")).toBe("up 3 percentage points");
  });
});
