import { describe, expect, it } from "vitest";
import { pressedRecently } from "./lens-pressed";

describe("pressedRecently", () => {
  it("is true only for a press under a minute old", () => {
    expect(pressedRecently("1000", 30_000)).toBe(true);
    expect(pressedRecently("1000", 62_000)).toBe(false);
    expect(pressedRecently(null, 30_000)).toBe(false);
  });
});
