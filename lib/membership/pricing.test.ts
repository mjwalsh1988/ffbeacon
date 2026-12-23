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
    includeReviewAddOn: false,
    basicReviewPriceCents: 499,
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
    const full = quote({ includeReviewAddOn: true });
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
    const withReview = quote({ now: october, includeReviewAddOn: true });
    expect(withReview?.reviewAddOnCents).toBe(499);
    expect(withReview?.baseCents).toBe(3498);
    expect(withReview?.amountCents).toBe(3498);
    expect(withReview?.includedReview).toBe("basic");
  });

  it("adds only the reduction when the review costs more", () => {
    const withReview = quote({
      now: october,
      includeReviewAddOn: true,
      basicReviewPriceCents: 2000,
    });
    expect(withReview?.reviewAddOnCents).toBe(1500);
    expect(withReview?.amountCents).toBe(4499);
  });

  it("follows the deeper reductions", () => {
    expect(quote({ now: january })?.amountCents).toBe(749);
    expect(quote({ now: january, includeReviewAddOn: true })?.amountCents).toBe(1248);
  });

  it("takes the coupon off the base, add-on included", () => {
    const q = quote({ now: october, includeReviewAddOn: true, coupon: tenPercent });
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
      includeReviewAddOn: true,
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
});
