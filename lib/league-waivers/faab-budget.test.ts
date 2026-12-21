import { describe, expect, it } from "vitest";
import { leagueUsesFaab } from "./faab-budget";

describe("leagueUsesFaab", () => {
  it("is true for a FAAB league with a budget", () => {
    expect(leagueUsesFaab({ settings: { waiver_type: 2, waiver_budget: 100 } })).toBe(true);
  });

  it("is false for rolling or reverse-order waivers, whatever the default budget", () => {
    expect(leagueUsesFaab({ settings: { waiver_type: 0, waiver_budget: 100 } })).toBe(false);
    expect(leagueUsesFaab({ settings: { waiver_type: 1, waiver_budget: 100 } })).toBe(false);
  });

  it("is false with no positive budget", () => {
    expect(leagueUsesFaab({ settings: { waiver_type: 2, waiver_budget: 0 } })).toBe(false);
    expect(leagueUsesFaab({ settings: { waiver_type: 2 } })).toBe(false);
    expect(leagueUsesFaab(null)).toBe(false);
  });

  it("falls back to the budget when the type is missing", () => {
    expect(leagueUsesFaab({ settings: { waiver_budget: 200 } })).toBe(true);
  });
});
