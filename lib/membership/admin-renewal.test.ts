/** The admin's renewal switch when a season pass renewal waits beside monthly. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "./test-db";

const stripe = vi.hoisted(() => ({
  cancelSubscriptionAtPeriodEnd: vi.fn(),
  cancelSubscriptionNow: vi.fn(),
  resumeSubscription: vi.fn(),
  changeRenewalPlan: vi.fn(),
  cancelRenewal: vi.fn(),
}));
vi.mock("./stripe", () => stripe);

import { removeAccess, setMemberRenewal } from "./admin";

const change = { userId: "u", adminId: "a", note: "asked" };
const STILL_ON =
  "The season pass renewal is still on: $44.99 will be charged on August 1, 2099.";

function seed(monthly: Record<string, unknown> | null = {}) {
  return fakeDb({
    membership_subscriptions: monthly
      ? [
          {
            id: "s",
            user_id: "u",
            plan: "monthly",
            status: "active",
            cancel_at_period_end: false,
            origin_order_id: "m",
            metadata: { cancel_at: Date.parse("2098-08-01T04:00:00Z") / 1000 },
            ...monthly,
          },
        ]
      : [],
    membership_periods: [
      { id: "pm", user_id: "u", plan: "monthly", order_id: "m", starts_at: "2020-01-01T00:00:00Z", ends_at: "2098-01-01T00:00:00Z", revoked_at: null },
      { id: "ps", user_id: "u", plan: "season", order_id: "o", starts_at: "2098-08-01T04:00:00Z", ends_at: "2099-02-01T05:00:00Z", revoked_at: null },
    ],
    membership_events: [],
    coupons: [],
    orders: [
      {
        id: "o",
        user_id: "u",
        payment_status: "paid",
        payment_method: "stripe",
        paid_at: "2027-01-01T00:00:00Z",
        livemode: null,
        subscription_id: null,
        context: {
          kind: "membership",
          plan: "season",
          autoRenew: true,
          renewsAt: "2099-08-01T04:00:00.000Z",
          renewalCents: 4499,
          monthlyEnding: { choice: "until-season", subscriptionId: "s", stopsAt: null, text: "" },
        },
      },
    ],
  });
}
const passOn = (db: ReturnType<typeof seed>) =>
  (db.tables.orders[0].context as { autoRenew: boolean }).autoRenew;

beforeEach(() => {
  vi.clearAllMocks();
  for (const fn of Object.values(stripe)) fn.mockResolvedValue(true);
});

describe("setMemberRenewal", () => {
  it("turns monthly off alone, and says the season pass still renews", async () => {
    const db = seed();
    expect(await setMemberRenewal(db.client, change, false)).toEqual({
      ok: true,
      message: `Monthly renewal turned off. ${STILL_ON}`,
    });
    expect(stripe.cancelSubscriptionAtPeriodEnd).toHaveBeenCalledTimes(1);
    expect(passOn(db)).toBe(true);
  });

  it("turns both off, or the season pass's alone", async () => {
    const both = seed();
    expect(await setMemberRenewal(both.client, change, false, "both")).toMatchObject({
      ok: true,
      message: "Monthly and season pass renewals turned off.",
    });
    expect(passOn(both)).toBe(false);

    stripe.cancelSubscriptionAtPeriodEnd.mockClear();
    const later = seed(null);
    expect(await setMemberRenewal(later.client, change, false)).toMatchObject({
      ok: false,
      error: `Monthly has already stopped. ${STILL_ON}`,
    });
    expect(await setMemberRenewal(later.client, change, false, "season")).toMatchObject({ ok: true });
    expect(passOn(later)).toBe(false);
    expect(stripe.cancelSubscriptionAtPeriodEnd).not.toHaveBeenCalled();
    expect(later.tables.membership_events.map((e) => e.kind)).toEqual([
      "season_renewal_stopped",
      "admin_renewal_change",
    ]);
  });

  it("changes nothing when Stripe refuses, and never restarts a stopped monthly", async () => {
    const db = seed();
    stripe.cancelSubscriptionAtPeriodEnd.mockResolvedValue(false);
    expect(await setMemberRenewal(db.client, change, false, "both")).toMatchObject({ ok: false });
    expect(passOn(db)).toBe(true);
    expect(await setMemberRenewal(db.client, change, true)).toMatchObject({
      ok: false,
      error: expect.stringContaining("cannot be turned back on"),
    });
    expect(stripe.resumeSubscription).not.toHaveBeenCalled();
  });
});

describe("removeAccess", () => {
  it("says the season pass renewal is still on when monthly alone is removed", async () => {
    const db = seed();
    const result = await removeAccess(db.client, change, "pm");
    expect(result).toMatchObject({ ok: true, message: expect.stringContaining(STILL_ON) });
    const all = await removeAccess(seed().client, change, "all");
    expect(all).toMatchObject({ ok: true, message: expect.not.stringContaining("still on") });
  });
});
