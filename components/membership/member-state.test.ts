import { describe, expect, it } from "vitest";
import { mergeMembershipSettings } from "@/lib/membership/default-settings";
import type { MembershipPeriod } from "@/lib/membership/types";
import {
  memberChanges,
  memberState,
  memberTimeline,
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
      "Card",
    ]);
  });

  it("offers to turn a canceled renewal back on", () => {
    const state = memberState(input({ subscription: sub({ cancelAtPeriodEnd: true }) }));
    expect(state.kind).toBe("canceled");
    expect(state.sentence).toContain("through September 30, 2027. You will not be charged again.");
    expect(state.resume?.sentence).toBe("Renews October 1, 2027 for $7.99 if you do.");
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
    expect(state.alert).toContain("before September 19, 2027");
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
    expect(state.detail).toBe("Your current access runs through September 30, 2027.");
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

  it("tells a monthly member to come back for the pass outside the season", () => {
    const row = memberChanges(
      input({
        now: new Date("2028-03-15T12:00:00Z"),
        periods: [period({ startsAt: at("2028-03-01"), endsAt: summer("2028-04-01") })],
        subscription: sub({ currentPeriodEnd: summer("2028-04-01") }),
        offers: { season: offer() },
      }),
    ).find((r) => r.key === "season-later");
    expect(row?.control).toBeNull();
    expect(row?.sentence).toContain("The next pass starts August 1, 2028.");
  });
});

describe("memberChanges", () => {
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
          period({ plan: "yearly", startsAt: summer("2027-09-01"), endsAt: summer("2028-09-01") }),
        ],
        subscription: sub({ plan: "yearly", currentPeriodEnd: at("2028-03-01") }),
      }),
    );
    expect(rows.map((r) => r.key)).toEqual(["switch-season", "switch-monthly", "cancel"]);
    expect(rows[0].sentence).toContain("from March 1, 2028 through July 31, 2028");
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
      text: "We will stop trying your card. Your access ends now.",
    });
  });

  it("has no rows for a lapsed account", () => {
    expect(keys(input({ periods: [], subscription: null }))).toEqual([]);
  });
});
