/** What a reopen check says about the monthly renewal its buyer chose to end. */

import { beforeEach, expect, it, vi } from "vitest";
import type { Order } from "@/lib/commerce/types";
import { bustMemo } from "@/lib/memo-ttl";
import { fakeDb } from "./test-db";
import type { MembershipContext } from "./types";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin-auth", () => ({ getIsAdmin: async () => false }));

const { checkMembershipReopen } = await import("./reopen");
const { MEMBERSHIP_SETTINGS_MEMO_KEY } = await import("./settings");

beforeEach(() => bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY));

it("reopens an expired monthly order beside a held pass only on the terms agreed to", async () => {
  const STARTS = "2027-08-01T04:00:00.000Z";
  const { client } = fakeDb({
    membership_settings: [{ id: "global", settings: { sales: { enabled: true } } }],
    products: [
      {
        id: "monthly",
        slug: "beacon-plus-monthly",
        family: "beacon-plus",
        intake_form: "membership",
        membership_plan: "monthly",
        price_cents: 799,
        features: [],
        placements: [],
        is_active: true,
      },
    ],
    membership_periods: [
      {
        id: "pass",
        user_id: "u",
        plan: "season",
        season_year: 2027,
        starts_at: STARTS,
        ends_at: "2028-02-01T05:00:00.000Z",
        order_id: "pass-order",
        source: "order",
        revoked_at: null,
      },
    ],
    orders: [{ id: "pass-order", amount_cents: 4499 }],
    membership_subscriptions: [],
  });
  const reopen = (sentence: string, now: string) => {
    const context = {
      kind: "membership",
      plan: "monthly",
      autoRenew: true,
      reviewAddOnCents: 0,
      seasonStop: { seasonStartsAt: STARTS, stopsAt: STARTS, charges: [] },
      renewalConsent: { sentence },
    } as unknown as MembershipContext;
    const order = {
      id: "o",
      product_id: "monthly",
      amount_cents: 799,
      list_price_cents: 799,
      payment_status: "expired",
      coupon_id: null,
      created_at: "2027-05-10T16:00:00Z",
      context,
    } as unknown as Order;
    return checkMembershipReopen(client, order, context, "u", new Date(now));
  };
  const agreed =
    "I agree that $7.99 will be charged to my payment method on June 10, 2027, and that a smaller amount will be charged to my payment method on July 10, 2027 for the days before the season. Monthly stops on August 1, 2027 and is not charged after that. My season pass starts on August 1, 2027.";
  expect(await reopen(agreed, "2027-05-10T20:00:00Z")).toMatchObject({
    ok: true,
    rewrite: {
      context: {
        autoRenew: true,
        seasonStop: { seasonStartsAt: STARTS, stopsAt: STARTS, charges: [{ amountCents: 799 }, { partial: true }] },
      },
    },
  });
  // Two days later the charges fall on other dates.
  expect(await reopen(agreed, "2027-05-12T20:00:00Z")).toMatchObject({
    ok: false,
    message: expect.stringContaining("The renewal terms have changed"),
  });
});

it("returns what monthly still charges for an order inside its payment window", async () => {
  const context = {
    kind: "membership",
    plan: "season",
    autoRenew: true,
    reviewAddOnCents: 0,
    monthlyEnding: { choice: "month-end", subscriptionId: "s", stopsAt: null, text: "By card." },
  } as unknown as MembershipContext;
  const order = {
    id: "o",
    product_id: "season",
    amount_cents: 4499,
    list_price_cents: 4499,
    payment_status: "unpaid",
    coupon_id: null,
    created_at: "2027-04-10T16:00:00Z",
    context,
  } as unknown as Order;
  const { client } = fakeDb({
    membership_settings: [{ id: "global", settings: { sales: { enabled: true } } }],
    products: [
      {
        id: "season",
        slug: "beacon-plus-season",
        family: "beacon-plus",
        intake_form: "membership",
        membership_plan: "season",
        price_cents: 4499,
        features: [],
        placements: [],
        is_active: true,
      },
    ],
    membership_periods: [],
    membership_subscriptions: [
      {
        id: "s",
        user_id: "u",
        plan: "monthly",
        status: "active",
        cancel_at_period_end: false,
        current_period_end: "2027-04-20T16:00:00Z",
        renewal_amount_cents: 799,
      },
    ],
  });
  const check = await checkMembershipReopen(client, order, context, "u", new Date("2027-04-10T18:00:00Z"));
  expect(check).toMatchObject({
    ok: true,
    rewrite: null,
    monthly: { subscriptionId: "s", charges: [{ at: "2027-04-20T16:00:00.000Z" }, {}, {}, {}] },
  });
});
