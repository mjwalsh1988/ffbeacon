/** Customers, products and the life of a renewal, with Stripe answered by a mock. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildSessionBody } from "@/lib/commerce/stripe";
import { DEFAULT_COMMERCE_SETTINGS } from "@/lib/commerce/default-settings";
import { sendEmail } from "@/lib/email/send";
import type { Order } from "@/lib/commerce/types";
import { bustMemo } from "@/lib/memo-ttl";
import { revokePeriodForOrder } from "./grants";
import { startRenewalForOrder } from "./renewal-start";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "./settings";
import {
  cancelRenewal,
  cancelRenewalForOrder,
  cancelSubscriptionAtPeriodEnd,
  cancelSubscriptionNow,
  changeRenewalPlan,
  createSubscriptionForOrder,
  ensureStripeCustomer,
  applyNewCard,
  ensureStripeProduct,
  followCustomerDefaultCard,
  restoreRenewalPlan,
  resumeRenewal,
  resumeSubscription,
  type SubscriptionRow,
} from "./stripe";
import { handleRenewalEvent } from "./renewals";
import { fakeDb } from "./test-db";
import type { MembershipContext, MembershipPlan } from "./types";

vi.mock("@/lib/email/send", () => ({ sendEmail: vi.fn(async () => ({ ok: true })) }));
const suspended = vi.hoisted(() => ({ is: false, fails: false }));
vi.mock("@/lib/account-tracking/suspension", () => ({
  readAccountSuspended: async () => {
    if (suspended.fails) throw new Error("suspension list answered 503");
    return suspended.is;
  },
}));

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
  if (path.startsWith("/invoices?")) return [200, { data: [] }];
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
  vi.mocked(sendEmail).mockClear();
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

/** Stripe does the matching request but its answer never arrives. */
const timesOut = (method: string, path: string) => {
  onCall = (call) => {
    if (call.method === method && call.path === path) throw new Error("timed out");
  };
};

/** What an order's context says once its renewal is given up. */
const noRenewal = { autoRenew: false, renewsAt: null, renewalCents: null };
const failedCancels = (d: Db) =>
  d.tables.membership_events.filter((e) => e.kind === "subscription_cancel_failed");
const INVOICES = "GET /invoices?subscription=sub_old&limit=20";
const cycle = (status: string, over: Record<string, unknown> = {}) => ({
  id: "in_1",
  status,
  billing_reason: "subscription_cycle",
  created: unix(NOW) - 600,
  ...over,
});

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
    livemode: false,
    ...over,
  } as SubscriptionRow;
}

describe("ensureStripeCustomer", () => {
  const KNOWN = "/customers/cus_known";
  const known = () =>
    db(order(), {
      stripe_customers: [{ user_id: "u", livemode: false, stripe_customer_id: "cus_known" }],
    });

  it.each([
    ["the same email", "a@example.com", [200, { id: "cus_known", email: "A@example.com" }]],
    ["no email of ours", null, [200, { id: "cus_known", email: "a@example.com" }]],
    ["no answer from Stripe", "a@example.com", [500, {}]],
  ])("keeps the stored customer with %s", async (_name, email, reply) => {
    const d = known();
    queued[`GET ${KNOWN}`] = [reply as Reply];
    expect(await ensureStripeCustomer(d.client, "u", email)).toBe("cus_known");
    expect(calls).toHaveLength(1);
  });

  it("sends a changed email to Stripe", async () => {
    const d = known();
    queued[`GET ${KNOWN}`] = [[200, { id: "cus_known", email: "old@example.com" }]];
    expect(await ensureStripeCustomer(d.client, "u", "new@example.com")).toBe("cus_known");
    expect(posts(KNOWN).map((c) => c.form)).toEqual([{ email: "new@example.com" }]);
  });

  it.each([
    ["missing", [404, {}]],
    ["deleted", [200, { id: "cus_known", deleted: true }]],
  ])("replaces a stored customer that is %s", async (_name, reply) => {
    const d = known();
    queued[`GET ${KNOWN}`] = [reply as Reply];
    expect(await ensureStripeCustomer(d.client, "u", "a@example.com")).toBe("cus_new");
    expect(d.tables.stripe_customers).toEqual([
      { user_id: "u", livemode: false, stripe_customer_id: "cus_new" },
    ]);
    // Not the first customer's key, which Stripe would answer with that customer.
    expect(posts("/customers")[0].key).toMatch(/^customer:u:[0-9a-f]{64}:cus_known$/);
  });

  it("creates and stores one, in the key's mode", async () => {
    const d = db();
    expect(await ensureStripeCustomer(d.client, "u", "a@example.com")).toBe("cus_new");
    expect(calls[0].form).toMatchObject({ email: "a@example.com", "metadata[user_id]": "u" });
    expect(d.tables.stripe_customers[0]).toMatchObject({ user_id: "u", livemode: false });
    // The key is the same for a retry and holds no address.
    expect(calls[0].key).toMatch(/^customer:u:[0-9a-f]{64}$/);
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
    expect(d.tables.orders[0].context).toMatchObject(noRenewal);
    expect(await createSubscriptionForOrder(d.client, order())).toBe("not-needed");
    expect(kinds(d)).toEqual(["renewal_no_card"]);
    expect(subs(d)).toHaveLength(0);
  });

  it("does not create one for a date already past", async () => {
    const d = db(order({ renewsAt: "2027-04-01T00:00:00.000Z" }));
    expect(await createSubscriptionForOrder(d.client, order())).toBe("past-renewal");
    expect(kinds(d)).toEqual(["renewal_date_passed"]);
    expect(d.tables.orders[0].context).toMatchObject(noRenewal);
    expect(posts("/subscriptions")).toHaveLength(0);
  });

  it("does not create one after a lost chargeback, unless the admin allowed it", async () => {
    const lost = {
      id: "old",
      user_id: "u",
      livemode: false,
      dispute_id: "dp_1",
      dispute_status: "lost",
      context: { kind: "membership" },
    };
    const d = db();
    d.tables.orders.push(lost);
    expect(await createSubscriptionForOrder(d.client, order())).toBe("card-blocked");
    expect(kinds(d)).toEqual(["renewal_card_blocked"]);
    expect(d.tables.orders[0].context).toMatchObject(noRenewal);
    expect(posts("/subscriptions")).toHaveLength(0);

    const allowed = db(order(), {
      membership_events: [
        { user_id: "u", kind: "card_block_lifted", data: { disputes: ["dp_1"] } },
      ],
    });
    allowed.tables.orders.push(lost);
    expect(await createSubscriptionForOrder(allowed.client, order())).toBe("created");
  });

  // Stripe refuses a trial end more than 730 days ahead, so the hourly run would
  // ask again for ever. NOW plus 731 days is April 10, 2029.
  it("does not create one for a date further ahead than Stripe accepts", async () => {
    const d = db(order({ renewsAt: "2029-04-10T16:00:00.000Z" }));
    expect(await createSubscriptionForOrder(d.client, order())).toBe("too-far");
    expect(kinds(d)).toEqual(["renewal_too_far"]);
    expect(d.tables.orders[0].context).toMatchObject(noRenewal);
    expect(posts("/subscriptions")).toHaveLength(0);
    expect(subs(d)).toHaveLength(0);
    expect(await createSubscriptionForOrder(d.client, order())).toBe("not-needed");
    expect(kinds(d)).toEqual(["renewal_too_far"]);
  });

  it("creates one for a date 729 days ahead, the furthest it sells", async () => {
    const at = "2029-04-08T16:00:00.000Z";
    const d = db(order({ renewsAt: at }));
    expect(await createSubscriptionForOrder(d.client, order())).toBe("created");
    expect(posts("/subscriptions")[0].form.trial_end).toBe(String(unix(at)));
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
    expect(kinds(d)).toEqual(["renewal_superseded"]);
    expect(d.tables.orders[0].context).toMatchObject(noRenewal);
  });

  it("cancels the old renewal when an upgrade is paid without a card", async () => {
    const paypal = order({ upgradeFromPlan: "monthly" }, { payment_method: "paypal" });
    const d = db(paypal, { membership_subscriptions: [row({ plan: "monthly" })] as unknown as Rows });
    expect(await startRenewalForOrder(d.client, paypal)).toBe("not-needed");
    expect(subs(d)[0].status).toBe("canceled");
  });
});

describe("a failed cancel is left for the hourly run", () => {
  it("after an upgrade not paid by card, with the reason", async () => {
    const venmo = order({ upgradeFromPlan: "monthly" }, { payment_method: "venmo" });
    const d = db(venmo, { membership_subscriptions: [row({ plan: "monthly" })] as unknown as Rows });
    queued["DELETE /subscriptions/sub_old"] = [[500, {}]];
    await expect(startRenewalForOrder(d.client, venmo)).rejects.toThrow();
    expect(failedCancels(d)).toEqual([
      expect.objectContaining({ subscription_id: "row-1", data: { reason: "upgrade" } }),
    ]);
  });

  it("after a refund whose renewal could not be read", async () => {
    const d = db();
    d.failNext("orders", "select");
    await cancelRenewalForOrder(d.client, "order-1", "refund", NOW);
    expect(failedCancels(d)).toEqual([
      expect.objectContaining({ order_id: "order-1", subscription_id: null, data: { reason: "refund" } }),
    ]);
  });

  it.each([
    ["refund", { reason: "refund" }],
    // The day of the chargeback, which is not the day a later run fails to repeat it.
    ["dispute", { reason: "refund", cause: "chargeback_lost", chargebackAt: NOW }],
  ] as const)("after a %s, saying which it was", async (why, data) => {
    const d = db(order(), {
      membership_subscriptions: [row({ origin_order_id: "order-1" })] as unknown as Rows,
    });
    queued["DELETE /subscriptions/sub_old"] = [[500, {}]];
    await revokePeriodForOrder(d.client, "order-1", why, NOW);
    expect(failedCancels(d)).toEqual([expect.objectContaining({ subscription_id: "row-1", data })]);

    d.failNext("orders", "select");
    vi.setSystemTime(new Date("2027-04-12T16:00:00.000Z"));
    await cancelRenewalForOrder(d.client, "order-1", why, NOW);
    expect(failedCancels(d)[1]).toMatchObject({ order_id: "order-1", subscription_id: null, data });
  });

  it.each([
    ["dispute", "2027-04-11T16:00:00.000Z", "active"],
    ["dispute", "2027-04-09T16:00:00.000Z", "canceled"],
    ["refund", "2027-04-11T16:00:00.000Z", "canceled"],
  ] as const)("a repeated %s with the renewal turned on at %s leaves it %s", async (why, on, status) => {
    const d = db(order(), {
      membership_subscriptions: [row({ origin_order_id: "order-1" })] as unknown as Rows,
      membership_events: [
        { id: "on", kind: "renewal_turned_on", subscription_id: "row-1", created_at: on },
      ],
    });
    await revokePeriodForOrder(d.client, "order-1", why, NOW);
    expect(subs(d)[0].status).toBe(status);
  });

  it("when a subscription made after its row was canceled cannot be deleted", async () => {
    const d = db();
    onCall = (call) => {
      if (call.method === "POST" && call.path === "/subscriptions") {
        Object.assign(subs(d)[0], { status: "canceled", cancel_reason: "customer" });
      }
    };
    queued["DELETE /subscriptions/sub_1"] = [[500, {}]];
    expect(await createSubscriptionForOrder(d.client, order())).toBe("existing");
    expect(subs(d)[0]).toMatchObject({ status: "canceled", stripe_subscription_id: "sub_1" });
    expect(failedCancels(d)).toEqual([
      expect.objectContaining({ subscription_id: subs(d)[0].id, data: { reason: "customer" } }),
    ]);

    // The retry finishes it and keeps the reason the member gave.
    expect(await cancelSubscriptionNow(d.client, { ...subs(d)[0] }, "refund")).toBe(true);
    expect(subs(d)[0].cancel_reason).toBe("customer");
    expect(kinds(d).at(-1)).toBe("subscription_canceled");
  });

  it("when an invoice could not be stopped", async () => {
    const d = db(order(), { membership_subscriptions: [row()] as unknown as Rows });
    queued[INVOICES] = [[500, {}]];
    expect(await cancelSubscriptionNow(d.client, subs(d)[0], "admin")).toBe(true);
    expect(kinds(d)).toEqual(["subscription_canceled", "subscription_cancel_failed"]);
  });
});

describe("test mode and live mode", () => {
  const live = (over: Partial<SubscriptionRow> = {}) =>
    db(order(), { membership_subscriptions: [row({ livemode: true, ...over })] as unknown as Rows });

  it.each([
    ["cancel now", (d: Db) => cancelSubscriptionNow(d.client, subs(d)[0], "admin")],
    ["cancel at the period end", (d: Db) => cancelSubscriptionAtPeriodEnd(d.client, subs(d)[0])],
    ["resume", (d: Db) => resumeSubscription(d.client, subs(d)[0])],
    ["change plan", async (d: Db) => (await changeRenewalPlan(d.client, subs(d)[0], "monthly")).ok],
  ])("a test key never touches a live renewal: %s", async (_name, act) => {
    const d = live();
    expect(await act(d)).toBe(false);
    expect(calls).toHaveLength(0);
    expect(subs(d)[0]).toMatchObject({ status: "active", plan: "yearly", cancel_at_period_end: false });
  });

  it("does not read a 404 as gone when the row's mode is not known", async () => {
    const d = live({ livemode: null });
    queued["DELETE /subscriptions/sub_old"] = [[404, {}]];
    expect(await cancelSubscriptionNow(d.client, subs(d)[0], "admin")).toBe(false);
    expect(subs(d)[0].status).toBe("active");
  });

  it("does nothing for an order of the other mode", async () => {
    const real = order({}, { livemode: true });
    const d = db(real, { membership_subscriptions: [row()] as unknown as Rows });
    await expect(createSubscriptionForOrder(d.client, real)).rejects.toThrow("other Stripe mode");
    expect(calls).toHaveLength(0);
    expect(subs(d)).toEqual([expect.objectContaining({ status: "active" })]);
  });

  it("never lets a test purchase end a live renewal, now or later", async () => {
    const test = order({}, { livemode: false });
    const d = db(test, { membership_subscriptions: [row({ livemode: true })] as unknown as Rows });
    await expect(createSubscriptionForOrder(d.client, test)).rejects.toThrow("other Stripe mode");
    expect(deletes()).toEqual([]);
    expect(subs(d)[0].status).toBe("active");
    expect(failedCancels(d)).toEqual([]);
  });
});

describe("cancelRenewal around a renewal date", () => {
  const seeded = (over: Partial<SubscriptionRow> = {}) =>
    db(order(), { membership_subscriptions: [row(over)] as unknown as Rows });

  it("ends at once while the renewal invoice is a draft, and holds the draft", async () => {
    const d = seeded();
    const draft: Reply = [200, { data: [cycle("draft", { auto_advance: true })] }];
    queued[INVOICES] = [draft, draft];
    expect(await cancelRenewal(d.client, subs(d)[0])).toMatchObject({ ok: true, atOnce: true });
    expect(deletes()).toEqual(["/subscriptions/sub_old"]);
    expect(posts("/invoices/in_1")[0].form).toEqual({ auto_advance: "false" });
    expect(posts("/subscriptions/sub_old")).toHaveLength(0);
    expect(subs(d)[0]).toMatchObject({ status: "canceled", cancel_reason: "customer" });
  });

  it.each([
    [true, 1],
    [false, 0],
  ])("voids an open invoice only while it collects (%s)", async (auto_advance, voids) => {
    const d = seeded({ status: "past_due" });
    const list: Reply = [200, { data: [cycle("open", { auto_advance })] }];
    queued[INVOICES] = [list, list];
    expect(await cancelRenewal(d.client, subs(d)[0])).toMatchObject({ ok: true, atOnce: true });
    expect(posts("/invoices/in_1/void")).toHaveLength(voids);
  });

  it("ends at once when the date has passed and no invoice exists yet", async () => {
    const d = seeded({ current_period_end: NOW });
    expect(await cancelRenewal(d.client, subs(d)[0])).toMatchObject({ ok: true, atOnce: true });
  });

  it.each([
    ["yearly", NEXT_YEAR],
    ["season", "2027-02-01T05:00:00.000Z"],
  ])("states the new end when the %s invoice was just paid", async (plan, paidThrough) => {
    const d = seeded({ plan });
    const paid_at = unix("2027-01-10T16:00:00.000Z");
    const reply: Reply = [200, { data: [cycle("paid", { status_transitions: { paid_at } })] }];
    queued[INVOICES] = [reply];
    expect(await cancelRenewal(d.client, subs(d)[0])).toEqual({ ok: true, atOnce: false, paidThrough });
    expect(posts("/subscriptions/sub_old")[0].form).toEqual({ cancel_at_period_end: "true" });

    d.tables.orders.push({ id: "r", stripe_invoice_id: "in_1", payment_status: "paid" });
    queued[INVOICES] = [reply];
    expect(await cancelRenewal(d.client, subs(d)[0])).toMatchObject({ paidThrough: null });
  });

  it("changes nothing when Stripe cannot say", async () => {
    const d = seeded();
    queued[INVOICES] = [[500, {}]];
    expect(await cancelRenewal(d.client, subs(d)[0])).toEqual({ ok: false });
    expect(calls.every((c) => c.method === "GET")).toBe(true);
    expect(subs(d)[0]).toMatchObject({ status: "active", cancel_at_period_end: false });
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
    expect(posts("/subscriptions/sub_old")[0].form).toEqual({ cancel_at_period_end: "true" });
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

  it("keeps the row, and its old reason, when Stripe refuses", async () => {
    const d = seeded();
    queued["DELETE /subscriptions/sub_old"] = [[400, {}]];
    expect(await cancelSubscriptionNow(d.client, subs(d)[0], "admin")).toBe(false);
    expect(subs(d)[0]).toMatchObject({ status: "active", cancel_reason: null });
  });

  it.each([500, 502, 503, 504])(
    "keeps the new reason after a Stripe %s, whose result is not known",
    async (status) => {
      const d = seeded();
      queued["DELETE /subscriptions/sub_old"] = [[status, {}]];
      expect(await cancelSubscriptionNow(d.client, subs(d)[0], "admin")).toBe(false);
      expect(subs(d)[0]).toMatchObject({ status: "active", cancel_reason: "admin" });
    },
  );

  it("ends it when the answer is lost but Stripe shows it canceled", async () => {
    const d = seeded();
    queued["DELETE /subscriptions/sub_old"] = [[500, {}]];
    queued["GET /subscriptions/sub_old"] = [[200, { id: "sub_old", status: "canceled" }]];
    expect(await cancelSubscriptionNow(d.client, subs(d)[0], "admin")).toBe(true);
    expect(subs(d)[0]).toMatchObject({ status: "canceled" });
    expect(calls.some((c) => c.path.startsWith("/invoices?"))).toBe(true);
  });

  it("notes it and emails the owner when Stripe cannot be read either", async () => {
    const d = seeded();
    vi.mocked(sendEmail).mockClear();
    queued["DELETE /subscriptions/sub_old"] = [[500, {}]];
    queued["GET /subscriptions/sub_old"] = [[500, {}]];
    expect(await cancelSubscriptionNow(d.client, subs(d)[0], "customer", { actor: "customer" })).toBe(
      false,
    );
    expect(kinds(d)).toEqual(["subscription_cancel_failed"]);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("asks once more for a person when Stripe shows it still on", async () => {
    const d = seeded({ status: "past_due", current_period_end: NOW });
    queued["DELETE /subscriptions/sub_old"] = [[500, {}]];
    expect(await cancelRenewal(d.client, { ...subs(d)[0] })).toMatchObject({ ok: true, atOnce: true });
    expect(deletes()).toHaveLength(2);
    expect(subs(d)[0]).toMatchObject({ status: "canceled", cancel_reason: "customer" });
  });

  it("puts the old reason back when Stripe twice shows it still on", async () => {
    const d = seeded({ status: "past_due", current_period_end: NOW });
    queued["DELETE /subscriptions/sub_old"] = [[500, {}], [500, {}]];
    expect(await cancelRenewal(d.client, { ...subs(d)[0] })).toEqual({ ok: false, unconfirmed: true });
    expect(deletes()).toHaveLength(2);
    expect(subs(d)[0]).toMatchObject({ status: "past_due", cancel_reason: null });
    expect(kinds(d)).toEqual([]);
  });

  const deletedEvent = {
    id: "evt_1",
    type: "customer.subscription.deleted",
    created: unix(NOW),
    data: { object: { id: "sub_old", metadata: { product: "ffbeacon_membership" } } },
  } as unknown as Parameters<typeof handleRenewalEvent>[1];

  it("holds the waiting draft when a cancel that got no answer goes through late", async () => {
    const d = seeded({ current_period_end: NOW });
    queued["DELETE /subscriptions/sub_old"] = [[500, {}], [500, {}]];
    const draft: Reply = [200, { data: [cycle("draft", { auto_advance: true })] }];
    queued[INVOICES] = [draft, draft];
    expect(await cancelRenewal(d.client, { ...subs(d)[0] })).toEqual({ ok: false, unconfirmed: true });
    expect(subs(d)[0]).toMatchObject({ status: "active", cancel_reason: null });
    expect(posts("/invoices/in_1")).toHaveLength(0);

    await handleRenewalEvent(d.client, deletedEvent, DEFAULT_COMMERCE_SETTINGS, {});
    expect(posts("/invoices/in_1").map((c) => c.form)).toEqual([{ auto_advance: "false" }]);
    expect(subs(d)[0].status).toBe("canceled");
  });

  it.each([
    ["the deleted event ended the row", { status: "canceled", cancel_reason: "customer" }],
    ["an upgrade claimed it", { status: "active", cancel_reason: "upgrade" }],
  ])("does not put the old reason back when %s meanwhile", async (_what, now) => {
    const d = seeded({ current_period_end: NOW });
    queued["DELETE /subscriptions/sub_old"] = [[500, {}], [500, {}]];
    onCall = () => {
      if (deletes().length === 2) Object.assign(subs(d)[0], now);
    };
    expect(await cancelRenewal(d.client, { ...subs(d)[0] })).toEqual({ ok: false, unconfirmed: true });
    expect(subs(d)[0]).toMatchObject(now);
  });

  it("keeps the new reason when the answer is lost, for the event that follows", async () => {
    const d = seeded();
    timesOut("DELETE", "/subscriptions/sub_old");
    expect(await cancelSubscriptionNow(d.client, { ...subs(d)[0] }, "upgrade")).toBe(false);
    expect(subs(d)[0]).toMatchObject({ status: "active", cancel_reason: "upgrade" });

    const handled = await handleRenewalEvent(d.client, deletedEvent, DEFAULT_COMMERCE_SETTINGS, {});
    expect(subs(d)[0]).toMatchObject({ status: "canceled", cancel_reason: "upgrade" });
    // No "membership ended" email to a member who just upgraded.
    expect(handled.followUp).toBeUndefined();
  });
});

describe("a change that may have gone through", () => {
  const PATH = "/subscriptions/sub_old";
  const seeded = (over: Partial<SubscriptionRow> = {}) =>
    db(order(), { membership_subscriptions: [row(over)] as unknown as Rows });
  /** Moved down to monthly, with the yearly period still running. */
  const moved = () =>
    seeded({ plan: "monthly", renewal_amount_cents: 799, renewal_list_cents: 799 });

  const changes: Array<[string, () => Db, string, (d: Db) => Promise<{ ok: boolean }>]> = [
    ["cancel at the period end", seeded, "POST", (d) => cancelRenewal(d.client, row())],
    [
      "cancel now",
      () => seeded({ current_period_end: NOW }),
      "DELETE",
      (d) => cancelRenewal(d.client, row({ current_period_end: NOW })),
    ],
    ["resume", seeded, "POST", (d) => resumeRenewal(d.client, row())],
    ["change plan", seeded, "POST", (d) => changeRenewalPlan(d.client, row(), "monthly")],
    [
      "keep plan",
      moved,
      "POST",
      (d) => restoreRenewalPlan(d.client, row({ plan: "monthly" }), "yearly", NEXT_YEAR),
    ],
  ];

  it.each(changes)("%s: says so when no answer came back", async (_name, make, method, act) => {
    const d = make();
    timesOut(method, PATH);
    expect(await act(d)).toMatchObject({ ok: false, unconfirmed: true });
  });

  it.each(changes)("%s: says so after a server fault at Stripe", async (_name, make, method, act) => {
    const d = make();
    // A cancel is asked twice.
    queued[`${method} ${PATH}`] = [[503, {}], [503, {}]];
    expect(await act(d)).toMatchObject({ ok: false, unconfirmed: true });
  });

  it.each(changes)("%s: says so when our own write failed", async (_name, make, method, act) => {
    const d = make();
    onCall = (call) => {
      if (call.method === method && call.path === PATH) {
        d.failNext("membership_subscriptions", "update");
      }
    };
    expect(await act(d)).toMatchObject({ ok: false, unconfirmed: true });
  });

  it.each(changes)("%s: a refusal is a plain failure", async (_name, make, method, act) => {
    const d = make();
    queued[`${method} ${PATH}`] = [[402, {}]];
    const result = await act(d);
    expect(result.ok).toBe(false);
    expect(result).not.toHaveProperty("unconfirmed");
  });

  it("takes a stop whose answer was lost from what Stripe then shows", async () => {
    const d = seeded();
    queued[`POST ${PATH}`] = [[500, {}]];
    const shown = { id: "sub_old", status: "active", items: { data: [] } };
    queued[`GET ${PATH}`] = [
      [200, { ...shown, cancel_at_period_end: false }],
      [200, { ...shown, cancel_at_period_end: true }],
    ];
    expect(await cancelRenewal(d.client, row())).toMatchObject({ ok: true, atOnce: false });
    expect(posts(PATH)).toHaveLength(1);
    expect(subs(d)[0]).toMatchObject({ cancel_at_period_end: true });
    expect(kinds(d)).toEqual(["renewal_turned_off"]);
  });

  it("asks for the stop once more when Stripe shows the renewal still on", async () => {
    const d = seeded();
    queued[`POST ${PATH}`] = [[500, {}]];
    expect(await cancelRenewal(d.client, row())).toMatchObject({ ok: true });
    expect(posts(PATH)).toHaveLength(2);
    expect(subs(d)[0]).toMatchObject({ cancel_at_period_end: true });
  });

  it("does not ask again when Stripe cannot be read", async () => {
    const d = seeded();
    timesOut("POST", PATH);
    const before = onCall;
    onCall = (call) => {
      if (call.method === "GET" && call.path === PATH && posts(PATH).length > 0) throw new Error("down");
      before(call);
    };
    expect(await cancelRenewal(d.client, row())).toEqual({ ok: false, unconfirmed: true });
    expect(posts(PATH)).toHaveLength(1);
    expect(subs(d)[0]).toMatchObject({ cancel_at_period_end: false });
  });

  it("still keeps yearly at the agreed price once the lost move is known", async () => {
    const d = seeded({ renewal_amount_cents: 6999, renewal_list_cents: 6999 });
    d.failNext("membership_subscriptions", "update");
    expect(await changeRenewalPlan(d.client, { ...subs(d)[0] }, "monthly")).toEqual({
      ok: false,
      reason: "failed",
      unconfirmed: true,
    });
    // What Stripe's event then writes.
    Object.assign(subs(d)[0], { plan: "monthly", renewal_amount_cents: 799 });
    calls = [];
    expect(
      await restoreRenewalPlan(d.client, { ...subs(d)[0] }, "yearly", NEXT_YEAR),
    ).toEqual({ ok: true, amountCents: 6999, chargeAt: NEXT_YEAR });
    expect(posts(PATH)[0].form["items[0][price_data][unit_amount]"]).toBe("6999");
  });

  it("asks nothing of Stripe when the old terms could not be kept", async () => {
    const d = seeded();
    d.failNext("membership_events", "insert");
    expect(await changeRenewalPlan(d.client, row(), "monthly")).toEqual({
      ok: false,
      reason: "failed",
    });
    expect(posts(PATH)).toHaveLength(0);
  });
});

describe("restoreRenewalPlan on a renewal set to stop", () => {
  it("refuses, and asks nothing of Stripe", async () => {
    const stopping = row({
      plan: "monthly",
      metadata: { cancel_at: unix("2027-08-01T04:00:00.000Z") },
    });
    const d = db(order(), { membership_subscriptions: [stopping] as unknown as Rows });
    expect(await restoreRenewalPlan(d.client, stopping, "yearly", NEXT_YEAR)).toEqual({
      ok: false,
      message: expect.stringContaining("August 1, 2027"),
    });
    expect(calls).toHaveLength(0);
    expect(subs(d)[0]).toMatchObject({ plan: "monthly", metadata: stopping.metadata });
  });
});

describe("followCustomerDefaultCard", () => {
  const CUSTOMER = "/customers/cus_1?expand%5B%5D=invoice_settings.default_payment_method";
  const SUB = "/subscriptions/sub_old?expand%5B%5D=default_payment_method";
  const seeded = (over: Partial<SubscriptionRow> = {}, livemode = false) =>
    db(order(), {
      stripe_customers: [{ user_id: "u", livemode, stripe_customer_id: "cus_1" }],
      membership_subscriptions: [row(over)] as unknown as Rows,
    });
  const cards = (saved: unknown, own: unknown) => {
    queued[`GET ${CUSTOMER}`] = [
      [200, { invoice_settings: { default_payment_method: saved } }],
    ];
    queued[`GET ${SUB}`] = [[200, { customer: "cus_1", default_payment_method: own }]];
  };
  const old = { id: "pm_old", created: 100 };

  it.each(["active", "past_due"])("moves an %s renewal to the new card", async (status) => {
    const d = seeded({ status });
    cards({ id: "pm_new", created: 200 }, old);
    expect(await followCustomerDefaultCard(d.client, "cus_1")).toBe("updated");
    expect(posts("/subscriptions/sub_old").map((c) => c.form)).toEqual([
      { default_payment_method: "pm_new" },
    ]);
  });

  it.each([
    ["the same card", old, old],
    ["no default card", null, old],
    // Paid with a new card at checkout since; an email change must not undo that.
    ["a default older than the renewal's card", { id: "pm_older", created: 50 }, old],
    ["a renewal that names no card", old, null],
  ])("changes nothing for %s", async (_name, saved, own) => {
    const d = seeded();
    cards(saved, own);
    expect(await followCustomerDefaultCard(d.client, "cus_1")).toBe("unchanged");
    expect(posts("/subscriptions/sub_old")).toHaveLength(0);
  });

  it.each([
    ["a customer we do not hold", () => db()],
    ["a customer of the other mode", () => seeded({ livemode: true }, true)],
    ["a renewal of the other mode", () => seeded({ livemode: true })],
    ["an ended renewal", () => seeded({ status: "canceled" })],
    ["a renewal not set up yet", () => seeded({ status: "pending", stripe_subscription_id: null })],
    ["a renewal of another customer", () => seeded({ stripe_customer_id: "cus_before" })],
  ])("knows nothing of %s", async (_name, make) => {
    expect(await followCustomerDefaultCard(make().client, "cus_1")).toBe("unknown");
    expect(calls).toHaveLength(0);
  });

  it("throws when Stripe fails, so the event is sent again", async () => {
    const d = seeded();
    queued[`GET ${CUSTOMER}`] = [[500, {}]];
    await expect(followCustomerDefaultCard(d.client, "cus_1")).rejects.toThrow();
  });
});

describe("a new card on a declined renewal", () => {
  const CUSTOMER = "GET /customers/cus_1?expand%5B%5D=invoice_settings.default_payment_method";
  const SUB = "GET /subscriptions/sub_old?expand%5B%5D=default_payment_method";
  const PAY = "/invoices/in_1/pay";
  const DECLINED_AT = "2027-04-09T16:00:00.000Z";
  const card = { id: "pm_new", created: unix(NOW) - 60 };
  const old = { id: "pm_old", created: 100 };
  const declined = (over: Partial<SubscriptionRow> = {}) =>
    row({ status: "past_due", past_due_since: DECLINED_AT, ...over });
  const seeded = (over: Partial<SubscriptionRow> = {}, more: Record<string, Rows> = {}) =>
    db(order(), {
      stripe_customers: [{ user_id: "u", livemode: false, stripe_customer_id: "cus_1" }],
      membership_subscriptions: [declined(over)] as unknown as Rows,
      ...more,
    });
  const answers = (own: unknown = old, status = "open") => {
    queued[CUSTOMER] = [[200, { invoice_settings: { default_payment_method: card } }]];
    queued[SUB] = [[200, { customer: "cus_1", default_payment_method: own }]];
    queued[INVOICES] = [[200, { data: [cycle(status)] }]];
    queued[`POST ${PAY}`] = [[200, { id: "in_1", status: "paid" }]];
  };

  beforeEach(() => {
    suspended.is = false;
    suspended.fails = false;
  });

  it("charges nothing from the event when the suspension list cannot be read", async () => {
    suspended.fails = true;
    const d = seeded();
    answers();
    await expect(followCustomerDefaultCard(d.client, "cus_1")).rejects.toThrow("503");
    expect(posts(PAY)).toHaveLength(0);
  });

  it("says it does not know after a refusal when the invoice cannot be read", async () => {
    const d = seeded();
    answers();
    queued[`POST ${PAY}`] = [[400, {}]];
    queued["GET /invoices/in_1"] = [[500, {}]];
    expect(await applyNewCard(d.client, declined(), "cus_1")).toMatchObject({
      payment: { outcome: "unconfirmed" },
    });
  });

  it("says when the hold is a lost chargeback", async () => {
    const d = seeded({}, {
      orders: [
        { id: "o", user_id: "u", livemode: false, dispute_status: "lost", context: { kind: "membership" } },
      ],
    });
    answers();
    expect(await applyNewCard(d.client, declined(), "cus_1")).toEqual({
      card: "applied",
      payment: { outcome: "held", lost: true },
    });
    expect(posts(PAY)).toHaveLength(0);
  });

  it("charges the open invoice at once, with one key per invoice and card", async () => {
    const d = seeded();
    answers();
    expect(await applyNewCard(d.client, declined(), "cus_1")).toEqual({
      card: "applied",
      payment: { outcome: "paid" },
    });
    expect(posts(PAY)).toMatchObject([
      { form: { payment_method: "pm_new" }, key: "renewal-pay:in_1:pm_new" },
    ]);
  });

  it("pays from the event too, even when the card was already set", async () => {
    const d = seeded();
    answers(card);
    expect(await followCustomerDefaultCard(d.client, "cus_1")).toBe("unchanged");
    expect(posts(PAY)).toHaveLength(1);
  });

  it.each([
    ["a suspended account", () => { suspended.is = true; return seeded(); }],
    ["a card older than the decline", () => seeded({ past_due_since: NOW })],
    ["a renewal that was turned off", () => seeded({ cancel_at_period_end: true })],
    ["an open chargeback", () =>
      seeded({}, {
        orders: [
          { id: "o", user_id: "u", livemode: false, dispute_status: "open", context: { kind: "membership" } },
        ],
      })],
  ])("the event charges nothing for %s", async (_name, make) => {
    const d = make();
    answers();
    await followCustomerDefaultCard(d.client, "cus_1");
    expect(posts(PAY)).toHaveLength(0);
  });

  it("charges nothing when no invoice is open", async () => {
    const d = seeded();
    answers(old, "draft");
    expect(await applyNewCard(d.client, declined(), "cus_1")).toEqual({
      card: "applied",
      payment: { outcome: "none" },
    });
    expect(posts(PAY)).toHaveLength(0);
  });

  it("gives the page to confirm or pay on when the card is refused", async () => {
    const d = seeded();
    answers();
    queued[`POST ${PAY}`] = [[402, {}]];
    queued["GET /invoices/in_1"] = [
      [200, { id: "in_1", status: "open", hosted_invoice_url: "https://invoice.stripe.com/i/x" }],
    ];
    expect(await applyNewCard(d.client, declined(), "cus_1")).toEqual({
      card: "applied",
      payment: { outcome: "declined", payUrl: "https://invoice.stripe.com/i/x" },
    });
  });

  it("counts an invoice Stripe had already collected as paid", async () => {
    const d = seeded();
    answers();
    queued[`POST ${PAY}`] = [[400, {}]];
    queued["GET /invoices/in_1"] = [[200, { id: "in_1", status: "paid" }]];
    expect(await applyNewCard(d.client, declined(), "cus_1")).toMatchObject({
      payment: { outcome: "paid" },
    });
  });

  it("says it does not know after no answer, and the event is sent again", async () => {
    const d = seeded();
    answers();
    queued[`POST ${PAY}`] = [[500, {}]];
    queued["GET /invoices/in_1"] = [[200, { id: "in_1", status: "open" }]];
    await expect(followCustomerDefaultCard(d.client, "cus_1")).rejects.toThrow();
  });
});

describe("one new card, two paths", () => {
  const PAY = "/invoices/in_1/pay";
  const DECLINED_AT = "2027-04-09T16:00:00.000Z";
  const card = { id: "pm_new", created: unix(NOW) - 60 };
  const declined = () => row({ status: "past_due", past_due_since: DECLINED_AT });
  const seeded = () =>
    db(order(), {
      stripe_customers: [{ user_id: "u", livemode: false, stripe_customer_id: "cus_1" }],
      membership_subscriptions: [declined()] as unknown as Rows,
    });

  /** Stripe as it keeps one invoice: a key in flight answers 409, a used one replays. */
  function stripeWithInvoice(
    options: { status?: string; answers?: number[]; card?: typeof card; paidFirst?: boolean } = {},
  ) {
    const state = { invoice: options.paidFirst ? "paid" : "open", charges: 0, keys: new Set<string>() };
    const answers = [...(options.answers ?? [])];
    const added = options.card ?? card;
    let busy = false;
    const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const path = url.replace("https://api.stripe.com/v1", "");
      const key = (init.headers as Record<string, string>)["Idempotency-Key"];
      calls.push({ method: init.method ?? "GET", path, form: {}, key });
      if (path.startsWith("/customers/")) {
        return reply(200, { invoice_settings: { default_payment_method: added } });
      }
      if (path.startsWith("/subscriptions/")) {
        return reply(200, { customer: "cus_1", default_payment_method: added });
      }
      if (path.startsWith("/invoices?")) return reply(200, { data: [cycle(state.invoice)] });
      if (path === "/invoices/in_1") return reply(200, { id: "in_1", status: state.invoice });
      if (path !== PAY) return reply(200, {});
      const forced = answers.shift();
      if (forced === 0) {
        // Stripe took the money and the answer never arrived.
        state.invoice = "paid";
        state.charges += 1;
        state.keys.add(key);
        throw new Error("timeout");
      }
      if (forced) return reply(forced, {});
      if (state.keys.has(key)) return reply(200, { id: "in_1", status: state.invoice });
      if (busy) return reply(409, {});
      busy = true;
      await new Promise((resolve) => setTimeout(resolve, 20));
      busy = false;
      state.keys.add(key);
      state.charges += 1;
      state.invoice = options.status ?? "paid";
      return reply(200, { id: "in_1", status: state.invoice });
    });
    return state;
  }

  beforeEach(() => {
    suspended.is = false;
  });

  const page = (d: Db) => applyNewCard(d.client, declined(), "cus_1");
  const event = (d: Db) => followCustomerDefaultCard(d.client, "cus_1");

  it.each(["page first", "event first", "both at once"])("charges once, %s", async (order) => {
    const stripe = stripeWithInvoice();
    const d = seeded();
    if (order === "both at once") {
      const [shown] = await Promise.all([page(d), event(d)]);
      expect(shown).toMatchObject({ payment: { outcome: "paid" } });
    } else if (order === "page first") {
      await page(d);
      await event(d);
    } else {
      await event(d);
      // Our row still says past due, and Stripe has no open invoice left.
      expect(await page(d)).toMatchObject({ payment: { outcome: "paid" } });
    }
    expect(stripe.charges).toBe(1);
    expect(new Set(posts(PAY).map((c) => c.key))).toEqual(new Set(["renewal-pay:in_1:pm_new"]));
  });

  it.each([
    ["paid", {}, page],
    ["paid", {}, event],
    ["processing", { status: "open" }, page],
    ["unconfirmed", { answers: [503] }, page],
    ["declined", { answers: [402] }, page],
  ])("writes down a payment that is %s, with the day the card was added", async (outcome, options, act) => {
    stripeWithInvoice(options);
    const d = seeded();
    await act(d);
    expect(d.tables.membership_events).toEqual([
      expect.objectContaining({
        kind: "renewal_paid_new_card",
        actor: "customer",
        subscription_id: "row-1",
        data: { outcome, cardAddedAt: new Date(card.created * 1000).toISOString() },
      }),
    ]);
  });

  it("writes nothing down when Stripe refuses the request itself", async () => {
    stripeWithInvoice({ answers: [400] });
    const d = seeded();
    await page(d);
    expect(d.tables.membership_events).toEqual([]);
  });

  it("charges once for the same event twice", async () => {
    const stripe = stripeWithInvoice();
    const d = seeded();
    await event(d);
    await event(d);
    expect(stripe.charges).toBe(1);
    expect(posts(PAY)).toHaveLength(1);
  });

  it("reports a payment as paid when only the answer was lost", async () => {
    const stripe = stripeWithInvoice({ answers: [0] });
    expect(await page(seeded())).toMatchObject({ payment: { outcome: "paid" } });
    expect(stripe.charges).toBe(1);
  });

  it("pays nothing for an invoice paid before the call", async () => {
    stripeWithInvoice({ paidFirst: true });
    expect(await page(seeded())).toMatchObject({ payment: { outcome: "paid" } });
    expect(posts(PAY)).toHaveLength(0);
  });

  it("asks once more with the same key after a 409", async () => {
    const stripe = stripeWithInvoice({ answers: [409] });
    expect(await page(seeded())).toMatchObject({ payment: { outcome: "paid" } });
    expect(posts(PAY)).toHaveLength(2);
    expect(stripe.charges).toBe(1);
  });

  it("finishes the event for a bank payment still settling", async () => {
    stripeWithInvoice({ status: "open" });
    expect(await page(seeded())).toMatchObject({ payment: { outcome: "processing" } });
    await expect(event(seeded())).resolves.toBe("unchanged");
  });

  it("finishes the event for a refusal a resend cannot change", async () => {
    stripeWithInvoice({ answers: [400, 400] });
    await expect(event(seeded())).resolves.toBe("unchanged");
    expect(await page(seeded())).toMatchObject({ payment: { outcome: "untried" } });
  });

  it.each([[[409, 409]], [[429]], [[500]], [[503]]])(
    "has the event sent again after %s",
    async (answers) => {
      stripeWithInvoice({ answers });
      await expect(event(seeded())).rejects.toThrow();
    },
  );

  /** An event `seconds` after the card was added. */
  const later = (seconds: number, kind: string, data: Record<string, unknown> = {}) => ({
    id: `${kind}${seconds}`,
    kind,
    subscription_id: "row-1",
    created_at: new Date((card.created + seconds) * 1000).toISOString(),
    data,
  });
  const stop = (seconds: number, reason: string) =>
    later(seconds, "subscription_cancel_failed", { reason });

  it("charges nothing when the member canceled after adding the card, with no answer", async () => {
    const d = seeded();
    // The cancel: every Stripe call for it goes unanswered.
    queued["DELETE /subscriptions/sub_old"] = [[500, {}]];
    queued["GET /subscriptions/sub_old"] = [
      [200, { id: "sub_old", status: "past_due", cancel_at_period_end: false }],
      [500, {}],
    ];
    expect(await cancelRenewal(d.client, { ...subs(d)[0] })).toEqual({ ok: false, unconfirmed: true });
    expect(failedCancels(d)).toHaveLength(1);
    failedCancels(d)[0].created_at = new Date((card.created + 20) * 1000).toISOString();

    const stripe = stripeWithInvoice();
    expect(await event(d)).toBe("unchanged");
    expect(await page(d)).toMatchObject({ payment: { outcome: "none", stopAsked: true } });
    expect(stripe.charges).toBe(0);
    // Nothing that would make the hourly run leave the renewal on.
    expect(kinds(d)).toEqual(["subscription_cancel_failed"]);
  });

  it.each([
    ["the admin's stop since", [stop(20, "admin")], 0],
    ["the admin's stop since, and turned on after it", [stop(20, "admin"), later(30, "renewal_turned_on")], 0],
    ["the member's stop since, with a refund's after it", [stop(20, "customer"), stop(30, "refund")], 0],
    ["the member's stop from before the card", [stop(-20, "customer")], 1],
    ["the member's stop since, and turned on after it", [stop(20, "customer"), later(30, "renewal_turned_on")], 1],
    ["the member's stop since, turned on before it", [later(10, "renewal_turned_on"), stop(20, "customer")], 0],
    ["another renewal's stop", [{ ...stop(20, "customer"), subscription_id: "other" }], 1],
  ])("with %s, charges or not", async (_what, events, charges) => {
    for (const act of [event, page]) {
      const stripe = stripeWithInvoice();
      const d = seeded();
      d.tables.membership_events.push(...events);
      await act(d);
      expect(stripe.charges).toBe(charges);
    }
  });

  it("charges nothing when the stops cannot be read, and the event is sent again", async () => {
    const stripe = stripeWithInvoice();
    const d = seeded();
    d.failNext("membership_events", "select");
    await expect(event(d)).rejects.toThrow("boom");
    d.failNext("membership_events", "select");
    expect(await page(d)).toMatchObject({ payment: { outcome: "untried" } });
    expect(stripe.charges).toBe(0);
  });

  it("does not let a later event retry a card added over a day ago", async () => {
    const old = { id: "pm_new", created: unix(NOW) - 2 * 86_400 };
    stripeWithInvoice({ card: old });
    const d = db(order(), {
      stripe_customers: [{ user_id: "u", livemode: false, stripe_customer_id: "cus_1" }],
      membership_subscriptions: [
        row({ status: "past_due", past_due_since: "2027-04-01T00:00:00.000Z" }),
      ] as unknown as Rows,
    });
    await event(d);
    expect(posts(PAY)).toHaveLength(0);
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

  it.each(["draft", "open"])("waits while a renewal invoice is %s", async (status) => {
    const d = db(order(), { membership_subscriptions: [row()] as unknown as Rows });
    queued[INVOICES] = [[200, { data: [cycle(status)] }]];
    expect(await changeRenewalPlan(d.client, subs(d)[0], "monthly")).toMatchObject({
      ok: false,
      message: expect.stringContaining("Try again"),
    });
    expect(calls.every((c) => c.method === "GET")).toBe(true);
    expect(subs(d)[0].plan).toBe("yearly");
  });

  it("refuses a plan that is off sale", async () => {
    const d = db(order(), {
      membership_subscriptions: [row()] as unknown as Rows,
      products: PRODUCTS.map((p) => ({ ...p, is_active: p.membership_plan !== "monthly" })),
    });
    expect(await changeRenewalPlan(d.client, subs(d)[0], "monthly")).toMatchObject({
      ok: false,
      message: "That plan is not on sale right now.",
    });
    expect(calls).toHaveLength(0);
  });

  it.each([
    // Ends ten hours into August 1: that season is not skipped.
    [NOW, "2028-08-01T04:00:00.000Z"],
    // Asked for on that very day, midnight is past, so the paid period's end is used.
    ["2028-08-01T10:00:00.000Z", "2028-08-01T14:00:00.000Z"],
  ])("keeps the season a year ends in the first day of (asked %s)", async (asked, charge) => {
    vi.setSystemTime(new Date(asked));
    const d = db(order(), {
      membership_subscriptions: [
        row({ current_period_end: "2028-08-01T14:00:00.000Z" }),
      ] as unknown as Rows,
    });
    expect(await changeRenewalPlan(d.client, subs(d)[0], "season")).toEqual({ ok: true });
    expect(posts("/subscriptions/sub_old")[0].form.trial_end).toBe(String(unix(charge)));
  });

  // A year that ends March 1, 2029 moves to the season pass charged August 1,
  // 2029, which is 844 days from NOW. Stripe would refuse that trial end.
  it("refuses a move whose next charge is further ahead than Stripe accepts", async () => {
    const d = db(order(), {
      membership_subscriptions: [
        row({ current_period_end: "2029-03-01T05:00:00.000Z" }),
      ] as unknown as Rows,
    });
    expect(await changeRenewalPlan(d.client, subs(d)[0], "season")).toEqual({
      ok: false,
      reason: "failed",
      message: expect.stringContaining("more than two years away"),
    });
    expect(calls).toHaveLength(0);
    expect(subs(d)[0].plan).toBe("yearly");
    expect(kinds(d)).toEqual([]);
    // Monthly charges on the day the year ends, which is near enough.
    expect(await changeRenewalPlan(d.client, subs(d)[0], "monthly")).toEqual({ ok: true });
  });

  it("refuses a renewal that is turned off", async () => {
    const d = db(order(), {
      membership_subscriptions: [row({ cancel_at_period_end: true })] as unknown as Rows,
    });
    expect(await changeRenewalPlan(d.client, subs(d)[0], "monthly")).toMatchObject({
      ok: false,
      message: expect.stringContaining("turned off"),
    });
    expect(calls).toHaveLength(0);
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

describe("an earlier renewal named by the order", () => {
  const NOTHING_OVERLAPS = { upgradeFromPlan: null, replacesSubscriptionId: "row-1" };

  it.each([
    // The card would be charged on August 1 though the season it paid for is over.
    ["a season renewal between seasons", row({ plan: "season", current_period_end: "2027-08-01T04:00:00.000Z" })],
    // Stripe is still trying the declined card.
    ["a declined monthly renewal", row({ plan: "monthly", status: "past_due", current_period_end: "2027-04-01T00:00:00.000Z" })],
  ])("ends %s, by card or by hand", async (_name, old) => {
    const manual = order({ ...NOTHING_OVERLAPS, autoRenew: false }, { payment_method: "venmo" });
    const first = db(manual, { membership_subscriptions: [old] as unknown as Rows });
    expect(await startRenewalForOrder(first.client, manual)).toBe("not-needed");
    expect(deletes()).toEqual(["/subscriptions/sub_old"]);
    expect(subs(first)[0]).toMatchObject({ status: "canceled", cancel_reason: "upgrade" });

    calls = [];
    const card = order(NOTHING_OVERLAPS);
    const second = db(card, { membership_subscriptions: [old] as unknown as Rows });
    expect(await startRenewalForOrder(second.client, card)).toBe("created");
    expect(deletes()).toEqual(["/subscriptions/sub_old"]);
    expect(subs(second)[1]).toMatchObject({ status: "active", plan: "yearly" });
  });

  it("ends it even when the admin typed an earlier paid date", async () => {
    const manual = order({ ...NOTHING_OVERLAPS, autoRenew: false }, { payment_method: "paypal" });
    const d = db(manual, { membership_subscriptions: [row()] as unknown as Rows });
    d.tables.orders.push({ id: "order-0", paid_at: "2027-04-11T00:00:00.000Z" });
    await startRenewalForOrder(d.client, manual);
    expect(subs(d)[0].status).toBe("canceled");
  });

  it("leaves another renewal that has taken its place", async () => {
    const manual = order(
      { replacesSubscriptionId: "gone", autoRenew: false },
      { payment_method: "paypal" },
    );
    const d = db(manual, { membership_subscriptions: [row()] as unknown as Rows });
    await startRenewalForOrder(d.client, manual);
    expect(calls).toHaveLength(0);
    expect(subs(d)[0].status).toBe("active");
  });
});

describe("a bigger plan confirmed late, after a smaller renewal began", () => {
  const newer = { id: "order-0", paid_at: "2027-04-12T00:00:00.000Z" };
  const none = { autoRenew: false, replacesSubscriptionId: null };

  it("ends the newer monthly renewal, whether the order named none or one that is gone", async () => {
    for (const named of [null, "gone"]) {
      const late = order({ ...none, replacesSubscriptionId: named }, { payment_method: "venmo" });
      const d = db(late, { membership_subscriptions: [row({ plan: "monthly" })] as unknown as Rows });
      d.tables.orders.push(newer);
      await startRenewalForOrder(d.client, late);
      expect(subs(d)[0]).toMatchObject({ status: "canceled", cancel_reason: "upgrade" });
    }
  });

  it("leaves one with months to charge before the season pass, and tells the admin once", async () => {
    const late = order(
      { ...none, plan: "season", windowStartsAt: "2027-08-01T04:00:00.000Z" },
      { payment_method: "venmo" },
    );
    const old = row({ plan: "monthly", current_period_end: "2027-05-12T00:00:00.000Z" });
    const d = db(late, { membership_subscriptions: [old] as unknown as Rows });
    d.tables.orders.push(newer);
    await startRenewalForOrder(d.client, late);
    await startRenewalForOrder(d.client, late);
    expect(subs(d)[0].status).toBe("active");
    expect(kinds(d)).toEqual(["smaller_renewal_left"]);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    // With no event and no email, the step fails so the hourly run repeats it.
    const lost = db(late, { membership_subscriptions: [old] as unknown as Rows });
    lost.tables.orders.push(newer);
    lost.failNext("membership_events", "insert");
    vi.mocked(sendEmail).mockResolvedValueOnce({ ok: false, skipped: false, error: "down" });
    await expect(startRenewalForOrder(lost.client, late)).rejects.toThrow("not told");
    // With no event saved, the admin is still emailed.
    const unsaved = db(late, { membership_subscriptions: [old] as unknown as Rows });
    unsaved.tables.orders.push(newer);
    unsaved.failNext("membership_events", "insert");
    vi.mocked(sendEmail).mockClear();
    await startRenewalForOrder(unsaved.client, late);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(kinds(unsaved)).toEqual([]);
  });
});

describe("what a season buyer chose for monthly", () => {
  const SEASON_START = "2027-08-01T04:00:00.000Z";
  const PATH = "/subscriptions/sub_old";
  const monthly = (over: Partial<SubscriptionRow> = {}) =>
    row({ plan: "monthly", current_period_end: "2027-04-20T16:00:00.000Z", ...over });
  const pass = (choice: "month-end" | "until-season", manual = false) =>
    order(
      {
        plan: "season",
        renewsAt: "2028-08-01T04:00:00.000Z",
        autoRenew: !manual,
        replacesSubscriptionId: choice === "month-end" ? "row-1" : null,
        monthlyEnding: {
          choice,
          subscriptionId: "row-1",
          stopsAt: choice === "until-season" ? SEASON_START : null,
          text: "words",
        },
      },
      { payment_method: manual ? "paypal" : "stripe" },
    );
  const seeded = (o: Order, over: Partial<SubscriptionRow> = {}) =>
    db(o, { membership_subscriptions: [monthly(over)] as unknown as Rows });
  /** Stripe's own answer for the running monthly subscription. */
  const running = (end: string): Reply => [
    200,
    { id: "sub_old", status: "active", items: { data: [{ id: "si", current_period_end: unix(end) }] } },
  ];

  it.each([true, false])("month-end stops the charges at once (manual: %s)", async (manual) => {
    const o = pass("month-end", manual);
    const d = seeded(o);
    expect(await startRenewalForOrder(d.client, o)).toBe(manual ? "not-needed" : "created");
    expect(deletes()).toEqual([PATH]);
    expect(kinds(d)).toContain("monthly_ended_for_season");
  });

  it.each([true, false])("until-season sets the day it stops (manual: %s)", async (manual) => {
    const o = pass("until-season", manual);
    const d = seeded(o);
    queued[`GET ${PATH}`] = [running("2027-04-20T16:00:00.000Z")];
    expect(await startRenewalForOrder(d.client, o)).toBe(manual ? "not-needed" : "waiting");
    expect(deletes()).toEqual([]);
    expect(posts(PATH).map((c) => c.form)).toEqual([
      { cancel_at: String(unix(SEASON_START)), proration_behavior: "none" },
    ]);
    expect(subs(d)).toEqual([
      expect.objectContaining({
        status: "active",
        cancel_at_period_end: false,
        // Its reason is only known once it has really ended.
        metadata: { cancel_at: unix(SEASON_START) },
      }),
    ]);
    expect(subs(d)[0].cancel_reason).toBeUndefined();
    const expected = ["monthly_kept_until_season", ...(manual ? [] : ["renewal_waiting"])];
    expect(kinds(d)).toEqual(expected);

    // A second run neither asks Stripe again nor writes a second event.
    calls = [];
    await startRenewalForOrder(d.client, o);
    expect(calls).toHaveLength(0);
    expect(kinds(d)).toEqual(expected);
  });

  it("throws when Stripe refuses, leaving the row for the hourly repair", async () => {
    const o = pass("until-season", true);
    const d = seeded(o);
    queued[`GET ${PATH}`] = [running("2027-04-20T16:00:00.000Z")];
    queued[`POST ${PATH}`] = [[500, {}]];
    await expect(startRenewalForOrder(d.client, o)).rejects.toThrow();
    expect(subs(d)[0].metadata).toBeUndefined();
    expect(kinds(d)).toEqual([]);
  });

  it("only stops the renewal when monthly is already paid past the season start", async () => {
    const o = pass("until-season", true);
    const d = seeded(o);
    queued[`GET ${PATH}`] = [running("2027-08-05T16:00:00.000Z")];
    await startRenewalForOrder(d.client, o);
    expect(posts(PATH)).toHaveLength(0);
    expect(deletes()).toEqual([PATH]);
  });

  it("sets up the season's own renewal once monthly has gone", async () => {
    const o = pass("until-season");
    const d = seeded(o, { status: "canceled" });
    expect(await createSubscriptionForOrder(d.client, o)).toBe("created");
    expect(subs(d)[1]).toMatchObject({ plan: "season", status: "active" });
  });

  const waited = (over: Partial<MembershipContext> = {}) => {
    const o = pass("until-season");
    Object.assign(o.context, { listCents: 4499, renewalCents: 4499, ...over });
    return o;
  };
  const createdForm = () => posts("/subscriptions")[0].form;

  it("renews at the price agreed to, whatever the plan costs by now", async () => {
    const dearer = [{ id: "p-s", membership_plan: "season", price_cents: 5499 }];
    // Waited for monthly, then set up directly.
    for (const o of [waited(), waited({ monthlyEnding: null })]) {
      calls = [];
      const d = db(o, {
        products: dearer,
        membership_subscriptions: [monthly({ status: "canceled" })] as unknown as Rows,
      });
      expect(await createSubscriptionForOrder(d.client, o)).toBe("created");
      expect(createdForm()["items[0][price_data][unit_amount]"]).toBe("4499");
      expect(subs(d)[1]).toMatchObject({ renewal_amount_cents: 4499, renewal_list_cents: 4499 });
    }
  });

  // Seconds before or after the pass was paid; null for no card there.
  it.each([
    ["older cards on both", -500, -900, "pm_1"],
    ["a newer default card", 500, -900, "pm_default"],
    ["a newer card on monthly", -500, 900, "pm_monthly"],
    ["newer cards on both, monthly's the newest", 500, 900, "pm_monthly"],
    ["newer cards on both, the default the newest", 900, 500, "pm_default"],
    ["no other card", null, null, "pm_1"],
  ])("charges the card that paid for the pass unless one was added since: %s", async (_name, own, sub, used) => {
    const card = (id: string, after: number | null) =>
      after === null ? null : { id, created: unix(NOW) + after };
    const o = waited();
    const d = seeded(o, { status: "canceled" });
    queued["GET /customers/cus_1?expand%5B%5D=invoice_settings.default_payment_method"] = [
      [200, { invoice_settings: { default_payment_method: card("pm_default", own) } }],
    ];
    queued[`GET ${PATH}?expand%5B%5D=default_payment_method`] = [
      [200, { customer: "cus_1", default_payment_method: card("pm_monthly", sub) }],
    ];
    expect(await createSubscriptionForOrder(d.client, o)).toBe("created");
    expect(createdForm().default_payment_method).toBe(used);
  });

  it("makes nothing when the renewal is turned off while it is being set up", async () => {
    const o = waited();
    const d = seeded(o, { status: "canceled" });
    onCall = (call) => {
      if (call.path.startsWith("/payment_intents/")) {
        d.tables.orders[0].context = { ...o.context, autoRenew: false };
      }
    };
    expect(await createSubscriptionForOrder(d.client, o)).toBe("not-needed");
    expect(posts("/subscriptions")).toHaveLength(0);
    expect(subs(d)[1]).toMatchObject({ status: "canceled" });
  });

  it("ends a monthly renewal still running after the season started", async () => {
    vi.setSystemTime(new Date("2027-08-01T05:00:00.000Z"));
    const o = pass("until-season");
    const d = seeded(o, { metadata: { cancel_at: unix(SEASON_START) } });
    expect(await createSubscriptionForOrder(d.client, o)).toBe("created");
    expect(deletes()).toEqual([PATH]);
  });

  it("cannot be resumed, and a cancel ends it at once", async () => {
    const d = seeded(pass("until-season"), { metadata: { cancel_at: unix(SEASON_START) } });
    expect(await resumeSubscription(d.client, subs(d)[0])).toBe(false);
    expect(calls).toHaveLength(0);
    expect(await cancelRenewal(d.client, subs(d)[0])).toMatchObject({ ok: true, atOnce: true });
    expect(deletes()).toEqual([PATH]);
  });
});

describe("where a paid checkout returns", () => {
  it("sends a member to the membership page and a review buyer to the order", () => {
    expect(buildSessionBody(order(), null, 1, null).success_url).toMatch(
      /\/my-beacon\/membership\?welcome=1$/,
    );
    const review = { ...order(), context: { teamName: "Owls" } } as unknown as Order;
    expect(buildSessionBody(review, null, 1, null).success_url).toMatch(
      /\/my-beacon\/orders\/order-1\?session_id=\{CHECKOUT_SESSION_ID\}$/,
    );
  });
});

describe("a monthly renewal that stops for a season pass already held", () => {
  const STARTS = "2027-08-01T04:00:00.000Z";
  const FIRST = "2027-05-10T16:00:00.000Z";
  const monthly = (over: Partial<MembershipContext> = {}) =>
    order({
      plan: "monthly",
      renewsAt: FIRST,
      seasonStop: {
        seasonStartsAt: STARTS,
        stopsAt: STARTS,
        charges: [{ at: FIRST, amountCents: 799, partial: false }],
      },
      ...over,
    });

  it("is created with its stop date, which the row keeps", async () => {
    const o = monthly();
    const d = db(o);
    expect(await createSubscriptionForOrder(d.client, o)).toBe("created");
    const [sent] = posts("/subscriptions");
    expect(sent.form).toMatchObject({
      trial_end: String(unix(FIRST)),
      cancel_at: String(unix(STARTS)),
    });
    expect(subs(d)[0].metadata).toMatchObject({ cancel_at: unix(STARTS), trial_end: unix(FIRST) });
    // Set to stop, so it can be ended early and never turned back on.
    expect(await resumeSubscription(d.client, subs(d)[0])).toBe(false);
  });

  const seasonRow = (over: Partial<SubscriptionRow> = {}) =>
    row({ plan: "season", current_period_end: "2028-08-01T04:00:00.000Z", ...over });
  const withRow = (o: Order, live: SubscriptionRow) =>
    db(o, { membership_subscriptions: [live] as unknown as Rows });

  it("is left running by a pass renewal still waiting to be set up", async () => {
    const o = order({
      plan: "season",
      windowStartsAt: STARTS,
      renewsAt: "2028-08-01T04:00:00.000Z",
    });
    const live = row({ plan: "monthly", current_period_end: FIRST, metadata: { cancel_at: unix(STARTS) } });
    const d = withRow(o, live);
    expect(await createSubscriptionForOrder(d.client, o)).toBe("waiting");
    expect(deletes()).toEqual([]);
    expect(posts("/subscriptions")).toHaveLength(0);
    expect(subs(d)).toHaveLength(1);
    expect(kinds(d)).toEqual(["renewal_waiting"]);
  });

  it("gives way to a pass renewal set up since, and leaves it alone", async () => {
    for (const named of [null, "row-1"]) {
      calls = [];
      const o = monthly({ replacesSubscriptionId: named });
      const d = withRow(o, seasonRow());
      expect(await createSubscriptionForOrder(d.client, o)).toBe("superseded");
      expect(deletes()).toEqual([]);
      expect(posts("/subscriptions")).toHaveLength(0);
      expect(subs(d)).toHaveLength(1);
      expect(subs(d)[0].status).toBe("active");
      expect(kinds(d)).toContain("renewal_superseded");
    }
  });

  it("ends the pass renewal its buyer had turned off, by card or by hand", async () => {
    const off = { cancel_at_period_end: true };
    const card = monthly({ replacesSubscriptionId: "row-1" });
    const first = withRow(card, seasonRow(off));
    expect(await createSubscriptionForOrder(first.client, card)).toBe("created");
    expect(deletes()).toEqual(["/subscriptions/sub_old"]);
    expect(subs(first)[0]).toMatchObject({ status: "canceled", cancel_reason: "plan_change" });
    expect(subs(first)[1]).toMatchObject({ plan: "monthly", status: "active" });

    calls = [];
    const manual = monthly({ replacesSubscriptionId: "row-1", autoRenew: false, renewsAt: null });
    manual.payment_method = "venmo";
    const second = withRow(manual, seasonRow(off));
    expect(await startRenewalForOrder(second.client, manual)).toBe("not-needed");
    expect(deletes()).toEqual(["/subscriptions/sub_old"]);
    expect(subs(second)[0]).toMatchObject({ status: "canceled", cancel_reason: "plan_change" });
  });

  it("does not end one the site holds for a payment dispute", async () => {
    const o = monthly({ replacesSubscriptionId: "row-1" });
    const d = withRow(o, seasonRow({ cancel_at_period_end: true, renewal_held_at: NOW }));
    expect(await createSubscriptionForOrder(d.client, o)).toBe("superseded");
    expect(deletes()).toEqual([]);
  });

  it("sends no stop date without a held pass", async () => {
    const o = monthly({ seasonStop: null });
    const d = db(o);
    await createSubscriptionForOrder(d.client, o);
    expect(posts("/subscriptions")[0].form).not.toHaveProperty("cancel_at");
    expect(subs(d)[0].metadata).not.toHaveProperty("cancel_at");
  });

  it("is not created when nothing is billed after the first month", async () => {
    const o = monthly({ autoRenew: false, renewsAt: null });
    const d = db(o);
    expect(await startRenewalForOrder(d.client, o)).toBe("not-needed");
    expect(posts("/subscriptions")).toHaveLength(0);
  });
});
