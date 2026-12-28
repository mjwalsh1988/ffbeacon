import { describe, expect, it } from "vitest";
import { mergeMembershipSettings } from "./default-settings";
import { buildPlusPage, NOT_ON_SALE_NOW, NOT_ON_SALE_YET, type PlusAccount, type PlusPageInput } from "./plus-page";
import type { MembershipPeriod } from "./types";

const plan = (priceCents: number) => ({ priceCents, badge: null });
const ALL = { monthly: plan(799), season: plan(4499), yearly: plan(8999) };

const page = (over: Partial<PlusPageInput> = {}) =>
  buildPlusPage({
    now: new Date("2026-12-23T17:00:00Z"),
    settings: mergeMembershipSettings({ sales: { enabled: true } }),
    plans: ALL,
    reviewPrices: { basic: 1500, premium: 3000 },
    payments: { card: true, paypal: true, venmo: true },
    member: null,
    ...over,
  });

describe("the notice before the paywall date", () => {
  it("gives the season pass its own start date", () => {
    expect(page().notice).toBe(
      "Game Plan is free for everyone until February 1, 2027. If you join before then, you pay today. Monthly and yearly start on February 1, 2027. The season pass starts on August 1, 2027.",
    );
  });

  it("names only the plans on sale", () => {
    const { season, monthly } = ALL;
    expect(page({ plans: { season } }).notice).toContain(
      "you pay today. The season pass starts on August 1, 2027.",
    );
    expect(page({ plans: { monthly, season } }).notice).toContain("Monthly starts on February 1, 2027.");
    expect(page({ plans: { monthly } }).notice).toContain(
      "you pay today and your membership starts on February 1, 2027",
    );
  });

  it("points to monthly only when it is sold", () => {
    expect(page({ plans: { season: ALL.season } }).plans[0].accessNote).toBe("The pass starts August 1.");
  });
});

describe("the written answers", () => {
  const answer = (model: ReturnType<typeof page>, question: string) =>
    model.faq.find((f) => f.question === question)?.answer;

  it("says a pass bought between seasons waits, and one bought in season does not", () => {
    expect(answer(page(), "When does the season pass run?")).toContain("A pass bought today starts August 1, 2027.");
    const inSeason = page({ now: new Date("2027-10-15T16:00:00Z") });
    expect(answer(inSeason, "When does the season pass run?")).toContain(
      "A pass bought during the season starts right away",
    );
    expect(answer(page(), "Can I switch plans later?")).toContain("you choose at checkout what happens to it");
  });

  it("says a used season review comes off the upgrade credit, only when a pass has one", () => {
    const sentence =
      "comes off the price. If your season pass came with a team review and you have used it, the price of that review comes off that credit. A season pass bought between seasons";
    const switching = (over: Partial<PlusPageInput> = {}) => answer(page(over), "Can I switch plans later?");
    expect(switching()).toContain(sentence);
    for (const over of [
      { reviewPrices: { basic: null, premium: 3000 } },
      { plans: { monthly: ALL.monthly, yearly: ALL.yearly } },
    ]) {
      expect(switching(over)).toContain("comes off the price. A season pass bought between seasons");
      expect(switching(over)).not.toContain("team review");
    }
  });

  it("says monthly renews where it asks for the sale", () => {
    expect(page().close?.text).toContain("$7.99 a month by card or bank and renews until you cancel.");
  });

  it("promises no renewal and no instant start when cards are off", () => {
    const model = page({
      now: new Date("2027-03-10T17:00:00Z"),
      payments: { card: false, paypal: true, venmo: false },
    });
    expect(answer(model, "Does my plan renew?")).toMatch(/^No\. Each payment covers one period/);
    expect(answer(model, "Will my price go up?")).toBeUndefined();
    expect(answer(model, "How do I cancel?")).toContain("choose Cancel renewal");
    expect(model.plans[0].access).toBe("Access from when we confirm your payment, one month at a time.");
    expect(model.plans[2].access).toBe("Access for one year from when we confirm your payment.");
    expect(model.reviewIncluded).not.toContain("renews");
  });

  it("promises no start before the program opens, by card or by hand", () => {
    const [before, after] = [page(), page({ now: new Date("2027-03-10T17:00:00Z") })];
    const date = "February 1, 2027";
    expect(answer(before, "Can I switch plans later?")).toContain(`right away, or on ${date} if you move before then`);
    expect(answer(before, "Can I pay with PayPal or Venmo?")).toContain(`no plan starts before ${date}.`);
    for (const question of ["Can I switch plans later?", "Can I pay with PayPal or Venmo?"]) {
      expect(answer(after, question)).not.toContain(date);
    }
  });

  it("says the included review is a code to order with", () => {
    expect(page().reviewIncluded).toContain("you order the review with it when you want it");
  });

  it("writes one hour and one month in the singular", () => {
    const model = page({
      settings: mergeMembershipSettings({
        sales: { enabled: true },
        manualActivationHours: 1,
        perks: { validMonths: 1 },
      }),
    });
    expect(answer(model, "Can I pay with PayPal or Venmo?")).toContain("up to 1 hour, and");
    expect(model.reviewIncluded).toContain("It expires 1 month after we issue it, or after Beacon Plus starts");
  });
});

describe("sales that are off", () => {
  const off = mergeMembershipSettings({ sales: { enabled: false } });

  it("says not yet before the paywall date and not now after it", () => {
    const before = page({ settings: off });
    expect([before.offSale, before.mastheadLine]).toEqual([NOT_ON_SALE_YET, NOT_ON_SALE_YET]);
    const after = page({ settings: off, now: new Date("2027-03-10T17:00:00Z") });
    expect([after.offSale, after.mastheadLine]).toEqual([NOT_ON_SALE_NOW, NOT_ON_SALE_NOW]);
  });

  it("never tells a member it was not on sale", () => {
    expect(page({ settings: off, member: { through: "January 31, 2028" } }).offSale).toBe(NOT_ON_SALE_NOW);
  });
});

describe("the included review", () => {
  it("names only the reviews and plans on sale", () => {
    const noPremium = page({ reviewPrices: { basic: 495, premium: null } });
    expect(noPremium.reviewIncluded).toContain("one Basic Review");
    expect(noPremium.reviewIncluded).not.toContain("Premium");
    expect(page({ plans: { monthly: ALL.monthly, yearly: ALL.yearly } }).reviewIncluded).not.toContain("season pass");
  });

  it("dates a code from the later of its issue and the program start, by the settings", () => {
    const settings = mergeMembershipSettings({
      sales: { enabled: true },
      programStartsOn: "2027-03-15",
      perks: { validMonths: 9 },
    });
    const code = "The code works once, on any one of your teams. It expires 9 months after we issue it";
    expect(page({ settings }).reviewIncluded).toContain(
      `${code}, or after Beacon Plus starts if that is later. Beacon Plus starts on March 15, 2027. You get a new code each time the plan renews.`,
    );
    const after = page({ settings, now: new Date("2027-03-15T04:00:00Z") });
    expect(after.reviewIncluded).toContain(`${code}. You get a new code`);
    expect(after.reviewIncluded).not.toContain("Beacon Plus starts");
  });

  it("is left out when there is none", () => {
    const none = page({ reviewPrices: { basic: null, premium: null } });
    expect(none.reviewIncluded).toBeNull();
    expect(none.faq.some((f) => f.question.includes("free review"))).toBe(false);
  });
});

describe("a signed-in account", () => {
  const OCTOBER = new Date("2027-10-15T16:00:00Z");
  const period = (over: Partial<MembershipPeriod>): MembershipPeriod => ({
    id: "p",
    userId: "u",
    plan: "monthly",
    startsAt: "2027-10-01T04:00:00Z",
    endsAt: "2027-11-01T04:00:00Z",
    seasonYear: null,
    source: "order",
    orderId: "o",
    subscriptionId: null,
    revokedAt: null,
    revokedReason: null,
    ...over,
  });
  const holding = (...periods: MembershipPeriod[]): PlusAccount => ({
    periods,
    periodPayments: {},
    liveSubscription: null,
  });
  const season2027 = period({
    plan: "season",
    seasonYear: 2027,
    startsAt: "2027-08-01T04:00:00Z",
    endsAt: "2028-02-01T05:00:00Z",
  });
  const row = (model: ReturnType<typeof page>, plan: string) => model.plans.find((p) => p.plan === plan)!;

  it("offers a season pass holder the next season at full price", () => {
    const model = page({ now: OCTOBER, account: holding(season2027), member: { through: "January 31, 2028" } });
    const season = row(model, "season");
    expect(season.price).toBe("$44.99");
    expect(season.reductionLine).toBeNull();
    expect(season.access).toBe("Access from August 1, 2028 through January 31, 2029.");
    expect(season.control?.href).toBe("/plus/checkout?plan=season");
    expect(model.accountNote).toContain("worked out for your account");
    // The same day, a reader who holds nothing gets the reduced current season.
    expect(row(page({ now: OCTOBER }), "season").price).toBe("$29.99");
  });

  it("says a pass too far ahead to renew is one payment, as checkout sells it", () => {
    // Bought in December 2026, the 2028 pass would first renew in August 2029.
    const season = row(page({ account: holding(season2027) }), "season");
    expect(season.access).toBe("Access from August 1, 2028 through January 31, 2029.");
    expect(season.renewal).toBe("One payment for one period. It does not renew.");
    // Ten months on, the same renewal is near enough to offer.
    expect(row(page({ now: OCTOBER, account: holding(season2027) }), "season").renewal).toContain("until you cancel.");
  });

  it("starts another month when the paid one ends", () => {
    const monthly = row(page({ now: OCTOBER, account: holding(period({})) }), "monthly");
    expect(monthly.access).toBe("Access from November 1, 2027, one month at a time.");
    expect(monthly.control?.label).toBe("Add a month");
  });

  it("takes upgrade credit off the price", () => {
    const account = {
      ...holding(period({})),
      periodPayments: { p: { netPaidCents: 799, paidAt: "2027-10-01T04:00:00Z" } },
    };
    const yearly = row(page({ now: OCTOBER, account }), "yearly");
    expect(yearly.unit).toBe("to pay now");
    expect(yearly.reductionLine).toContain("The price is $89.99 a year.");
    expect(yearly.price).not.toBe("$89.99");
    expect(yearly.renewal).toBe("Renews once a year by card or bank at $89.99 until you cancel.");
  });

  it("says a used included review is why the credit is smaller, or gone", () => {
    const yearlyLine = (netPaidCents: number) => {
      const paid = { netPaidCents, paidAt: OCTOBER.toISOString(), usedReviewCents: 700 };
      const account = { ...holding(season2027), periodPayments: { p: paid } };
      return row(page({ now: OCTOBER, account }), "yearly");
    };
    expect(yearlyLine(2999).reductionLine).toBe(
      "The price is $89.99 a year. $22.99 comes off for the unused part of what you paid. You have used the team review your season pass came with, so its value, $7.00, is already taken off your credit.",
    );
    expect(yearlyLine(500)).toMatchObject({
      price: "$89.99",
      reductionLine:
        "You have used the team review your season pass came with, and its value uses up the credit for your unused time.",
    });
  });

  it("gives no button to a plan checkout would refuse", () => {
    const liveSubscription: PlusAccount["liveSubscription"] = {
      id: "s",
      plan: "yearly",
      status: "active",
      cancelAtPeriodEnd: false,
      currentPeriodEnd: "2028-03-01T05:00:00Z",
      renewalCents: 8999,
      billingAnchor: null,
      endsAt: null,
    };
    const yearly = period({ plan: "yearly", startsAt: "2027-03-01T05:00:00Z", endsAt: "2028-03-01T05:00:00Z" });
    const model = page({ now: OCTOBER, account: { ...holding(yearly), liveSubscription } });
    expect(model.plans.map((p) => p.control)).toEqual([null, null, null]);
    expect(row(model, "yearly").access).toBe("Your membership already renews on this plan.");
    expect(row(model, "monthly").access).toContain("You are on a bigger plan.");
    expect(model.manual).toBeNull();
    expect(model.close).toBeNull();
  });

  it("says so when the account could not be read", () => {
    const model = page({ now: OCTOBER, account: "failed" });
    expect(model.accountNote).toContain("We could not check what your account already has");
    expect(model.plans.every((p) => p.control !== null)).toBe(true);
  });
});

describe("monthly beside a coming season pass that is held", () => {
  const pass: MembershipPeriod = {
    id: "p",
    userId: "u",
    plan: "season",
    startsAt: "2027-08-01T04:00:00Z",
    endsAt: "2028-02-01T05:00:00Z",
    seasonYear: 2027,
    source: "order",
    orderId: "o",
    subscriptionId: null,
    revokedAt: null,
    revokedReason: null,
  };
  const monthly = (now: string, liveSubscription: PlusAccount["liveSubscription"] = null) =>
    page({
      now: new Date(now),
      account: { periods: [pass], periodPayments: {}, liveSubscription },
    }).plans.find((p) => p.plan === "monthly")!;

  it("promises no last charge too small for a card, and names the days off", () => {
    // Billed June 30, and July 30 leaves under 50 cents of days before the season.
    expect(monthly("2027-05-31T16:00:00Z").renewal).toBe(
      "Renews each month by card or bank and stops on July 30, 2027, or sooner if you cancel. You have no access on July 31, 2027.",
    );
    expect(monthly("2027-06-30T16:00:00Z").renewal).toContain("You have no access");
  });

  it("says a pass renewal that was turned off ends for good", () => {
    const off: PlusAccount["liveSubscription"] = {
      id: "s",
      plan: "season",
      status: "active",
      cancelAtPeriodEnd: true,
      currentPeriodEnd: "2028-08-01T04:00:00Z",
      renewalCents: 4499,
      billingAnchor: null,
      endsAt: null,
    };
    const row = monthly("2027-04-10T16:00:00Z", off);
    expect(row.accessNote).toContain("Buying monthly ends it for good");
    expect(row.control).not.toBeNull();
    expect(monthly("2027-04-10T16:00:00Z", { ...off, held: true }).control).toBeNull();
  });

  it("does not promise a renewal past the season start", () => {
    const spring = monthly("2027-04-10T16:00:00Z");
    expect(spring.accessNote).toBe("You already have a season pass, which starts August 1, 2027.");
    expect(spring.renewal).toContain("stops when your season pass starts");
    expect(monthly("2027-07-10T16:00:00Z").renewal).toBe("One payment for one month. It does not renew.");
  });
});

it("says what canceling does not stop, and that refunds are considered", () => {
  const { faq } = page();
  const answer = (question: string) => faq.find((f) => f.question === question)?.answer;
  expect(answer("How do I cancel?")).toContain("unless a payment is already being processed");
  expect(answer("How do I cancel?")).toContain("you can cancel both");
  expect(answer("Can I get a refund?")).toContain("we consider refund requests case by case");
});
