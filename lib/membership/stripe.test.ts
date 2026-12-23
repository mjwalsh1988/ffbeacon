/** Customers, products and the life of a renewal, with Stripe answered by a mock. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildSessionBody } from "@/lib/commerce/stripe";
import type { Order } from "@/lib/commerce/types";
import { bustMemo } from "@/lib/memo-ttl";
import { revokePeriodForOrder } from "./grants";
import { startRenewalForOrder } from "./renewal-start";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "./settings";
import {
  cancelSubscriptionAtPeriodEnd,
  cancelSubscriptionNow,
  changeRenewalPlan,
  createSubscriptionForOrder,
  ensureStripeCustomer,
  ensureStripeProduct,
  resumeSubscription,
  type SubscriptionRow,
} from "./stripe";
import { fakeDb } from "./test-db";
import type { MembershipContext, MembershipPlan } from "./types";

const NOW = "2027-04-10T16:00:00.000Z";
const NEXT_YEAR = "2028-04-10T16:00:00.000Z";
const unix = (iso: string) => Math.floor(Date.parse(iso) / 1000);

type Reply = [status: number, body: unknown];
type Call = { method: string; path: string; form: Record<string, string>; key?: string };

let calls: Call[];
/** Replies by "METHOD /path", used once each before the defaults. */
let queued: Record<string, Reply[]>;
let onCall: (call: Call) => void;

function defaults(method: string, path: string, form: Record<string, string>): Reply {
  if (path.startsWith("/payment_intents/")) {
    return [200, { status: "succeeded", customer: "cus_1", payment_method: "pm_1" }];
  }
  if (method === "GET" && path.startsWith("/subscriptions?")) return [200, { data: [] }];
  if (path.startsWith("/subscriptions")) {
    return [
      200,
      {
        id: "sub_1",
        status: "trialing",
        cancel_at_period_end: false,
        trial_end: form.trial_end ? Number(form.trial_end) : null,
        metadata: {},
        items: { data: [{ id: "si_1" }] },
      },
    ];
  }
  if (path === "/customers") return [200, { id: "cus_new" }];
  return [200, { id: "ok" }];
}

const realKey = process.env.STRIPE_SECRET_KEY;

beforeEach(() => {
  process.env.STRIPE_SECRET_KEY = "sk_test_abc123";
  calls = [];
  queued = {};
  onCall = () => {};
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const call: Call = {
      method: init.method ?? "GET",
      path: url.replace("https://api.stripe.com/v1", ""),
      form: Object.fromEntries(new URLSearchParams((init.body as string) ?? "")),
      key: (init.headers as Record<string, string>)["Idempotency-Key"],
    };
    calls.push(call);
    onCall(call);
    const reply =
      queued[`${call.method} ${call.path}`]?.shift() ??
      defaults(call.method, call.path, call.form);
    return new Response(JSON.stringify(reply[1]), { status: reply[0] });
  });
});

afterEach(() => {
  process.env.STRIPE_SECRET_KEY = realKey;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function context(over: Partial<MembershipContext> = {}): MembershipContext {
  return {
    kind: "membership",
    plan: "yearly",
    renewal: false,
    autoRenew: true,
    upgradeFromPlan: null,
    replacesPeriodIds: [],
    renewsAt: NEXT_YEAR,
    ...over,
  } as MembershipContext;
}

function order(over: Partial<MembershipContext> = {}, fields: Record<string, unknown> = {}): Order {
  return {
    id: "order-1",
    order_number: "FFB-100001",
    user_id: "u",
    payment_status: "paid",
    payment_method: "stripe",
    paid_at: NOW,
    amount_cents: 8999,
    coupon_id: null,
    subscription_id: null,
    stripe_payment_intent_id: "pi_1",
    product_snapshot: { slug: "beacon-plus-yearly", name: "Beacon Plus Yearly" },
    context: context(over),
    ...fields,
  } as unknown as Order;
}

const PRODUCTS = [
  { id: "p-m", membership_plan: "monthly", price_cents: 799 },
  { id: "p-s", membership_plan: "season", price_cents: 4499 },
  { id: "p-y", membership_plan: "yearly", price_cents: 8999 },
];

type Rows = Record<string, unknown>[];

function db(o: Order = order(), more: Record<string, Rows> = {}) {
  return fakeDb({
    orders: [o as unknown as Record<string, unknown>],
    products: PRODUCTS,
    coupons: [],
    membership_periods: [{ id: "period-1", user_id: "u", order_id: o.id, revoked_at: null }],
    membership_subscriptions: [],
    membership_events: [],
    stripe_customers: [],
    ...more,
  });
}

type Db = ReturnType<typeof db>;

const subs = (d: Db) => d.tables.membership_subscriptions as unknown as SubscriptionRow[];
const kinds = (d: Db) => d.tables.membership_events.map((e) => e.kind);
const posts = (path: string) => calls.filter((c) => c.method === "POST" && c.path === path);
const deletes = () => calls.filter((c) => c.method === "DELETE").map((c) => c.path);

function row(over: Partial<SubscriptionRow> = {}): SubscriptionRow {
  return {
    id: "row-1",
    user_id: "u",
    plan: "yearly",
    status: "active",
    cancel_at_period_end: false,
    current_period_end: NEXT_YEAR,
    coupon_id: null,
    stripe_subscription_id: "sub_old",
    stripe_customer_id: "cus_1",
    origin_order_id: "order-0",
    ...over,
  } as SubscriptionRow;
}

describe("ensureStripeCustomer", () => {
  it("returns the stored customer without asking Stripe", async () => {
    const d = db(order(), {
      stripe_customers: [{ user_id: "u", livemode: false, stripe_customer_id: "cus_known" }],
    });
    expect(await ensureStripeCustomer(d.client, "u", "a@example.com")).toBe("cus_known");
    expect(calls).toHaveLength(0);
  });

  it("creates and stores one, in the key's mode", async () => {
    const d = db();
    expect(await ensureStripeCustomer(d.client, "u", "a@example.com")).toBe("cus_new");
    expect(calls[0].form).toMatchObject({ email: "a@example.com", "metadata[user_id]": "u" });
    expect(d.tables.stripe_customers[0]).toMatchObject({ user_id: "u", livemode: false });
  });

  it("reads the winner of a race", async () => {
    const d = db();
    onCall = () => {
      d.tables.stripe_customers.push({
        user_id: "u",
        livemode: false,
        stripe_customer_id: "cus_first",
      });
    };
    expect(await ensureStripeCustomer(d.client, "u", null)).toBe("cus_first");
  });
});

describe("ensureStripeProduct", () => {
  it("leaves an existing product alone", async () => {
    expect(await ensureStripeProduct("monthly")).toBe("ffbeacon_beacon_plus_monthly");
    expect(calls).toHaveLength(1);
  });

  it("creates a missing one under its fixed id", async () => {
    queued["GET /products/ffbeacon_beacon_plus_season"] = [[404, {}]];
    await ensureStripeProduct("season");
    expect(posts("/products")[0].form.id).toBe("ffbeacon_beacon_plus_season");
  });

  it("accepts one created by another request", async () => {
    queued["GET /products/ffbeacon_beacon_plus_yearly"] = [[404, {}]];
    queued["POST /products"] = [[400, {}]];
    expect(await ensureStripeProduct("yearly")).toBe("ffbeacon_beacon_plus_yearly");
  });
});

describe("the checkout session", () => {
  const body = (o: Order, customer: string | null) =>
    buildSessionBody(o, "a@example.com", 1, customer) as Record<string, unknown> & {
      payment_intent_data: Record<string, unknown>;
    };

  it("saves the card on the customer for a renewing membership", () => {
    const b = body(order(), "cus_1");
    expect(b.customer).toBe("cus_1");
    expect(b).not.toHaveProperty("customer_email");
    expect(b.payment_intent_data.setup_future_usage).toBe("off_session");
    expect(b.mode).toBe("payment");
    expect((b.metadata as { product: string }).product).toBe("ffbeacon_order");
  });

  it.each([
    ["a membership that does not renew", order({ autoRenew: false })],
    ["a review order", { ...order(), context: { teamName: "Owls" } } as unknown as Order],
  ])("sends only the email for %s", (_name, o) => {
    const b = body(o, null);
    expect(b.customer_email).toBe("a@example.com");
    expect(b).not.toHaveProperty("customer");
    expect(b.payment_intent_data).not.toHaveProperty("setup_future_usage");
  });
});

describe("createSubscriptionForOrder", () => {
  it.each([
    ["monthly", "month", "2027-05-10T16:00:00.000Z", "799"],
    ["yearly", "year", NEXT_YEAR, "8999"],
    ["season", "year", "2028-08-01T04:00:00.000Z", "4499"],
  ])("creates a %s renewal that first charges on the renewal date", async (p, every, at, cents) => {
    const plan = p as MembershipPlan;
    const d = db(order({ plan, renewsAt: at }));
    expect(await createSubscriptionForOrder(d.client, order())).toBe("created");

    const [sent] = posts("/subscriptions");
    expect(sent.form).toMatchObject({
      customer: "cus_1",
      default_payment_method: "pm_1",
      trial_end: String(unix(at)),
      proration_behavior: "none",
      "items[0][price_data][currency]": "usd",
      "items[0][price_data][product]": `ffbeacon_beacon_plus_${plan}`,
      "items[0][price_data][recurring][interval]": every,
      "items[0][price_data][unit_amount]": cents,
      "metadata[product]": "ffbeacon_membership",
      "metadata[origin_order_id]": "order-1",
    });
    expect(sent.key).toContain("order-1");
    expect(subs(d)[0]).toMatchObject({
      status: "active",
      plan,
      stripe_subscription_id: "sub_1",
      livemode: false,
      current_period_end: at,
      renewal_amount_cents: Number(cents),
    });
    expect(d.tables.orders[0].subscription_id).toBe(subs(d)[0].id);
    expect(d.tables.membership_periods[0].subscription_id).toBe(subs(d)[0].id);
  });

  it.each([
    ["recurring", 7199, "SAVE20"],
    ["first", 8999, null],
  ])("prices a %s coupon", async (appliesTo, cents, code) => {
    const d = db(order({}, { coupon_id: "c" }), {
      coupons: [{ id: "c", code: "SAVE20", kind: "percent", percent_off: 20, applies_to: appliesTo }],
    });
    await createSubscriptionForOrder(d.client, order());
    expect(subs(d)[0]).toMatchObject({
      renewal_list_cents: 8999,
      renewal_amount_cents: cents,
      coupon_code: code,
    });
  });

  it("does nothing the second time", async () => {
    const d = db();
    await createSubscriptionForOrder(d.client, order());
    expect(await createSubscriptionForOrder(d.client, order())).toBe("existing");
    expect(posts("/subscriptions")).toHaveLength(1);
    expect(subs(d)).toHaveLength(1);
  });

  it("says once that an order with no payment has no card", async () => {
    const d = db(order({}, { stripe_payment_intent_id: null }));
    expect(await createSubscriptionForOrder(d.client, order())).toBe("no-card");
    expect(await createSubscriptionForOrder(d.client, order())).toBe("no-card");
    expect(kinds(d)).toEqual(["renewal_no_card"]);
    expect(subs(d)).toHaveLength(0);
  });

  it("does not create one for a date already past", async () => {
    const d = db(order({ renewsAt: "2027-04-01T00:00:00.000Z" }));
    expect(await createSubscriptionForOrder(d.client, order())).toBe("past-renewal");
    expect(kinds(d)).toEqual(["renewal_date_passed"]);
    expect(posts("/subscriptions")).toHaveLength(0);
  });

  it("finishes the pending row after a Stripe failure", async () => {
    const d = db();
    queued["POST /subscriptions"] = [[500, {}]];
    await expect(createSubscriptionForOrder(d.client, order())).rejects.toThrow();
    expect(subs(d)).toEqual([expect.objectContaining({ status: "pending" })]);
    expect(await createSubscriptionForOrder(d.client, order())).toBe("created");
    expect(subs(d)).toEqual([expect.objectContaining({ status: "active" })]);
  });

  it("adopts a subscription Stripe made but the row never recorded", async () => {
    const d = db(order(), {
      membership_subscriptions: [
        row({ status: "pending", stripe_subscription_id: null, origin_order_id: "order-1" }),
      ] as unknown as Rows,
    });
    queued["GET /subscriptions?customer=cus_1&status=all&limit=100"] = [
      [
        200,
        {
          data: [
            {
              id: "sub_lost",
              status: "trialing",
              trial_end: unix(NEXT_YEAR),
              metadata: { origin_order_id: "order-1" },
            },
          ],
        },
      ],
    ];
    expect(await createSubscriptionForOrder(d.client, order())).toBe("created");
    expect(posts("/subscriptions")).toHaveLength(0);
    expect(subs(d)[0].stripe_subscription_id).toBe("sub_lost");
  });

  it("waits for the period", async () => {
    const d = db(order(), { membership_periods: [] });
    await expect(createSubscriptionForOrder(d.client, order())).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });

  it("cancels the old renewal before writing the new one on an upgrade", async () => {
    const d = db(order({ upgradeFromPlan: "monthly" }), {
      membership_subscriptions: [row({ plan: "monthly" })] as unknown as Rows,
    });
    let rowsAtCancel = 0;
    onCall = (call) => {
      if (call.method === "DELETE") rowsAtCancel = subs(d).length;
    };
    expect(await createSubscriptionForOrder(d.client, order())).toBe("created");
    expect(deletes()).toEqual(["/subscriptions/sub_old"]);
    expect(rowsAtCancel).toBe(1);
    expect(subs(d)[0]).toMatchObject({ status: "canceled", cancel_reason: "upgrade" });
    expect(subs(d)[1]).toMatchObject({ status: "active", plan: "yearly" });
  });

  it("leaves a later purchase's renewal alone", async () => {
    const d = db(order(), { membership_subscriptions: [row()] as unknown as Rows });
    d.tables.orders.push({ id: "order-0", paid_at: "2027-04-11T00:00:00.000Z" });
    expect(await createSubscriptionForOrder(d.client, order())).toBe("superseded");
    expect(deletes()).toEqual([]);
  });

  it("cancels the old renewal when an upgrade is paid without a card", async () => {
    const paypal = order({ upgradeFromPlan: "monthly" }, { payment_method: "paypal" });
    const d = db(paypal, { membership_subscriptions: [row({ plan: "monthly" })] as unknown as Rows });
    expect(await startRenewalForOrder(d.client, paypal)).toBe("not-needed");
    expect(subs(d)[0].status).toBe("canceled");
  });
});

describe("ending a renewal", () => {
  const seeded = (over: Partial<SubscriptionRow> = {}) =>
    db(order(), { membership_subscriptions: [row(over)] as unknown as Rows });

  it("cancels on a refund", async () => {
    const d = seeded({ origin_order_id: "order-1" });
    await revokePeriodForOrder(d.client, "order-1", "refund", NOW);
    expect(deletes()).toEqual(["/subscriptions/sub_old"]);
    expect(subs(d)[0]).toMatchObject({ status: "canceled", cancel_reason: "refund" });
  });

  it("turns renewal off and back on", async () => {
    const d = seeded();
    expect(await cancelSubscriptionAtPeriodEnd(d.client, subs(d)[0])).toBe(true);
    expect(calls[0].form).toEqual({ cancel_at_period_end: "true" });
    expect(subs(d)[0]).toMatchObject({ cancel_at_period_end: true, cancel_requested_at: NOW });
    expect(await resumeSubscription(d.client, subs(d)[0])).toBe(true);
    expect(subs(d)[0]).toMatchObject({ cancel_at_period_end: false, cancel_requested_at: null });
    expect(kinds(d)).toEqual(["renewal_turned_off", "renewal_turned_on"]);
  });

  it.each([200, 404])("cancels now when Stripe answers %i", async (status) => {
    const d = seeded();
    queued["DELETE /subscriptions/sub_old"] = [[status, {}]];
    expect(await cancelSubscriptionNow(d.client, subs(d)[0], "admin")).toBe(true);
    expect(subs(d)[0]).toMatchObject({ status: "canceled", canceled_at: NOW });
  });

  it("keeps the row when Stripe fails", async () => {
    const d = seeded();
    queued["DELETE /subscriptions/sub_old"] = [[500, {}]];
    expect(await cancelSubscriptionNow(d.client, subs(d)[0], "admin")).toBe(false);
    expect(subs(d)[0].status).toBe("active");
  });
});

describe("changeRenewalPlan", () => {
  it.each([
    ["monthly", NEXT_YEAR, "799", "month"],
    ["season", "2028-08-01T04:00:00.000Z", "4499", "year"],
  ])("moves down to %s from the right date", async (p, at, cents, every) => {
    const plan = p as MembershipPlan;
    const d = db(order(), { membership_subscriptions: [row()] as unknown as Rows });
    expect(await changeRenewalPlan(d.client, subs(d)[0], plan)).toEqual({ ok: true });
    expect(posts("/subscriptions/sub_old")[0].form).toMatchObject({
      "items[0][id]": "si_1",
      "items[0][price_data][unit_amount]": cents,
      "items[0][price_data][recurring][interval]": every,
      proration_behavior: "none",
      trial_end: String(unix(at)),
    });
    expect(subs(d)[0]).toMatchObject({
      plan,
      current_period_end: at,
      renewal_amount_cents: Number(cents),
    });
  });

  it("refuses to move up", async () => {
    const d = db(order(), {
      membership_subscriptions: [row({ plan: "monthly" })] as unknown as Rows,
    });
    expect(await changeRenewalPlan(d.client, subs(d)[0], "yearly")).toEqual({
      ok: false,
      reason: "not-lower",
    });
    expect(calls).toHaveLength(0);
  });
});
