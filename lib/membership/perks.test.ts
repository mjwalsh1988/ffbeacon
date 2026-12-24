import { describe, expect, it } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "./default-settings";
import { generatePerkCode, includedReviewFor, perkProductSlug } from "./perks";

describe("includedReviewFor", () => {
  it.each([
    ["yearly", false, false, "premium"],
    ["yearly", true, true, "premium"],
    ["season", false, false, "basic"],
    ["season", true, true, "basic"],
    ["season", true, false, null],
    ["monthly", false, false, null],
    ["monthly", true, true, null],
  ] as const)("%s, reduced %s, add-on %s", (plan, seasonReduced, reviewAddOn, expected) => {
    expect(includedReviewFor({ plan, seasonReduced, reviewAddOn })).toBe(expected);
  });
});

describe("includedReviewFor, free by coupon", () => {
  it.each(["monthly", "season", "yearly"] as const)("includes none on %s", (plan) => {
    const base = { plan, seasonReduced: false, reviewAddOn: false, freeByCoupon: true };
    expect(includedReviewFor(base)).toBeNull();
    expect(includedReviewFor({ ...base, addOnKind: "basic" })).toBe("basic");
    expect(includedReviewFor({ ...base, addOnKind: "premium" })).toBe("premium");
  });
});

describe("perkProductSlug", () => {
  it("reads the slugs from settings", () => {
    expect(perkProductSlug("basic", DEFAULT_MEMBERSHIP_SETTINGS)).toBe("team-review-basic");
    expect(perkProductSlug("premium", DEFAULT_MEMBERSHIP_SETTINGS)).toBe("team-review-premium");
  });
});

describe("generatePerkCode", () => {
  it("maps bytes onto the alphabet", () => {
    expect(generatePerkCode(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 30, 31]))).toBe(
      "PLUSABCDEFGH9A",
    );
  });

  it("stays in the alphabet for every byte value", () => {
    for (let byte = 0; byte < 256; byte += 1) {
      const code = generatePerkCode(new Uint8Array(10).fill(byte));
      expect(code).toMatch(/^PLUS[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/);
      expect(code).toMatch(/^[A-Z0-9]{4,24}$/);
    }
  });

  it("refuses too few bytes", () => {
    expect(() => generatePerkCode(new Uint8Array(9))).toThrow();
  });
});
