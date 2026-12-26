import { describe, expect, it } from "vitest";
import { mergeMembershipSettings } from "@/lib/membership/default-settings";
import type { MembershipPeriod } from "@/lib/membership/types";
import {
  memberChanges,
  memberState,
  memberTimeline,
  scheduledMoveFrom,
  type ChangeInput,
  type MemberSubscription,
} from "./member-state";

const settings = mergeMembershipSettings(undefined);
// Eastern midnights.
const at = (date: string) => `${date}T05:00:00.000Z`;
const summer = (date: string) => `${date}T04:00:00.000Z`;
const NOW = new Date("2027-09-15T16:00:00.000Z");

const period = (over: Partial<MembershipPeriod> = {}): MembershipPeriod => ({
  id: "p1",
  userId: "u1",
  plan: "monthly",
  startsAt: summer("2027-09-01"),
  endsAt: summer("2027-10-01"),
  seasonYear: null,
  source: "order",
  orderId: "o1",
  subscriptionId: "s1",
  revokedAt: null,
  revokedReason: null,
  ...over,
});

const sub = (over: Partial<MemberSubscription> = {}): MemberSubscription => ({
  id: "s1",
  plan: "monthly",
  status: "active",
  cancelAtPeriodEnd: false,
  currentPeriodEnd: summer("2027-10-01"),
  renewalAmountCents: 799,
  originOrderId: "o1",
  cancelReason: null,
  pastDueSince: null,
  ...over,
});

const input = (over: Partial<ChangeInput> = {}): ChangeInput => ({
  periods: [period()],
  subscription: sub(),
  waitingOrder: null,
  orders: { o1: { method: "stripe", amountCents: 799 } },
  graceEnd: null,
  settings,
  now: NOW,
  offers: {},
  prices: { monthly: 799, season: 4499, yearly: 8999 },
  canSell: true,
  hasUnusedBasicCode: false,
  ...over,
});

const offer = (over = {}) => ({
  startsAt: NOW.toISOString(),
  endsAt: summer("2028-09-15"),
  amountCents: 8000,
  creditCents: 999,
  ...over,
});

const season = period({
  plan: "season",
  seasonYear: 2027,
  startsAt: summer("2027-08-01"),
  endsAt: at("2028-02-01"),
});

const keys = (i: ChangeInput) => memberChanges(i).map((r) => r.key);

describe("memberState", () => {
  it("says an account with nothing never was a member", () => {
    const state = memberState(input({ periods: [], subscription: null }));
    expect(state.kind).toBe("never");
    expect(state.facts).toBeNull();
    expect(state.tag).toBeNull();
  });

  it("names the next charge of an active renewal", () => {
    const state = memberState(input());
    expect(state.sentence).toBe(
      "You have Beacon Plus. It renews October 1, 2027 for $7.99.",
    );
    expect(state.hasAccess).toBe(true);
    expect(state.facts?.map((f) => f.value)).toEqual([
      "Monthly",
      "September 30, 2027",
      "$7.99 on October 1, 2027",
      "Stripe",
    ]);
  });

  it("offers to turn a canceled renewal back on", () => {
    const state = memberState(input({ subscription: sub({ cancelAtPeriodEnd: true }) }));
    expect(state.kind).toBe("canceled");
    expect(state.sentence).toContain("through September 30, 2027. You will not be charged again.");
    expect(state.resume?.sentence).toBe("If you turn renewal back on, you pay $7.99 on October 1, 2027.");
  });

  it("treats a renewal the member ended at once the same, with no resume", () => {
    const state = memberState(
      input({ subscription: sub({ status: "canceled", cancelReason: "customer" }) }),
    );
    expect(state.kind).toBe("canceled");
    expect(state.resume).toBeNull();
  });

  it("says a one-time payment does not renew", () => {
    const state = memberState(
      input({ subscription: null, orders: { o1: { method: "venmo", amountCents: 799 } } }),
    );
    expect(state.kind).toBe("active-once");
    expect(state.sentence).toBe(
      "You have Beacon Plus through September 30, 2027. It does not renew.",
    );
    expect(state.facts?.at(-1)?.value).toBe("Venmo");
  });

  it("warns about a declined card inside its grace days", () => {
    const state = memberState(
      input({
        periods: [period({ startsAt: summer("2027-08-12"), endsAt: summer("2027-09-12") })],
        subscription: sub({ status: "past_due", currentPeriodEnd: summer("2027-09-12") }),
        graceEnd: new Date(summer("2027-09-19")),
      }),
    );
    expect(state.kind).toBe("payment-failed");
    expect(state.hasAccess).toBe(true);
    expect(state.alert).toContain("before September 18, 2027");
  });

  it("says when an ended membership ended", () => {
    const state = memberState(
      input({
        periods: [period({ startsAt: summer("2027-07-01"), endsAt: summer("2027-08-01") })],
        subscription: null,
      }),
    );
    expect(state.sentence).toBe("Your membership ended July 31, 2027.");
    expect(state.hasAccess).toBe(false);
  });

  it("says a refunded payment ended it, and ignores upgrade revokes", () => {
    const state = memberState(
      input({
        periods: [period({ revokedAt: summer("2027-09-10"), revokedReason: "refund" })],
        subscription: null,
      }),
    );
    expect(state.kind).toBe("refunded");
    expect(state.sentence).toContain("September 10, 2027 because the payment was returned");
  });

  it("does not say a later refund ended a membership that had run out", () => {
    const state = memberState(
      input({
        periods: [
          period({
            startsAt: summer("2027-04-11"),
            endsAt: summer("2027-05-11"),
            revokedAt: summer("2027-06-20"),
            revokedReason: "refund",
          }),
        ],
        subscription: null,
      }),
    );
    expect(state.sentence).toBe("Your membership ended May 10, 2027.");
  });

  it("says access has not started, before the paywall date or a season", () => {
    const state = memberState(
      input({
        now: new Date("2027-01-10T12:00:00Z"),
        periods: [period({ startsAt: at("2027-02-01"), endsAt: at("2027-03-01") })],
        subscription: sub({ currentPeriodEnd: at("2027-03-01") }),
      }),
    );
    expect(state.kind).toBe("starts-later");
    expect(state.hasAccess).toBe(false);
    expect(state.sentence).toBe("Your membership starts February 1, 2027.");
  });

  it("keeps access through the current run of stacked periods", () => {
    const state = memberState(
      input({
        subscription: null,
        periods: [
          period(),
          period({
            id: "p2",
            orderId: "o2",
            startsAt: summer("2027-10-01"),
            endsAt: summer("2027-11-01"),
          }),
        ],
      }),
    );
    expect(state.sentence).toContain("through October 31, 2027");
  });

  it("calls an admin grant on us", () => {
    const state = memberState(
      input({
        subscription: null,
        periods: [period({ plan: "comp", source: "admin", orderId: null, subscriptionId: null })],
      }),
    );
    expect(state.sentence).toBe("You have Beacon Plus through September 30, 2027, on us.");
    expect(state.facts?.at(-1)?.value).toBe("Nothing to pay");
  });

  it("shows a manual payment waiting, with current access", () => {
    const state = memberState(
      input({
        subscription: null,
        waitingOrder: { id: "o9", number: "FFB-9", reportedAt: null },
      }),
    );
    expect(state.kind).toBe("manual-waiting");
    expect(state.sentence).toBe("Order FFB-9 is waiting for your payment.");
    expect(state.detail).toBe("Your current access runs through September 30, 2027.");
  });

  it("waits for our confirmation once the reader says they paid", () => {
    const state = memberState(
      input({
        subscription: null,
        waitingOrder: { id: "o9", number: "FFB-9", reportedAt: NOW.toISOString() },
      }),
    );
    expect(state.sentence).toBe("Order FFB-9 is waiting for us to confirm your payment.");
  });

  it("keeps a renewal being processed a member, with cancel and nothing to buy", () => {
    const i = input({
      renewing: true,
      periods: [period({ startsAt: summer("2027-08-15"), endsAt: summer("2027-09-15") })],
      subscription: sub({ currentPeriodEnd: summer("2027-09-15") }),
      offers: { yearly: offer(), season: offer() },
    });
    const state = memberState(i);
    expect(state).toMatchObject({
      kind: "renewing",
      hasAccess: true,
      sentence: "You have Beacon Plus. Your renewal is being processed.",
    });
    const rows = memberChanges(i);
    expect(rows.map((r) => r.key)).toEqual(["cancel"]);
    expect(rows[0].control).toMatchObject({
      text: expect.stringContaining("canceling stops it and your access ends"),
    });
    const { items } = memberTimeline(i);
    expect(items.some((item) => item.type === "gap")).toBe(false);
    expect(items.find((item) => item.now)?.line).toContain("Your renewal is being processed.");
  });
});

describe("a season pass bought ahead of a break in access", () => {
  const monthly = period({ startsAt: summer("2027-04-10"), endsAt: summer("2027-05-11") });
  const pass = period({
    id: "p2",
    plan: "season",
    seasonYear: 2027,
    orderId: "o2",
    subscriptionId: "s2",
    startsAt: summer("2027-08-01"),
    endsAt: at("2028-02-01"),
  });
  const renewal = sub({
    id: "s2",
    plan: "season",
    originOrderId: "o2",
    renewalAmountCents: 4499,
    currentPeriodEnd: summer("2028-08-01"),
  });
  const ahead = (over: Partial<ChangeInput> = {}) =>
    input({
      now: new Date("2027-04-20T16:00:00.000Z"),
      periods: [monthly, pass],
      subscription: renewal,
      ...over,
    });
  const BREAK =
    "You will not have access from May 11, 2027 through July 31, 2027. Your season pass starts August 1, 2027.";

  it("names the season between now and the renewal", () => {
    const state = memberState(ahead());
    expect(state.sentence).toBe(
      "You have Beacon Plus. Your season pass renews August 1, 2028 for $44.99.",
    );
    expect(state.detail).toBe(
      `Your access runs through May 10, 2027. ${BREAK} You will not have access from February 1, 2028 through July 31, 2028.`,
    );
    expect(state.facts?.[0].value).toBe("Monthly");
  });

  it("names it when the renewal is off, was never on, or follows a grant", () => {
    const off = memberState(ahead({ subscription: { ...renewal, cancelAtPeriodEnd: true } }));
    expect(off).toMatchObject({ kind: "canceled", detail: BREAK });
    const once = memberState(ahead({ subscription: null }));
    expect(once).toMatchObject({ kind: "active-once", detail: BREAK });
    const grant = { ...monthly, plan: "comp" as const, orderId: null, subscriptionId: null };
    expect(memberState(ahead({ periods: [grant, pass] })).detail).toContain(BREAK);
  });

  it("moves down from the end of the pass, not of the month", () => {
    const row = memberChanges(ahead()).find((r) => r.key === "switch-monthly");
    const gap = "You will not have access from February 1, 2028 through July 31, 2028.";
    expect(row?.sentence).toBe(
      `Your season pass runs through January 31, 2028. ${gap} Monthly then starts August 1, 2028 for $7.99 a month.`,
    );
    expect(row?.control).toMatchObject({
      text: `Your season pass still runs through January 31, 2028. ${gap} On August 1, 2028 you pay $7.99 and monthly starts.`,
    });
  });

  it("says the pass stays when the renewal is canceled", () => {
    const row = memberChanges(ahead()).find((r) => r.key === "cancel");
    expect(row?.control).toMatchObject({
      text: "You will not be charged on August 1, 2028. You keep Beacon Plus through May 10, 2027. You will not have access from May 11, 2027 through July 31, 2027. Your season pass stays and starts August 1, 2027. This does not refund your last payment.",
    });
  });
});

describe("a declined card", () => {
  const paid = period({ startsAt: summer("2027-04-11"), endsAt: summer("2027-05-11") });
  const declined = (over: Partial<ChangeInput> = {}) =>
    input({
      now: new Date("2027-05-12T16:00:00.000Z"),
      periods: [paid],
      subscription: sub({ status: "past_due", currentPeriodEnd: summer("2027-06-11") }),
      graceEnd: new Date(summer("2027-05-18")),
      ...over,
    });

  it("names the access that outlasts the grace days", () => {
    const grant = period({
      id: "p2",
      plan: "comp",
      orderId: null,
      subscriptionId: null,
      startsAt: summer("2027-05-01"),
      endsAt: at("2027-12-01"),
    });
    const state = memberState(declined({ periods: [paid, grant] }));
    expect(state.alert).toBe(
      "We could not charge your payment method for $7.99. Saving a new payment method charges your overdue renewal right away. We will try again before May 17, 2027. If it still fails, your plan stops renewing that day. Your access runs through November 30, 2027.",
    );
    expect(state.sentence).toBe(
      "Your payment was declined. Update your payment method by May 17, 2027 to keep your plan renewing.",
    );
    expect(state.facts?.[1].value).toBe("November 30, 2027");
  });

  it("does not tell a suspended member to update the card", () => {
    const state = memberState(declined({ suspended: true }));
    expect(state.sentence).toBe("Your payment was declined.");
    expect(state.alert).toContain("your access ends that day");
  });

  const pass = period({
    id: "p2",
    plan: "season",
    seasonYear: 2027,
    orderId: "o2",
    subscriptionId: null,
    startsAt: summer("2027-08-01"),
    endsAt: at("2028-02-01"),
  });
  // Monthly kept until the season, declined on its last, shorter month.
  const lastPart = (over: Partial<MemberSubscription> = {}) =>
    declined({
      now: new Date("2027-07-11T16:00:00.000Z"),
      periods: [period({ startsAt: summer("2027-06-10"), endsAt: summer("2027-07-10") }), pass],
      subscription: sub({
        status: "past_due",
        cancelAtPeriodEnd: true,
        currentPeriodEnd: summer("2027-08-01"),
        stopsAt: summer("2027-08-01"),
        ...over,
      }),
      graceEnd: new Date(summer("2027-07-18")),
    });

  it.each([
    ["once the date has moved on", {}],
    ["before it has", { cancelAtPeriodEnd: false, currentPeriodEnd: summer("2027-07-10") }],
  ])("gives no amount for the last part month, %s", (_when, over) => {
    const state = memberState(lastPart(over));
    expect(state.alert).toBe(
      "We could not charge your payment method for the days up to August 1, 2027. Saving a new payment method charges your overdue renewal right away. We will try again before July 17, 2027. If it still fails, your access ends that day. Your season pass starts August 1, 2027.",
    );
    expect(state.facts?.[2].value).toBe("Declined");
  });

  it("still gives the amount of a full month of a kept renewal", () => {
    const state = memberState(
      lastPart({ cancelAtPeriodEnd: false, currentPeriodEnd: summer("2027-07-20") }),
    );
    expect(state.alert).toContain("We could not charge your payment method for $7.99.");
  });

  it("can always be stopped, with or without a season renewal waiting", () => {
    const text =
      "We will stop trying the payment. Your access ends now. Your season pass stays and starts August 1, 2027.";
    const [only] = memberChanges(lastPart()).filter((r) => r.key === "cancel");
    expect(only.sentence).toBe("Canceling ends your access now.");
    expect(only.control).toMatchObject({ label: "Cancel renewal", text });
    const waitingRenewal = { renewsAt: summer("2028-08-01"), amountCents: 4499 };
    const [both] = memberChanges({ ...lastPart(), waitingRenewal }).filter((r) => r.key === "cancel");
    expect(both.control).toMatchObject({
      bothLabel: "Cancel both",
      text: expect.stringContaining(text),
    });
  });
});

describe("a move down that is waiting", () => {
  const yearly = period({ plan: "yearly", startsAt: at("2027-03-01"), endsAt: at("2028-03-01") });
  const moved = sub({ currentPeriodEnd: at("2028-03-01") });

  it("keeps naming the plan running now", () => {
    const state = memberState(input({ periods: [yearly], subscription: moved }));
    expect(state.facts?.[0].value).toBe("Yearly");
    expect(state.sentence).toBe(
      "You have Beacon Plus. Your plan changes to monthly on March 1, 2028. You pay $7.99 that day.",
    );
  });

  it("cannot be undone once the renewal is set to stop for a season pass", () => {
    const stopping = { ...moved, stopsAt: summer("2028-08-01") };
    expect(scheduledMoveFrom([yearly], moved, NOW)?.plan).toBe("yearly");
    expect(scheduledMoveFrom([yearly], stopping, NOW)).toBeNull();
    const rows = keys(
      input({
        periods: [yearly],
        subscription: stopping,
        keep: { amountCents: 8999, chargeAt: at("2028-03-01") },
        offers: { yearly: offer() },
      }),
    );
    expect(rows).not.toContain("scheduled");
    expect(rows).not.toContain("yearly");
  });
});

describe("season boundaries", () => {
  const renewing = sub({
    plan: "season",
    renewalAmountCents: 4499,
    currentPeriodEnd: summer("2028-08-01"),
  });

  it("is active through the last instant of January 31", () => {
    const state = memberState(
      input({ periods: [season], subscription: renewing, now: new Date("2028-02-01T04:59:59Z") }),
    );
    expect(state.kind).toBe("active-renews");
    expect(state.facts?.[1].value).toBe("January 31, 2028");
  });

  it("is between seasons from midnight on February 1", () => {
    const i = input({ periods: [season], subscription: renewing, now: new Date(at("2028-02-01")) });
    const state = memberState(i);
    expect(state.kind).toBe("between-seasons");
    expect(state.hasAccess).toBe(false);
    expect(state.sentence).toBe(
      "Your season pass starts again August 1, 2028. It renews that day for $44.99.",
    );
    const { items } = memberTimeline(i);
    expect(items.map((item) => item.type)).toEqual(["window", "gap", "window"]);
    expect(items[1]).toMatchObject({ now: true, dates: "February 1, 2028 through July 31, 2028" });
  });

  it("sells a monthly member the pass ahead of the season", () => {
    const row = memberChanges(
      input({
        now: new Date("2028-03-15T12:00:00Z"),
        periods: [period({ startsAt: at("2028-03-01"), endsAt: summer("2028-04-01") })],
        subscription: sub({ currentPeriodEnd: summer("2028-04-01") }),
        offers: { season: offer() },
      }),
    ).find((r) => r.key === "season-later");
    expect(row?.control).toMatchObject({ href: "/plus/checkout?plan=season" });
    expect(row?.sentence).toContain("choose there whether monthly stops");
  });

  it("promises no choice to a monthly member whose renewal is off", () => {
    const row = memberChanges(
      input({
        now: new Date("2028-03-15T12:00:00Z"),
        periods: [period({ startsAt: at("2028-03-01"), endsAt: summer("2028-04-01") })],
        subscription: sub({ currentPeriodEnd: summer("2028-04-01"), cancelAtPeriodEnd: true }),
        offers: { season: offer({ startsAt: summer("2028-08-01") }) },
      }),
    ).find((r) => r.key === "season-later");
    expect(row?.sentence).toBe(
      "You can buy the season pass now. It starts August 1, 2028, and your monthly access ends March 31, 2028.",
    );
  });
});

describe("memberChanges", () => {
  it("says a used included review is why the yearly credit is smaller, or gone", () => {
    const sentence = (over: object) =>
      memberChanges(
        input({
          periods: [season],
          subscription: null,
          offers: { yearly: offer({ usedReviewCents: 700, upgradeFromPlan: "season", ...over }) },
        }),
      ).find((r) => r.key === "yearly")?.sentence;
    expect(sentence({})).toContain(
      "after a $9.99 credit for unused time. You have used the team review your season pass came with, so its value, $7.00, is already taken off your credit.",
    );
    expect(sentence({ creditCents: 0 })).toContain(
      "You pay $80.00. You have used the team review your season pass came with, and its value uses up the credit for your unused time.",
    );
    expect(sentence({ usedReviewCents: 0 })).not.toContain("team review");
  });

  it("gives a renewing monthly member both moves up and cancel", () => {
    expect(keys(input({ offers: { yearly: offer(), season: offer() } }))).toEqual([
      "yearly",
      "season",
      "cancel",
    ]);
  });

  it("lets a yearly renewal move down, warning about the gap", () => {
    const rows = memberChanges(
      input({
        periods: [
          period({ plan: "yearly", startsAt: at("2027-03-01"), endsAt: at("2028-03-01") }),
        ],
        subscription: sub({ plan: "yearly", currentPeriodEnd: at("2028-03-01") }),
      }),
    );
    expect(rows.map((r) => r.key)).toEqual(["switch-season", "switch-monthly", "cancel"]);
    expect(rows[0].sentence).toContain("from March 1, 2028 through July 31, 2028");
    expect(rows[0].control).toMatchObject({
      text: "Your yearly plan still runs through February 29, 2028. You will not have access from March 1, 2028 through July 31, 2028. On August 1, 2028 you pay $44.99 and the season pass starts.",
    });
    // Monthly starts the day yearly ends, so nothing is lost.
    expect(rows[1].sentence).toBe(
      "Your yearly plan runs through February 29, 2028. Monthly then starts March 1, 2028 for $7.99 a month.",
    );
  });

  it("says a season pass moved to monthly has no access from February to its August charge", () => {
    const row = memberChanges(
      input({
        periods: [season],
        subscription: sub({ plan: "season", currentPeriodEnd: summer("2028-08-01") }),
      }),
    ).find((r) => r.key === "switch-monthly");
    expect(row?.sentence).toBe(
      "Your season pass runs through January 31, 2028. You will not have access from February 1, 2028 through July 31, 2028. Monthly then starts August 1, 2028 for $7.99 a month.",
    );
    expect(row?.control).toMatchObject({
      text: "Your season pass still runs through January 31, 2028. You will not have access from February 1, 2028 through July 31, 2028. On August 1, 2028 you pay $7.99 and monthly starts.",
    });
  });

  it("gives the days without access on a move already scheduled, and after the old plan ends", () => {
    const moved = input({
      periods: [season],
      subscription: sub({ currentPeriodEnd: summer("2028-08-01") }),
    });
    expect(memberChanges(moved)[0]).toMatchObject({
      key: "scheduled",
      sentence:
        "Your plan changes on August 1, 2028. You pay $7.99 that day. You will not have access from February 1, 2028 through July 31, 2028.",
    });
    const later = memberState({ ...moved, now: new Date("2028-03-15T16:00:00.000Z") });
    expect(later.sentence).toBe(
      "Monthly starts August 1, 2028. You pay $7.99 that day. You do not have access until then.",
    );
  });

  it("starts the pass on the August 1 a year ends partway through", () => {
    const end = "2028-08-01T16:00:00.000Z";
    const row = memberChanges(
      input({
        periods: [period({ plan: "yearly", startsAt: "2027-08-01T16:00:00.000Z", endsAt: end })],
        subscription: sub({ plan: "yearly", currentPeriodEnd: end }),
      }),
    ).find((r) => r.key === "switch-season");
    expect(row?.sentence).toContain("The season pass then starts August 1, 2028 for $44.99.");
    expect(row?.sentence).not.toContain("will not have access");
  });

  it("shows a scheduled move down and no further moves", () => {
    const rows = memberChanges(
      input({
        periods: [period({ plan: "yearly", endsAt: summer("2028-09-01") })],
        subscription: sub({ currentPeriodEnd: summer("2028-09-01") }),
        offers: { yearly: offer() },
      }),
    );
    expect(rows.map((r) => r.key)).toEqual(["scheduled", "cancel"]);
    expect(rows[0].title).toBe("Changing to monthly");
    expect(rows[0].control).toBeNull();
  });

  it("offers to keep the current plan while a move down is waiting", () => {
    const [row] = memberChanges(
      input({
        periods: [period({ plan: "yearly", endsAt: summer("2028-09-01") })],
        subscription: sub({ currentPeriodEnd: summer("2028-09-01") }),
        keep: { amountCents: 8999, chargeAt: summer("2028-09-01") },
      }),
    );
    expect(row.control).toMatchObject({
      type: "confirm",
      keep: true,
      label: "Keep yearly",
      text: "Your renewal goes back to yearly. Nothing is charged today. Your next payment is $89.99 on September 1, 2028.",
    });
  });

  it("offers more time and card renewal after a PayPal payment", () => {
    const i = input({
      subscription: null,
      orders: { o1: { method: "paypal", amountCents: 799 } },
      offers: { monthly: offer({ startsAt: summer("2027-10-01") }) },
    });
    const rows = memberChanges(i);
    expect(rows.map((r) => r.key)).toEqual(["extend", "card"]);
    expect(rows[0].sentence).toContain("Your new days start October 1, 2027.");
    expect(rows[1].control).toMatchObject({ href: "/plus/checkout?plan=monthly" });
  });

  it("sells nothing when sales are off, and still cancels", () => {
    expect(keys(input({ canSell: false, offers: { yearly: offer() } }))).toEqual(["cancel"]);
  });

  it("does not promise grace days to a declined renewal that is canceled", () => {
    const rows = memberChanges(
      input({
        periods: [period({ startsAt: summer("2027-08-12"), endsAt: summer("2027-09-12") })],
        subscription: sub({ status: "past_due" }),
        graceEnd: new Date(summer("2027-09-19")),
        offers: { yearly: offer() },
      }),
    );
    expect(rows.map((r) => r.key)).toEqual(["cancel"]);
    expect(rows[0].control).toMatchObject({
      text: "We will stop trying the payment. Your access ends now.",
    });
  });

  it("has no rows for a lapsed account", () => {
    expect(keys(input({ periods: [], subscription: null }))).toEqual([]);
  });
});

describe("monthly kept until the season starts", () => {
  const stopsAt = summer("2027-08-01");
  const monthly = (start: string, end: string) =>
    period({ startsAt: summer(start), endsAt: summer(end) });
  const pass = period({
    id: "p2",
    plan: "season",
    seasonYear: 2027,
    orderId: "o2",
    subscriptionId: null,
    startsAt: stopsAt,
    endsAt: at("2028-02-01"),
  });
  const kept = (now: string, start: string, end: string, over = {}) =>
    input({
      now: new Date(now),
      periods: [monthly(start, end), pass],
      subscription: sub({ currentPeriodEnd: summer(end), stopsAt, ...over }),
    });
  const early = kept("2027-05-20T16:00:00.000Z", "2027-05-14", "2027-06-14");

  it("says monthly keeps charging and the pass takes over", () => {
    const state = memberState(early);
    expect(state.kind).toBe("monthly-until-season");
    expect(state.sentence).toBe(
      "You have Beacon Plus. Monthly keeps charging until August 1, 2027, then the season pass you bought takes over. It starts August 1, 2027.",
    );
    expect(state.facts?.[2].value).toBe("$7.99 on June 14, 2027");
    expect(state.resume).toBeNull();
  });

  it("calls the last, shorter month less than the full price", () => {
    const state = memberState(kept("2027-06-20T16:00:00.000Z", "2027-06-14", "2027-07-14"));
    expect(state.facts?.[2].value).toBe("Less than $7.99 on July 14, 2027");
  });

  it("has nothing left to charge or turn back on in the last month", () => {
    const state = memberState(
      kept("2027-07-20T16:00:00.000Z", "2027-07-14", "2027-08-01", { cancelAtPeriodEnd: true }),
    );
    expect(state.kind).toBe("monthly-until-season");
    expect(state.sentence).toContain("Monthly stops August 1, 2027 with nothing more to charge.");
    expect(state.facts?.[2].value).toBe("None");
    expect(state.resume).toBeNull();
  });

  it("draws the remaining monthly charges ahead of the pass, with no gap", () => {
    const { items } = memberTimeline(early);
    expect(items.map((i) => i.type)).toEqual(["window", "window", "window"]);
    expect(items[1].dates).toBe("June 14, 2027 through July 31, 2027");
    expect(items[1].line).toBe(
      "Monthly keeps charging until August 1, 2027. Next charge: $7.99 on June 14, 2027.",
    );
    expect(items[2].line).toBe("Paid. Season pass. It takes over from monthly.");
  });

  it("does not offer the pass again, and says it stays on cancel", () => {
    const rows = memberChanges(early);
    expect(rows.map((r) => r.key)).not.toContain("season-later");
    const cancel = rows.find((r) => r.key === "cancel")?.control;
    expect(cancel?.type === "confirm" && cancel.text).toBe(
      "You will not be charged on June 14, 2027. You keep Beacon Plus through June 13, 2027. You will not have access from June 14, 2027 through July 31, 2027. Your season pass stays and starts August 1, 2027. This does not refund your last payment.",
    );
  });

  const waitingRenewal = { renewsAt: summer("2028-08-01"), amountCents: 4499 };

  it("offers monthly only or both, and names the season pass renewal", () => {
    const rows = memberChanges({ ...early, waitingRenewal });
    expect(rows.map((r) => r.key)).toEqual(["cancel", "season-renewal"]);
    expect(rows[0].control).toMatchObject({
      title: "Cancel monthly renewal?",
      confirmLabel: "Cancel monthly only",
      bothLabel: "Cancel both",
      text: "You have two renewals, monthly and your season pass. If you cancel monthly: You will not be charged on June 14, 2027. You keep Beacon Plus through June 13, 2027. You will not have access from June 14, 2027 through July 31, 2027. Your season pass stays and starts August 1, 2027. This does not refund your last payment. Your season pass still renews August 1, 2028 for $44.99, unless you cancel both.",
    });
    expect(rows[1].sentence).toBe("Your season pass renews August 1, 2028 for $44.99.");
    expect(rows[1].control).toMatchObject({ scope: "season" });
    expect(rows[1].control).toMatchObject({
      text: expect.stringContaining("Your monthly renewal stays on until August 1, 2027."),
    });
  });

  it("says so in words when the amount was not kept", () => {
    const rows = memberChanges({ ...early, waitingRenewal: { ...waitingRenewal, amountCents: null } });
    expect(rows[1].sentence).toBe(
      "Your season pass renews August 1, 2028, and you are charged that day.",
    );
  });

  it("never says nothing more is charged while the pass still renews", () => {
    const canceled = {
      ...kept("2027-05-20T16:00:00.000Z", "2027-05-14", "2027-06-14", {
        status: "canceled",
        cancelReason: "customer",
      }),
    };
    const state = memberState({ ...canceled, waitingRenewal });
    expect(state.kind).toBe("season-renews");
    expect(state.sentence).toBe(
      "You have Beacon Plus through June 13, 2027. Your season pass renews August 1, 2028 for $44.99.",
    );
    expect(state.detail).toBe(
      "You will not have access from June 14, 2027 through July 31, 2027. Your season pass starts August 1, 2027.",
    );
    expect(state.facts?.[2].value).toBe("$44.99 on August 1, 2028");
    expect(keys({ ...canceled, waitingRenewal, canSell: false })).toEqual(["season-renewal"]);
    // In the days between, and once both are off.
    const between = memberState({
      ...canceled,
      waitingRenewal,
      now: new Date("2027-07-01T16:00:00.000Z"),
    });
    expect(between.detail).toBe("Your season pass renews August 1, 2028 for $44.99.");
    expect(memberState(canceled).sentence).toContain("You will not be charged again.");
    expect(keys({ ...canceled, canSell: false })).toEqual([]);
  });

  it("offers the plans when the pass was refunded, with nothing to turn back on", () => {
    const refunded = {
      ...early,
      periods: [
        early.periods[0],
        { ...early.periods[1], revokedAt: summer("2027-05-18"), revokedReason: "refund" as const },
      ],
    };
    const state = memberState(refunded);
    expect(state.sentence).toBe(
      "You have Beacon Plus. Monthly keeps charging until August 1, 2027, then it stops.",
    );
    expect(state.detail).toContain("You no longer have a season pass.");
    expect(state.resume).toBeNull();
    const rows = memberChanges(refunded);
    expect(rows.map((r) => r.key)).toEqual(["plans", "cancel"]);
    expect(rows[0].control).toMatchObject({ href: "/plus" });
  });

  it("sends a monthly member without a pass to the checkout", () => {
    const row = memberChanges(
      input({
        now: new Date("2027-05-20T16:00:00.000Z"),
        periods: [monthly("2027-05-14", "2027-06-14")],
        subscription: sub({ currentPeriodEnd: summer("2027-06-14") }),
      }),
    ).find((r) => r.key === "season-later");
    expect(row?.control).toEqual({
      type: "link",
      label: "Buy the season pass",
      href: "/plus/checkout?plan=season",
    });
  });
});

describe("a payment dispute", () => {
  const held = sub({ cancelAtPeriodEnd: true, held: true });

  it("says the renewal is stopped, without a button to turn it on or a promise", () => {
    const state = memberState(input({ subscription: held, disputeOpen: true }));
    expect(state.resume).toBeNull();
    expect(state.sentence).toBe("You have Beacon Plus through September 30, 2027.");
    expect(state.dispute).toBe(
      "Renewal is stopped while a payment dispute with your bank is open. If it closes before October 1, 2027 and your payment stands, renewal turns back on and we email you.",
    );
  });

  it("offers the plans when PayPal or Venmo is on, and says to pay that way", () => {
    const offers = { yearly: offer(), monthly: offer() };
    const gone = input({
      subscription: sub({ status: "canceled", cancelReason: "admin" }),
      orders: { o1: { method: "paypal", amountCents: 799 } },
      disputeOpen: true,
      manualMethods: "PayPal",
      offers,
    });
    expect(keys(gone)).toEqual(["extend", "yearly"]);
    for (const { sentence } of memberChanges(gone)) expect(sentence).toMatch(/Pay with PayPal\.$/);
    expect(memberState(gone).dispute).toMatch(/You can pay with PayPal now\.$/);
  });

  it("offers only the cancel that keeps it off", () => {
    const offers = { yearly: offer(), season: offer(), monthly: offer() };
    expect(keys(input({ subscription: held, disputeOpen: true, offers }))).toEqual(["cancel"]);
  });

  it("sells nothing that renews when no renewal is left", () => {
    const gone = input({
      subscription: sub({ status: "canceled", cancelReason: "admin" }),
      disputeOpen: true,
      offers: { monthly: offer(), yearly: offer() },
    });
    expect(keys(gone)).toEqual([]);
    expect(memberState(gone).dispute).toContain("cannot start a plan that renews by card or bank");
  });

  it("does not tell a member who stopped it that it comes back", () => {
    const own = input({ subscription: sub({ cancelAtPeriodEnd: true }), disputeOpen: true });
    expect(memberState(own).dispute).not.toContain("turns back on");
    expect(memberState(own).resume).toBeNull();
    expect(keys(own)).toEqual([]);
  });

  const waitingRenewal = { renewsAt: summer("2028-08-01"), amountCents: 4499 };

  it("does not suggest that monthly stopping for a season pass could come back", () => {
    const kept = input({
      subscription: sub({ cancelAtPeriodEnd: true, stopsAt: summer("2027-10-01") }),
      disputeOpen: true,
      manualMethods: "Venmo",
    });
    expect(memberState(kept).dispute).toBe(
      "A payment dispute with your bank is open. You cannot start a plan that renews by card or bank until it is closed. You can pay with Venmo now.",
    );
    // Before its last charge it is still to be stopped, and it can come back.
    const charging = { ...kept, subscription: sub({ stopsAt: summer("2027-12-01") }), waitingRenewal };
    expect(memberState(charging).dispute).toContain("so your monthly renewal is being stopped");
  });

  describe("the charge a new card makes on a declined renewal", () => {
    const CHARGE = "Saving a new payment method charges your overdue renewal right away.";
    const declined = (over: Record<string, unknown> = {}, subscription: Record<string, unknown> = {}) =>
      memberState(
        input({
          subscription: sub({ status: "past_due", currentPeriodEnd: summer("2027-09-12"), ...subscription }),
          graceEnd: new Date(summer("2027-09-19")),
          ...over,
        }),
      );

    it("is said with and without grace days", () => {
      expect(declined().alert).toContain(CHARGE);
      expect(declined({ graceEnd: null }).alert).toBe(
        `We could not charge your payment method for $7.99. ${CHARGE}`,
      );
    });

    it.each([
      ["a lost chargeback has turned cards off", { cardBlocked: true }, {}],
      ["a dispute is open", { disputeOpen: true }, {}],
      ["the account is suspended", { suspended: true }, {}],
      ["the renewal is turned off", {}, { cancelAtPeriodEnd: true }],
      ["the site holds the renewal", {}, { held: true }],
    ])("is never promised when %s", (_name, over, subscription) => {
      expect(declined(over, subscription).alert).not.toContain(CHARGE);
      expect(declined({ ...over, graceEnd: null }, subscription).alert).not.toContain(CHARGE);
    });
  });

  it.each([
    [
      "the renewal is off",
      {},
      { cancelAtPeriodEnd: true },
      "Your payment was declined. Your renewal is off.",
      "Your renewal is off, but this payment can still be tried again, and a new payment method you save can be charged for it. To stop it, cancel your renewal.",
    ],
    [
      "card payments are off",
      { cardBlocked: true },
      {},
      "Your payment was declined. Card payments are off on this account.",
      "We will not charge a new payment method right away, but this payment can still be tried again with it. To stop it, cancel your renewal.",
    ],
  ])("promises neither a charge nor none on a declined renewal when %s", (_name, over, subscription, sentence, why) => {
    const state = memberState(
      input({
        subscription: sub({ status: "past_due", currentPeriodEnd: summer("2027-09-12"), ...subscription }),
        graceEnd: new Date(summer("2027-09-19")),
        ...over,
      }),
    );
    expect(state.sentence).toBe(sentence);
    expect(state.alert).toContain(`We could not charge your payment method for $7.99. ${why}`);
    expect(state.alert).toContain("cancel your renewal");
    expect(state.alert).not.toContain("will not be charged");
    expect(state.alert).not.toContain("We will try again");
  });

  it.each([
    ["the renewal is on", {}, {}],
    ["the renewal is off", {}, { cancelAtPeriodEnd: true }],
    ["cards are blocked", { cardBlocked: true }, {}],
    ["a dispute is open", { disputeOpen: true }, {}],
  ])("says nothing to a suspended member about a payment method when %s", (_name, over, subscription) => {
    const state = memberState(
      input({
        subscription: sub({ status: "past_due", currentPeriodEnd: summer("2027-09-12"), ...subscription }),
        graceEnd: new Date(summer("2027-09-19")),
        suspended: true,
        ...over,
      }),
    );
    const said = [state.sentence, state.alert, state.dispute].join(" ");
    expect(said).not.toMatch(/new payment method|saving|updat/i);
    expect(said).toContain("reply to your order email");
  });

  it("does not ask a member with a declined card to update it", () => {
    const declined = input({
      subscription: sub({ status: "past_due", currentPeriodEnd: summer("2027-09-12") }),
      graceEnd: new Date(summer("2027-09-19")),
    });
    expect(memberState(declined).sentence).toContain("Update your payment method by");
    const state = memberState({ ...declined, disputeOpen: true });
    expect(state.sentence).toBe("Your payment was declined.");
    expect(state.alert).toBe("We could not charge your payment method for $7.99.");
    expect(state.dispute).toBe(
      "A payment dispute with your bank is open, so this renewal is being ended and will not come back. Updating your payment method does not change that.",
    );
  });

  it("names monthly as the one stopped when the season pass renews too", () => {
    const state = memberState(input({ subscription: held, disputeOpen: true, waitingRenewal }));
    expect(state.dispute).toBe(
      "Your monthly renewal is stopped while a payment dispute with your bank is open. If it closes before October 1, 2027 and your payment stands, your monthly renewal turns back on and we email you.",
    );
  });

  it("says nothing about one when none is open", () => {
    expect(memberState(input()).dispute).toBeNull();
  });
});

describe("card payments off after a lost dispute", () => {
  const OFF =
    "Beacon Plus card and bank purchases and renewals are off on this account. To ask about it, reply to your order email or write to michael@ffbeacon.com.";
  const offers = { yearly: offer(), season: offer(), monthly: offer() };

  it("says so in place of the control that turns renewal on", () => {
    const off = input({ subscription: sub({ cancelAtPeriodEnd: true }), cardBlocked: true, offers });
    expect(memberState({ ...off, cardBlocked: false }).resume).not.toBeNull();
    expect(memberState(off).resume).toBeNull();
    expect(memberState(off).dispute).toBe(OFF);
    expect(memberState({ ...off, manualMethods: "PayPal" }).dispute).toBe(OFF);
    expect(keys(off)).toEqual([]);
  });

  it("offers plans only by PayPal or Venmo, and never a card renewal", () => {
    const gone = input({
      subscription: sub({ status: "canceled", cancelReason: "admin" }),
      orders: { o1: { method: "paypal", amountCents: 799 } },
      cardBlocked: true,
      offers: { yearly: offer(), monthly: offer() },
    });
    expect(keys(gone)).toEqual([]);
    expect(memberState(gone).dispute).toBe(OFF);
    const byHand = { ...gone, manualMethods: "PayPal" };
    expect(keys(byHand)).toEqual(["extend", "yearly"]);
    expect(memberState(byHand).dispute).toBe(`${OFF} You can pay with PayPal now.`);
  });

  it("leaves only the cancel of a renewal that still runs, and says it stays on", () => {
    const running = input({ subscription: sub(), cardBlocked: true, offers });
    expect(keys(running)).toEqual(["cancel"]);
    expect(memberState(running).dispute).toBe(
      "New card and bank payments for Beacon Plus are off on this account, and so are plan changes by card or bank. Your current renewal stays on until you cancel it. To ask about it, reply to your order email or write to michael@ffbeacon.com.",
    );
    // A move paid by PayPal is still on the page, and the words leave room for it.
    expect(keys({ ...running, manualMethods: "PayPal or Venmo" })).toContain("yearly");
  });

  it.each([
    ["was declined", { status: "past_due" as const }],
    ["stops for a season pass", { stopsAt: summer("2027-12-01") }],
  ])("does not say a renewal stays on when it %s", (_why, over) => {
    const { dispute } = memberState(input({ subscription: sub(over), cardBlocked: true }));
    expect(dispute).toContain("New card and bank payments for Beacon Plus are off");
    expect(dispute).not.toContain("stays on");
  });

  it("keeps the words of an open dispute while that is stopping a renewal", () => {
    const both = input({
      subscription: sub({ cancelAtPeriodEnd: true, held: true }),
      cardBlocked: true,
      disputeOpen: true,
    });
    expect(memberState(both).dispute).toContain("Renewal is stopped while a payment dispute");
  });
});
