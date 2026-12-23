import { describe, expect, it } from "vitest";
import { cameFromHeaderMenu } from "./scroll-to-rankings";

describe("cameFromHeaderMenu", () => {
  it("is true while the header menu's focus is still pending or has landed", () => {
    expect(cameFromHeaderMenu("#value-settings", false)).toBe(true);
    expect(cameFromHeaderMenu("#value-settings-drawer", false)).toBe(true);
    expect(cameFromHeaderMenu("", true)).toBe(true);
  });

  it("is false for the rankings page's own controls", () => {
    expect(cameFromHeaderMenu("", false)).toBe(false);
    expect(cameFromHeaderMenu("#pos-filter-qb", false)).toBe(false);
  });
});
