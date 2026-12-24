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
