import { describe, expect, it } from "vitest";
import { formatEasternLongDate } from "./datetime";

describe("formatEasternLongDate", () => {
  it("formats in Eastern time", () => {
    expect(formatEasternLongDate("2027-02-01T05:00:00Z")).toBe("February 1, 2027");
    expect(formatEasternLongDate(null)).toBe("n/a");
  });
});
