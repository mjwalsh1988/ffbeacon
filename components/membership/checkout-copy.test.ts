import { describe, expect, it } from "vitest";
import type { MembershipPreview } from "@/lib/membership/checkout";
import {
  accessSentence,
  appliedMessage,
  consentSentence,
  coverSentence,
  earlierRenewalSentence,
  manualNote,
  planChoice,
  renewalSentence,
  submitLabel,
  summaryRows,
  upgradeDescription,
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
  reviewCodeLife: "The review code expires 12 months after we issue it.",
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
  monthlySwitch: null,
  endsRenewalOf: null,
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
    expect(renewalSentence("season", season, "stripe")).toMatch(
      /^Renews August 1, 2028 at \$44\.99, then every August 1 until you cancel\. Cancel any time/,
    );
  });

  it("takes the yearly day of a season renewal from its date", () => {
    const moved = { ...season, renewsAt: "2028-09-01T04:00:00Z" };
    expect(renewalSentence("season", moved, "stripe")).toContain("then every September 1 until");
  });

  it("says a manual payment is one period from confirmation", () => {
    expect(accessSentence("monthly", quote(), "paypal")).toBe(
      "Access for one month from the time we confirm your payment.",
    );
    expect(renewalSentence("monthly", quote(), "venmo")).toBe(
      "This is one payment. It does not renew.",
    );
    const note = manualNote("season", season, 24, "paypal");
    expect(note).toContain("Your pass starts August 1, 2027.");
    expect(note).toContain("We confirm PayPal payments by hand");
    expect(note).not.toContain("Venmo");
    expect(manualNote("season", season, 36, "venmo")).toContain("which can take up to 36 hours. Your pass");
    // Access can begin with the confirmation only when nothing holds it back.
    expect(manualNote("monthly", quote(), 24, "venmo")).toContain("so access can take up to 24 hours to start.");
  });

  it("sells a review code and never a review order", () => {
    const codeNote = "We email you the code, and you order the review when you want it.";
    const prices = { basic: 1500, premium: 3000 };
    expect(planChoice("yearly", quote(), prices).review).toBe(
      `Comes with a code for one Premium Review, sold on its own for $30.00. ${codeNote}`,
    );
    expect(planChoice("season", season, prices).review).toContain(codeNote);
    const rows = summaryRows("season", { ...season, reviewAddOnCents: 750, reviewAddOnKind: "basic" }, "");
    expect(rows[1].label).toBe("Basic Review code");
  });

  it("asks for no card when nothing is due", () => {
    const free = quote({ amountCents: 0, renewsAt: null, renewalCents: null, couponDiscountCents: 799 });
    expect(renewalSentence("monthly", free, "stripe")).toMatch(/^Your code covers this period/);
    expect(consentSentence("monthly", free)).toBeNull();
    expect(submitLabel("stripe", 0)).toBe("Start Beacon Plus");
  });

  it("credits a zero total to what paid for it", () => {
    const paidBy = (couponDiscountCents: number, creditCents: number) =>
      coverSentence(quote({ amountCents: 0, couponDiscountCents, creditCents }));
    expect(paidBy(799, 0)).toBe("Your code covers this period.");
    expect(paidBy(0, 799)).toBe("Your credit covers this period.");
    expect(paidBy(80, 719)).toBe("Your code and credit cover this period.");
  });

  it("says a renewal a code makes free charges nothing", () => {
    const text = renewalSentence("monthly", quote({ renewalCents: 0 }), "stripe");
    expect(text).toMatch(/^Renews April 10, 2027 free with your code, then every month/);
    expect(text).not.toContain("$0.00");
  });

  it("says when a bigger plan starts, and names credit only when there is some", () => {
    const up = quote({ kind: "upgrade", upgradeFromPlan: "monthly", creditCents: 500 });
    const credit = "What is left of your monthly plan comes off the price.";
    expect(upgradeDescription(up, "stripe")).toBe(`Your new plan starts today. ${credit}`);
    expect(upgradeDescription(up, "paypal")).toBe(
      `Your new plan starts when we confirm your payment. ${credit}`,
    );
    expect(upgradeDescription({ ...up, creditCents: 0 }, "stripe")).toBe("Your new plan starts today.");
    expect(upgradeDescription({ ...up, startsNow: false }, "venmo")).toContain("on March 10, 2027.");
  });

  it("states the amount and date the box agrees to", () => {
    expect(consentSentence("monthly", quote())).toBe(
      "I agree that $7.99 will be charged to my payment method on April 10, 2027 and every month after that until I cancel.",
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
    expect(planChoice("yearly", quote(), prices).givesCode).toBe(true);
    expect(planChoice("monthly", quote(), prices).givesCode).toBe(false);
    // A reduced pass offers an add-on and promises no code in its label.
    expect(planChoice("season", { ...season, seasonReductionCents: 750 }, prices).givesCode).toBe(false);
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

  it("says a used included review is already off the credit", () => {
    const up = quote({
      kind: "upgrade",
      listCents: 8999,
      creditCents: 3799,
      usedReviewCents: 700,
      upgradeFromPlan: "season",
    });
    expect(summaryRows("yearly", up, "")[1]).toEqual({
      label: "Credit for unused season pass time, after $7.00 for the included review you used",
      value: "-$37.99",
      off: true,
    });
    expect(upgradeDescription(up, "stripe")).toBe(
      "Your new plan starts today. What is left of your season pass comes off the price. You have used the team review your season pass came with, so its value, $7.00, is already taken off your credit.",
    );
    expect(upgradeDescription({ ...up, creditCents: 0 }, "stripe")).toBe(
      "Your new plan starts today. You have used the team review your season pass came with, and its value uses up the credit for your unused time.",
    );
  });

  it("says what renews after a first-payment code and warns when it is free", () => {
    expect(appliedMessage("HALF", quote({ couponDiscountCents: 400, amountCents: 399 }), "stripe")).toBe(
      "HALF applied: $4.00 off this payment. Renewals are $7.99.",
    );
    expect(
      appliedMessage(
        "ALL",
        quote({ couponDiscountCents: 799, amountCents: 0, freeByCoupon: true }),
        "stripe",
      ),
    ).toContain("it includes no team review");
  });

  it("gives a recurring code's renewal its own amount, and a payment by hand none", () => {
    const reduced = quote({
      listCents: 4499,
      seasonReductionCents: 1500,
      couponDiscountCents: 600,
      amountCents: 2399,
      renewalCents: 3599,
      couponRecurring: true,
    });
    expect(appliedMessage("SAVE20", reduced, "stripe")).toBe(
      "SAVE20 applied: $6.00 off this payment. Renewals are $35.99.",
    );
    expect(appliedMessage("SAVE20", reduced, "paypal")).toBe("SAVE20 applied: $6.00 off this payment.");
    expect(appliedMessage("FREE", { ...reduced, renewalCents: 0 }, "stripe")).toContain(
      "Renewals are free with this code.",
    );
  });
});

describe("the renewal the reader already has", () => {
  const monthlySwitch = {
    subscriptionId: "s",
    accessEndsAt: "2027-07-10T16:00:00Z",
    seasonStartsAt: "2027-08-01T04:00:00Z",
    charges: [{ at: "2027-07-10T16:00:00Z", amountCents: 555, partial: true }],
    stopsAt: "2027-08-01T04:00:00Z",
  };

  it("says when a smaller plan stops, by method", () => {
    const moving = quote({ endsRenewalOf: "monthly" });
    expect(earlierRenewalSentence(moving, null, "stripe")).toContain("when this order goes through");
    expect(earlierRenewalSentence(moving, null, "paypal")).toContain("when we confirm your payment");
    expect(earlierRenewalSentence(quote(), null, "stripe")).toBe("");
  });

  it("repeats the choice, and says nothing until there is one", () => {
    const q = quote({ monthlySwitch });
    expect(earlierRenewalSentence(q, null, "stripe")).toBe("");
    expect(earlierRenewalSentence(q, "month-end", "stripe")).toContain("not charged again");
    expect(earlierRenewalSentence(q, "month-end", "venmo")).toContain(
      "Monthly stops when we confirm your payment.",
    );
  });

  it("names the days off when monthly simply ends before the season", () => {
    const ends = quote({
      endsRenewalOf: "monthly",
      startsAt: "2027-08-01T04:00:00Z",
      monthlyGapWords: "no access on July 31, 2027",
    });
    expect(earlierRenewalSentence(ends, null, "stripe")).toBe(
      "Your monthly renewal stops when this order goes through, and you are not charged for it again. You have no access on July 31, 2027. Your season pass starts August 1, 2027.",
    );
    expect(earlierRenewalSentence(ends, null, "venmo")).toContain("A charge due before then still happens.");
  });
});

describe("monthly for a reader who already holds a coming season pass", () => {
  const seasonStartsAt = "2027-08-01T04:00:00.000Z";
  const at = (iso: string, amountCents: number, partial = false) => ({ at: iso, amountCents, partial });
  const held = (over: Partial<MembershipPreview> = {}) =>
    quote({
      endsAt: "2027-06-10T16:00:00Z",
      renewsAt: "2027-06-10T16:00:00Z",
      seasonStop: {
        seasonStartsAt,
        stopsAt: seasonStartsAt,
        charges: [at("2027-06-10T16:00:00Z", 799), at("2027-07-10T16:00:00Z", 554, true)],
      },
      ...over,
    });
  const once = (endsAt: string) =>
    held({ endsAt, renewsAt: null, renewalCents: null, seasonStop: { seasonStartsAt, stopsAt: endsAt, charges: [] } });

  it("says what is charged and when monthly stops", () => {
    const text = renewalSentence("monthly", held(), "stripe");
    expect(text).toBe(
      "After the first month, you are charged $7.99 on June 10, 2027, then about $5.54 on July 10, 2027. The last one covers only the days before the season, so it is less than a full month. Monthly stops August 1, 2027, the day your season pass starts, with no days without access. Cancel any time in My Beacon. You keep access through the last day you paid for.",
    );
    expect(planChoice("monthly", held(), { basic: null, premium: null }).access).toContain(
      "You already have a season pass, which starts August 1, 2027.",
    );
  });

  it("says a month that runs past the season start is one payment at its whole price", () => {
    expect(renewalSentence("monthly", once("2027-08-10T16:00:00Z"), "stripe")).toBe(
      "This is one payment. It does not renew. Your season pass starts August 1, 2027. This month runs past that day, and its price is not reduced for the days after it.",
    );
    expect(consentSentence("monthly", once("2027-08-10T16:00:00Z"))).toBeNull();
  });

  it("names no gap for a month paid by hand, whose dates are not known", () => {
    expect(renewalSentence("monthly", held(), "paypal")).toBe(
      "This is one payment. It does not renew. Your season pass starts August 1, 2027.",
    );
  });

  it("promises no reminder to pay again for a month paid by hand", () => {
    expect(manualNote("monthly", quote(), 24, "paypal")).toContain("We will email you before it ends");
    expect(manualNote("monthly", held(), 24, "paypal")).not.toContain("We will email you before it ends");
  });

  it("agrees to less than a full month when only the part month is charged", () => {
    // The estimate shrinks by the hour, and the agreement must not.
    const only = (cents: number) =>
      consentSentence(
        "monthly",
        held({ seasonStop: { seasonStartsAt, stopsAt: seasonStartsAt, charges: [at("2027-07-10T16:00:00Z", cents, true)] } }),
      );
    expect(only(554)).toContain("I agree that less than $7.99 will be charged to my payment method on July 10, 2027");
    expect(only(553)).toBe(only(554));
  });

  it("says a pass renewal that is off cannot be turned back on, by method", () => {
    const ending = held({ endsRenewalOf: "season", endsPassRenewal: true });
    const card = earlierRenewalSentence(ending, null, "stripe");
    expect(card).toContain("It ends for good when this order goes through, and you cannot turn it back on after that.");
    expect(card).toContain("You keep the season pass you have already paid for.");
    expect(earlierRenewalSentence(ending, null, "venmo")).toContain("when we confirm your payment");
  });

  it("never shows a price for renewals a code covers", () => {
    const seasonStop = { seasonStartsAt, stopsAt: seasonStartsAt, charges: [at("2027-06-10T16:00:00Z", 0)] };
    const free = held({ renewalCents: 0, seasonStop });
    expect(renewalSentence("monthly", free, "stripe")).toContain("renews free with your code");
    expect(consentSentence("monthly", free)).toContain("Nothing is charged for these renewals.");
    expect(`${renewalSentence("monthly", free, "stripe")}${consentSentence("monthly", free)}`).not.toContain("$0.00");
  });
});
