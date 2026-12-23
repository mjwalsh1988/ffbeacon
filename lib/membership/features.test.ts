import { describe, expect, it } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS, mergeMembershipSettings } from "./default-settings";
import { isFeaturePremium, PREMIUM_FEATURES, programStart } from "./features";

const settings = DEFAULT_MEMBERSHIP_SETTINGS;

describe("PREMIUM_FEATURES", () => {
  it("is Game Plan only", () => {
    expect(PREMIUM_FEATURES.map((f) => [f.key, f.name])).toEqual([["game-plan", "Game Plan"]]);
    expect(PREMIUM_FEATURES[0].summary.length).toBeGreaterThan(0);
  });
});

describe("programStart", () => {
  it("is midnight Eastern in winter", () => {
    expect(programStart(settings).toISOString()).toBe("2027-02-01T05:00:00.000Z");
  });

  it("is midnight Eastern in summer", () => {
    const summer = mergeMembershipSettings({ programStartsOn: "2027-07-01" });
    expect(programStart(summer).toISOString()).toBe("2027-07-01T04:00:00.000Z");
  });
});

describe("isFeaturePremium", () => {
  it("is free one second before the program starts", () => {
    expect(isFeaturePremium(settings, "game-plan", new Date("2027-02-01T04:59:59Z"))).toBe(false);
  });

  it("is premium from the first instant", () => {
    expect(isFeaturePremium(settings, "game-plan", new Date("2027-02-01T05:00:00Z"))).toBe(true);
    expect(isFeaturePremium(settings, "game-plan", new Date("2027-02-01T05:00:01Z"))).toBe(true);
  });

  it("stays free when the switch is off", () => {
    const off = mergeMembershipSettings({ features: { "game-plan": { premium: false } } });
    expect(isFeaturePremium(off, "game-plan", new Date("2028-01-01T00:00:00Z"))).toBe(false);
  });
});
