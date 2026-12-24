import { describe, expect, it } from "vitest";
import type { MembershipPreview } from "@/lib/membership/checkout";
import {
  accessSentence,
  appliedMessage,
  consentSentence,
  manualNote,
  planChoice,
  renewalSentence,
  submitLabel,
  summaryRows,
} from "./checkout-copy";

const quote = (over: Partial<MembershipPreview> = {}): MembershipPreview => ({
  kind: "purchase",
  lines: [],
  amountCents: 799,
  creditCents: 0,
  startsAt: "2027-03-10T17:00:00Z",
  endsAt: "2027-04-10T16:00:00Z",
  windowWords: "",
  cardRenewalSentence: "",
  includedReview: null,
  seasonReductionCents: 0,
  freeByCoupon: false,
  addOnOffers: [],
  listCents: 799,
  reviewAddOnCents: 0,
  reviewAddOnKind: null,
  couponDiscountCents: 0,
  waivedCents: 0,
  basicReviewCents: 1500,
  upgradeFromPlan: null,
  seasonYear: null,
  startsNow: true,
  renewsAt: "2027-04-10T16:00:00Z",
  renewalCents: 799,
  couponRecurring: false,
  ...over,
});

// A season ends at midnight Eastern on February 1.
const season = quote({
  startsAt: "2027-08-01T04:00:00Z",
  endsAt: "2028-02-01T05:00:00Z",
  renewsAt: "2028-08-01T04:00:00Z",
  renewalCents: 4499,
  listCents: 4499,
  amountCents: 4499,
  startsNow: false,
});

describe("the access and renewal sentences", () => {
  it("names the last full day of a season, not the end instant", () => {
    expect(accessSentence("season", season, "stripe")).toBe(
      "Access from August 1, 2027 through January 31, 2028.",
    );
    expect(renewalSentence("season", season, "stripe", false)).toMatch(
      /^Renews August 1, 2028 at \$44\.99, then every August 1 until you cancel\. Cancel any time/,
    );
  });

  it("says a manual payment is one period from confirmation", () => {
    expect(accessSentence("monthly", quote(), "paypal")).toBe(
      "Access for one month from the time we confirm your payment.",
    );
    expect(renewalSentence("monthly", quote(), "venmo", false)).toBe(
      "This is one payment. It does not renew.",
    );
    expect(manualNote("season", season)).toContain("Your pass starts August 1, 2027.");
  });

  it("asks for no card when nothing is due", () => {
    const free = quote({ amountCents: 0, renewsAt: null, renewalCents: null });
    expect(renewalSentence("monthly", free, "stripe", true)).toMatch(/^Your code covers this period/);
    expect(renewalSentence("monthly", free, "stripe", false)).toMatch(/^Your credit covers/);
    expect(consentSentence("monthly", free)).toBeNull();
    expect(submitLabel("stripe", 0)).toBe("Start Beacon Plus");
  });

  it("states the amount and date the box agrees to", () => {
    expect(consentSentence("monthly", quote())).toBe(
      "I agree that $7.99 will be charged to my card on April 10, 2027 and every month after that until I cancel.",
    );
  });
});

describe("the plan labels", () => {
  const prices = { basic: 1500, premium: 3000 };

  it("says a reduced pass has no review and prices the add-back", () => {
    const choice = planChoice("season", { ...season, seasonReductionCents: 750 }, prices);
    expect(choice.title).toBe("Season pass, $37.49");
    expect(choice.review).toBe(
      "A reduced pass does not include a team review. You can add a Basic Review at checkout for $7.50.",
    );
  });

  it("names the included review of a full year and none for a month", () => {
    expect(planChoice("yearly", quote(), prices).review).toContain("Premium Review");
    expect(planChoice("monthly", quote(), prices).review).toBeNull();
  });
});

describe("the summary", () => {
  it("lists each amount that moves the total", () => {
    const rows = summaryRows(
      "yearly",
      quote({
        kind: "upgrade",
        listCents: 8999,
        couponDiscountCents: 900,
        creditCents: 500,
        upgradeFromPlan: "monthly",
      }),
      "HALF",
    );
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ["Beacon Plus Yearly", "$89.99"],
      ["Code HALF", "-$9.00"],
      ["Credit for unused monthly time", "-$5.00"],
    ]);
  });

  it("says what renews after a first-payment code and warns when it is free", () => {
    expect(appliedMessage("HALF", quote({ couponDiscountCents: 400, amountCents: 399 }))).toBe(
      "HALF applied: $4.00 off this payment. Renewals are $7.99.",
    );
    expect(
      appliedMessage("ALL", quote({ couponDiscountCents: 799, amountCents: 0, freeByCoupon: true })),
    ).toContain("it includes no team review");
  });
});
