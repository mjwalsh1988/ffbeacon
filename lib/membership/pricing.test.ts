import { describe, expect, it } from "vitest";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "./default-settings";
import { quoteMembership, renewalAmount, type QuoteCoupon, type QuoteInput } from "./pricing";

const september = new Date("2027-09-15T12:00:00Z");
const october = new Date("2027-10-15T12:00:00Z");
const january = new Date("2028-01-15T12:00:00Z");

const quarterOff: QuoteCoupon = { kind: "percent", percent_off: 25, amount_off_cents: null };
const tenPercent: QuoteCoupon = { kind: "percent", percent_off: 10, amount_off_cents: null };
const tenDollars: QuoteCoupon = { kind: "amount", percent_off: null, amount_off_cents: 1000 };

function quote(extra: Partial<QuoteInput> = {}) {
  return quoteMembership({
    plan: "season",
    listCents: 4499,
    now: september,
    seasonYear: 2027,
    settings: DEFAULT_MEMBERSHIP_SETTINGS,
    reviewAddOn: null,
    reviewPrices: { basic: 499, premium: 1999 },
    coupon: null,
    creditCents: 0,
    ...extra,
  });
}

describe("quoteMembership: season pass", () => {
  it("is full price with a Basic Review before October", () => {
    expect(quote()).toEqual({
      baseCents: 4499,
      listCents: 4499,
      seasonReductionCents: 0,
      reviewAddOnCents: 0,
      reviewAddOnKind: null,
      freeByCoupon: false,
      couponDiscountCents: 0,
      creditCents: 0,
      waivedCents: 0,
      amountCents: 4499,
      includedReview: "basic",
      orderListPriceCents: 4499,
      orderDiscountCents: 0,
    });
  });

  it("waives a remainder a card cannot be charged", () => {
    const small = quote({ creditCents: 4470 });
    expect(small?.waivedCents).toBe(29);
    expect(small?.amountCents).toBe(0);
    expect(small?.orderDiscountCents).toBe(4499);
    const exact = quote({ creditCents: 4449 });
    expect(exact?.waivedCents).toBe(0);
    expect(exact?.amountCents).toBe(50);
  });

  it("ignores the add-on at full price", () => {
    const full = quote({ reviewAddOn: "premium" });
    expect(full?.reviewAddOnCents).toBe(0);
    expect(full?.amountCents).toBe(4499);
  });

  it("has no review when reduced and the add-on is off", () => {
    const reduced = quote({ now: october });
    expect(reduced?.seasonReductionCents).toBe(1500);
    expect(reduced?.amountCents).toBe(2999);
    expect(reduced?.includedReview).toBeNull();
  });

  it("adds the review price when it is under the reduction", () => {
    const withReview = quote({ now: october, reviewAddOn: "basic" });
    expect(withReview?.reviewAddOnCents).toBe(499);
    expect(withReview?.baseCents).toBe(3498);
    expect(withReview?.amountCents).toBe(3498);
    expect(withReview?.includedReview).toBe("basic");
  });

  it("adds only the reduction when the review costs more", () => {
    const withReview = quote({
      now: october,
      reviewAddOn: "premium",
      reviewPrices: { basic: 2000, premium: 3000 },
    });
    expect(withReview?.reviewAddOnCents).toBe(1500);
    expect(withReview?.amountCents).toBe(4499);
  });

  it("follows the deeper reductions", () => {
    expect(quote({ now: january })?.amountCents).toBe(749);
    expect(quote({ now: january, reviewAddOn: "basic" })?.amountCents).toBe(1248);
  });

  it("adds nothing back when the Basic Review is off sale", () => {
    const q = quote({
      now: october,
      reviewAddOn: "basic",
      reviewPrices: { basic: null, premium: 1999 },
    });
    expect(q).toMatchObject({ reviewAddOnCents: 0, includedReview: null, amountCents: 2999 });
  });

  it("takes the coupon off the base, add-on included", () => {
    const q = quote({ now: october, reviewAddOn: "basic", coupon: tenPercent });
    expect(q?.couponDiscountCents).toBe(350);
    expect(q?.amountCents).toBe(3148);
    expect(q?.orderListPriceCents).toBe(3498);
    expect(q?.orderDiscountCents).toBe(350);
  });

  it("is not purchasable without a season or after it", () => {
    expect(quote({ seasonYear: null })).toBeNull();
    expect(quote({ now: new Date("2028-02-01T05:00:00Z") })).toBeNull();
  });
});

describe("quoteMembership: monthly and yearly", () => {
  it("is the list price, with no season rules", () => {
    const monthly = quote({
      plan: "monthly",
      listCents: 799,
      now: january,
      seasonYear: null,
      reviewAddOn: "basic",
    });
    expect(monthly?.amountCents).toBe(799);
    expect(monthly?.seasonReductionCents).toBe(0);
    expect(monthly?.reviewAddOnCents).toBe(0);
    expect(monthly?.includedReview).toBeNull();
  });

  const yearly = (extra: Partial<QuoteInput>) =>
    quote({ plan: "yearly", listCents: 8999, seasonYear: null, ...extra });

  it("includes a Premium Review", () => {
    expect(yearly({})?.includedReview).toBe("premium");
    expect(yearly({})?.amountCents).toBe(8999);
  });

  it("applies the credit after a percent coupon and caps it", () => {
    expect(yearly({ coupon: quarterOff, creditCents: 10_000 })).toMatchObject({
      couponDiscountCents: 2250,
      creditCents: 6749,
      amountCents: 0,
      orderListPriceCents: 8999,
      orderDiscountCents: 8999,
    });
  });

  it("applies the credit after an amount coupon", () => {
    expect(yearly({ coupon: tenDollars, creditCents: 500 })).toMatchObject({
      couponDiscountCents: 1000,
      creditCents: 500,
      amountCents: 7499,
      orderDiscountCents: 1500,
    });
  });

  it("uses no credit when the coupon takes everything", () => {
    const free = quote({
      plan: "monthly",
      listCents: 799,
      seasonYear: null,
      coupon: tenDollars,
      creditCents: 300,
    });
    expect(free).toMatchObject({ couponDiscountCents: 799, creditCents: 0, amountCents: 0 });
  });

  it("never lets a negative credit add to the price", () => {
    expect(yearly({ creditCents: -100 })?.amountCents).toBe(8999);
  });
});

describe("quoteMembership: free by coupon", () => {
  const allOff: QuoteCoupon = { kind: "percent", percent_off: 100, amount_off_cents: null };
  const hugeAmount: QuoteCoupon = { kind: "amount", percent_off: null, amount_off_cents: 99_999 };
  const yearly = (extra: Partial<QuoteInput>) =>
    quote({ plan: "yearly", listCents: 8999, seasonYear: null, ...extra });

  it.each([
    ["a percentage", allOff],
    ["an amount over the price", hugeAmount],
  ])("includes no review with %s", (_name, coupon) => {
    for (const q of [yearly({ coupon }), quote({ coupon })]) {
      expect(q).toMatchObject({
        freeByCoupon: true,
        includedReview: null,
        reviewAddOnKind: null,
        amountCents: 0,
      });
    }
  });

  it("counts a remainder under 50 cents as free", () => {
    const coupon: QuoteCoupon = { kind: "amount", percent_off: null, amount_off_cents: 8950 };
    expect(yearly({ coupon })).toMatchObject({
      freeByCoupon: true,
      includedReview: null,
      couponDiscountCents: 8950,
      waivedCents: 49,
      amountCents: 0,
    });
    const fifty: QuoteCoupon = { kind: "amount", percent_off: null, amount_off_cents: 8949 };
    expect(yearly({ coupon: fifty })).toMatchObject({
      freeByCoupon: false,
      includedReview: "premium",
      amountCents: 50,
    });
  });

  it("keeps the review on a discount and when credit does the rest", () => {
    expect(yearly({ coupon: quarterOff })).toMatchObject({
      freeByCoupon: false,
      includedReview: "premium",
    });
    expect(yearly({ creditCents: 10_000 })).toMatchObject({
      freeByCoupon: false,
      includedReview: "premium",
      amountCents: 0,
    });
  });

  it.each([
    ["basic", 499, 449],
    ["premium", 1999, 1799],
  ] as const)("sells a %s add-on the coupon does not touch", (kind, _list, price) => {
    expect(yearly({ coupon: allOff, reviewAddOn: kind })).toMatchObject({
      freeByCoupon: true,
      includedReview: kind,
      reviewAddOnKind: kind,
      reviewAddOnCents: price,
      couponDiscountCents: 8999,
      amountCents: price,
      orderListPriceCents: 8999 + price,
      orderDiscountCents: 8999,
    });
  });

  it("sells it on a monthly plan and on a reduced pass", () => {
    const monthly = quote({
      plan: "monthly",
      listCents: 799,
      seasonYear: null,
      coupon: allOff,
      reviewAddOn: "basic",
    });
    expect(monthly).toMatchObject({ includedReview: "basic", amountCents: 449 });
    expect(quote({ now: october, coupon: allOff, reviewAddOn: "premium" })).toMatchObject({
      seasonReductionCents: 1500,
      includedReview: "premium",
      amountCents: 1799,
    });
  });

  it("takes credit off the add-on and waives a small remainder", () => {
    expect(yearly({ coupon: allOff, reviewAddOn: "basic", creditCents: 100 })).toMatchObject({
      creditCents: 100,
      amountCents: 349,
      orderDiscountCents: 9099,
    });
    expect(yearly({ coupon: allOff, reviewAddOn: "basic", creditCents: 420 })).toMatchObject({
      creditCents: 420,
      waivedCents: 29,
      amountCents: 0,
      includedReview: "basic",
    });
  });

  it("offers no add-on for a review off sale", () => {
    const q = yearly({
      coupon: allOff,
      reviewAddOn: "premium",
      reviewPrices: { basic: 499, premium: null },
    });
    expect(q).toMatchObject({ reviewAddOnKind: null, includedReview: null, amountCents: 0 });
  });

  it.each([
    [0, 1999],
    [100, 0],
  ])("prices the add-on at %i percent off", (percent, price) => {
    const settings = {
      ...DEFAULT_MEMBERSHIP_SETTINGS,
      perks: { ...DEFAULT_MEMBERSHIP_SETTINGS.perks, freeAddOnDiscountPercent: percent },
    };
    expect(yearly({ coupon: allOff, reviewAddOn: "premium", settings })).toMatchObject({
      includedReview: "premium",
      reviewAddOnKind: "premium",
      reviewAddOnCents: price,
      amountCents: price,
    });
  });
});

describe("renewalAmount", () => {
  it("is the list price without a coupon", () => {
    expect(renewalAmount({ listCents: 799, coupon: null, appliesTo: null })).toEqual({
      listCents: 799,
      amountCents: 799,
    });
  });

  it("drops a first payment coupon", () => {
    expect(renewalAmount({ listCents: 8999, coupon: quarterOff, appliesTo: "first" })).toEqual({
      listCents: 8999,
      amountCents: 8999,
    });
  });

  it("keeps a recurring coupon", () => {
    expect(renewalAmount({ listCents: 8999, coupon: quarterOff, appliesTo: "recurring" })).toEqual({
      listCents: 8999,
      amountCents: 6749,
    });
    expect(renewalAmount({ listCents: 799, coupon: tenDollars, appliesTo: "recurring" })).toEqual({
      listCents: 799,
      amountCents: 0,
    });
  });

  it("waives a recurring remainder under 50 cents, and only a coupon's", () => {
    const coupon: QuoteCoupon = { kind: "amount", percent_off: null, amount_off_cents: 750 };
    expect(renewalAmount({ listCents: 799, coupon, appliesTo: "recurring" }).amountCents).toBe(0);
    expect(renewalAmount({ listCents: 800, coupon, appliesTo: "recurring" }).amountCents).toBe(50);
    expect(renewalAmount({ listCents: 30, coupon: null, appliesTo: null }).amountCents).toBe(30);
  });
});
