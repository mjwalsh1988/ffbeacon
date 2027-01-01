import { describe, expect, it } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS, mergeMembershipSettings } from "./default-settings";

const d = DEFAULT_MEMBERSHIP_SETTINGS;

describe("DEFAULT_MEMBERSHIP_SETTINGS", () => {
  it("holds the agreed defaults", () => {
    expect(d).toEqual({
      sales: { enabled: false },
      programStartsOn: "2027-02-01",
      features: {
        "game-plan": { premium: true },
        "ranking-boards": { premium: false },
        "mock-draft-boards": { premium: true },
      },
      rankingBoards: { freeLimit: 2, memberLimit: 25 },
      season: {
        startMonth: 8,
        startDay: 1,
        endMonth: 1,
        endDay: 31,
        stepDownCents: 750,
        stepFromMonth: 10,
        minPriceCents: 100,
      },
      graceDays: 7,
      reminders: { expiryDays: [14, 3], monthlyExpiryDays: [3], renewalDays: 21 },
      perks: {
        season: "team-review-basic",
        yearly: "team-review-premium",
        validMonths: 12,
        freeAddOnDiscountPercent: 10,
      },
      manualActivationHours: 24,
    });
  });
});

describe("mergeMembershipSettings", () => {
  it.each([undefined, null, {}])("gives the defaults for %j", (stored) => {
    expect(mergeMembershipSettings(stored)).toEqual(d);
  });

  it("deep merges a partial over the defaults", () => {
    const merged = mergeMembershipSettings({
      sales: { enabled: true },
      season: { stepDownCents: 500 },
      reminders: { expiryDays: [10] },
      features: { "game-plan": { premium: false } },
    });
    expect(merged.sales.enabled).toBe(true);
    expect(merged.season).toEqual({ ...d.season, stepDownCents: 500 });
    expect(merged.reminders).toEqual({ ...d.reminders, expiryDays: [10] });
    expect(merged.features["game-plan"].premium).toBe(false);
    expect(merged.perks).toEqual(d.perks);
  });

  it("keeps a feature's default when the stored features are empty", () => {
    expect(mergeMembershipSettings({ features: {} }).features).toEqual(d.features);
  });

  it.each([0, 100])("takes an add-on discount of %i percent", (percent) => {
    const merged = mergeMembershipSettings({ perks: { freeAddOnDiscountPercent: percent } });
    expect(merged.perks).toEqual({ ...d.perks, freeAddOnDiscountPercent: percent });
  });

  it("gives settings saved before the ranking board limit existed its defaults", () => {
    const merged = mergeMembershipSettings({ sales: { enabled: true }, programStartsOn: "2027-02-01" });
    expect(merged.features["ranking-boards"].premium).toBe(false);
    expect(merged.rankingBoards).toEqual({ freeLimit: 2, memberLimit: 25 });
  });

  it("gives a row saved before mock draft boards existed their default, keeping its switches", () => {
    const merged = mergeMembershipSettings({
      sales: { enabled: true },
      features: { "game-plan": { premium: false }, "ranking-boards": { premium: true } },
    });
    expect(merged.features).toEqual({
      "game-plan": { premium: false },
      "ranking-boards": { premium: true },
      "mock-draft-boards": { premium: true },
    });
    expect(merged.sales.enabled).toBe(true);
  });

  it("keeps a stored mock draft boards switch that is off", () => {
    const merged = mergeMembershipSettings({ features: { "mock-draft-boards": { premium: false } } });
    expect(merged.features["mock-draft-boards"].premium).toBe(false);
  });

  it("drops keys it does not know", () => {
    expect(mergeMembershipSettings({ nonsense: 1 })).toEqual(d);
  });

  it.each([
    "junk",
    42,
    true,
    [],
    { sales: "yes" },
    { sales: { enabled: "true" } },
    { sales: null },
    { programStartsOn: "February 1" },
    { programStartsOn: "2027-02-30" },
    { season: { startMonth: 13 } },
    { season: { startDay: 0 } },
    { season: { endMonth: 2, endDay: 29 } },
    { season: { endMonth: 9 } },
    { season: { stepDownCents: -1 } },
    { season: { minPriceCents: 1.5 } },
    { graceDays: -1 },
    { rankingBoards: { freeLimit: 0 } },
    { rankingBoards: { memberLimit: 101 } },
    { rankingBoards: { freeLimit: 5, memberLimit: 4 } },
    { features: { "ranking-boards": { premium: true } }, rankingBoards: { freeLimit: 25, memberLimit: 25 } },
    { reminders: { expiryDays: "14" } },
    { reminders: { expiryDays: [0] } },
    { perks: { season: "Team Review" } },
    { perks: { validMonths: 0 } },
    { perks: { freeAddOnDiscountPercent: -1 } },
    { perks: { freeAddOnDiscountPercent: 101 } },
    { perks: { freeAddOnDiscountPercent: 12.5 } },
    { manualActivationHours: 0 },
    { sales: { enabled: true }, graceDays: "7" },
  ])("falls back to every default on %j", (stored) => {
    expect(mergeMembershipSettings(stored)).toEqual(d);
  });

  it("takes equal board limits only while their switch is off", () => {
    const stored = { rankingBoards: { freeLimit: 25, memberLimit: 25 } };
    expect(mergeMembershipSettings(stored).rankingBoards).toEqual(stored.rankingBoards);
  });

  it("never hands out the defaults object itself", () => {
    const merged = mergeMembershipSettings(undefined);
    merged.reminders.expiryDays.push(99);
    merged.sales.enabled = true;
    expect(d.reminders.expiryDays).toEqual([14, 3]);
    expect(d.sales.enabled).toBe(false);
  });
});
