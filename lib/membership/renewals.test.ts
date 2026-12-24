import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_COMMERCE_SETTINGS } from "@/lib/commerce/default-settings";
import type { CommerceSettings } from "@/lib/commerce/settings";
import { handleRenewalEvent, type RenewalEvent } from "./renewals";
import { fakeDb } from "./test-db";

const mocks = vi.hoisted(() => ({
  fulfill: vi.fn(),
  send: vi.fn(),
}));

vi.mock("./fulfill", () => ({ fulfillMembershipOrder: mocks.fulfill }));
vi.mock("@/lib/email/send", () => ({ sendEmail: mocks.send }));
vi.mock("@/lib/commerce/orders", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/orders")>()),
  customerEmailFor: vi.fn(async () => "member@example.com"),
}));

const settings = DEFAULT_COMMERCE_SETTINGS as unknown as CommerceSettings;
const seconds = (isoDate: string) => Math.floor(Date.parse(isoDate) / 1000);
const PAID_AT = "2027-08-01T12:00:00Z";
const NEXT_SEASON = "2028-08-01T04:00:00Z";

let db: ReturnType<typeof fakeDb>;
let subscription: Record<string, unknown>;

function seed(
  row: Record<string, unknown> = {},
  periods: Record<string, unknown>[] = [],
) {
  db = fakeDb({
    membership_subscriptions: [
      {
        id: "s1",
        user_id: "u1",
        plan: "monthly",
        status: "active",
        stripe_subscription_id: "sub_1",
        renewal_list_cents: 999,
        renewal_amount_cents: 999,
        coupon_code: null,
        cancel_reason: null,
        past_due_since: null,
        canceled_at: null,
        cancel_at_period_end: false,
        current_period_end: null,
        ...row,
      },
    ],
    products: ["monthly", "season", "yearly"].map((plan) => ({
      id: `p-${plan}`,
      slug: plan,
      family: "beacon-plus",
      name: `Beacon Plus ${plan}`,
      membership_plan: plan,
      price_cents: 999,
      is_active: true,
    })),
    membership_periods: periods,
  });
  (db.client as unknown as { rpc: unknown }).rpc = async (
    _name: string,
    args: Record<string, unknown>,
  ) => {
    const order = db.tables.orders.find((o) => o.id === args.p_order_id)!;
    if (order.payment_status === "paid") return { data: false, error: null };
    Object.assign(order, {
      payment_status: "paid",
      paid_at: args.p_paid_at,
      stripe_payment_intent_id: args.p_payment_intent_id ?? null,
    });
    return { data: true, error: null };
  };
}

function invoice(patch: Record<string, unknown> = {}) {
  return {
    id: "in_1",
    billing_reason: "subscription_cycle",
    amount_paid: 999,
    status_transitions: { paid_at: seconds(PAID_AT) },
    parent: {
      subscription_details: {
        subscription: "sub_1",
        metadata: { product: "ffbeacon_membership" },
      },
    },
    ...patch,
  };
}

const stripeSub = (patch: Record<string, unknown> = {}) => ({
  id: "sub_1",
  status: "active",
  cancel_at_period_end: false,
  metadata: { product: "ffbeacon_membership" },
  items: { data: [{ current_period_end: seconds("2027-09-01T12:00:00Z") }] },
  ...patch,
});

async function run(type: string, object: unknown) {
  const event: RenewalEvent = {
    type,
    created: seconds(PAID_AT),
    data: { object },
  };
  const result = await handleRenewalEvent(db.client, event, settings, {});
  await result.followUp?.();
  // The receipt is commerce's own and is tested there.
  return result;
}

const paid = async (patch: Record<string, unknown> = {}) => {
  const event: RenewalEvent = {
    type: "invoice.paid",
    created: seconds(PAID_AT),
    data: { object: invoice(patch) },
  };
  return handleRenewalEvent(db.client, event, settings, {});
};

const row = () => db.tables.membership_subscriptions[0];
const kinds = () => (db.tables.membership_events ?? []).map((e) => e.kind);

beforeEach(() => {
  subscription = stripeSub();
  seed();
  mocks.fulfill.mockReset().mockResolvedValue(null);
  mocks.send.mockReset().mockResolvedValue({ ok: true, id: "re_1" });
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      Response.json(
        url.includes("/invoice_payments")
          ? { data: [{ payment: { payment_intent: "pi_1" } }] }
          : subscription,
      ),
    ),
  );
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("a renewal a recurring coupon made free", () => {
  it("includes no review", async () => {
    seed({ plan: "yearly", renewal_amount_cents: 0, coupon_code: "FREE" });
    await paid({ amount_paid: 0 });
    expect(db.tables.orders[0].context).toMatchObject({
      freeByCoupon: true,
      includedReview: null,
    });
  });

  it("keeps the review on a discounted renewal", async () => {
    seed({ plan: "yearly", renewal_amount_cents: 500, coupon_code: "HALF" });
    await paid({ amount_paid: 500 });
    expect(db.tables.orders[0].context).toMatchObject({
      freeByCoupon: false,
      includedReview: "premium",
    });
  });
});

describe("invoice.paid", () => {
  it("creates one paid order, fulfills it and updates the row", async () => {
    seed({ status: "past_due", past_due_since: PAID_AT });
    const result = await paid();
    expect(result).toMatchObject({ handled: true, reason: "renewed" });
    expect(result.followUp).toBeTypeOf("function");
    expect(db.tables.orders).toHaveLength(1);
    expect(db.tables.orders[0]).toMatchObject({
      user_id: "u1",
      product_id: "p-monthly",
      list_price_cents: 999,
      discount_cents: 0,
      amount_cents: 999,
      payment_method: "stripe",
      payment_status: "paid",
      stripe_invoice_id: "in_1",
      subscription_id: "s1",
      stripe_payment_intent_id: "pi_1",
      coupon_id: null,
      intake: { kind: "membership", contact: "email" },
    });
    expect(mocks.fulfill).toHaveBeenCalledTimes(1);
    expect(row()).toMatchObject({
      status: "active",
      past_due_since: null,
      current_period_end: "2027-09-01T12:00:00.000Z",
    });
  });

  it.each([
    ["monthly", null, null],
    ["season", 2027, "basic"],
    ["yearly", null, "premium"],
  ])("records a %s renewal", async (plan, seasonYear, includedReview) => {
    seed({ plan });
    subscription = stripeSub({
      items: { data: [{ current_period_end: seconds(NEXT_SEASON) }] },
    });
    await paid();
    expect(db.tables.orders[0].context).toMatchObject({
      kind: "membership",
      plan,
      renewal: true,
      autoRenew: true,
      seasonYear,
      includedReview,
      replacesPeriodIds: [],
      upgradeFromPlan: null,
    });
    expect(mocks.fulfill).toHaveBeenCalledWith(
      db.client,
      db.tables.orders[0].id,
    );
    expect(kinds()).not.toContain("renewal_date_off");
  });

  it("flags a season pass whose next charge is off the season start", async () => {
    seed({ plan: "season" });
    await paid();
    expect(kinds()).toContain("renewal_date_off");
  });

  it("writes nothing twice for one invoice, and a new order for the next", async () => {
    await paid();
    const again = await paid();
    expect(again.followUp).toBeUndefined();
    expect(db.tables.orders).toHaveLength(1);
    expect(mocks.fulfill).toHaveBeenCalledTimes(1);
    await paid({ id: "in_2" });
    expect(db.tables.orders).toHaveLength(2);
  });

  it("finishes an order an earlier delivery left unpaid", async () => {
    db.failNext("orders", "select");
    await expect(paid()).rejects.toThrow();
    await paid();
    expect(db.tables.orders).toHaveLength(1);
  });

  it.each([
    [500, 999, 499],
    [1200, 1200, 0],
  ])("records %i paid and tells the admin", async (amount, list, discount) => {
    await paid({ amount_paid: amount });
    expect(db.tables.orders[0]).toMatchObject({
      amount_cents: amount,
      list_price_cents: list,
      discount_cents: discount,
    });
    expect(kinds()).toContain("renewal_amount_mismatch");
  });

  it.each([
    [
      "the trial's zero invoice",
      { billing_reason: "subscription_create", amount_paid: 0 },
      "not-a-renewal",
    ],
    [
      "another product",
      {
        parent: {
          subscription_details: { subscription: "sub_1", metadata: {} },
        },
      },
      "not-membership",
    ],
    ["an invoice with no subscription", { parent: null }, "not-membership"],
    [
      "an unknown subscription",
      {
        parent: {
          subscription_details: {
            subscription: "sub_x",
            metadata: { product: "ffbeacon_membership" },
          },
        },
      },
      "no-subscription",
    ],
  ])("ignores %s", async (_name, patch, reason) => {
    expect(await paid(patch)).toMatchObject({ handled: false, reason });
    expect(db.tables.orders ?? []).toHaveLength(0);
  });
});

describe("invoice.payment_failed", () => {
  it("marks past due and emails once across retries", async () => {
    await run("invoice.payment_failed", invoice());
    await run("invoice.payment_failed", invoice());
    expect(row()).toMatchObject({ status: "past_due" });
    expect(row().past_due_since).toBe("2027-08-01T12:00:00.000Z");
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(kinds().filter((k) => k === "payment_failed")).toHaveLength(1);
  });

  it("tries the email again after a failed send", async () => {
    mocks.send.mockResolvedValueOnce({
      ok: false,
      skipped: false,
      error: "down",
    });
    await run("invoice.payment_failed", invoice());
    await run("invoice.payment_failed", invoice());
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });
});

describe("customer.subscription.updated", () => {
  it.each([
    ["trialing", "active"],
    ["past_due", "past_due"],
    ["unpaid", "canceled"],
  ])("maps %s to %s", async (from, to) => {
    await run(
      "customer.subscription.updated",
      stripeSub({ status: from, cancel_at_period_end: true }),
    );
    expect(row()).toMatchObject({ status: to, cancel_at_period_end: true });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("never revives a canceled row", async () => {
    seed({ status: "canceled" });
    await run("customer.subscription.updated", stripeSub());
    expect(row().status).toBe("canceled");
  });
});

describe("customer.subscription.deleted", () => {
  const periods = [
    {
      id: "m1",
      user_id: "u1",
      ends_at: "2027-09-01T00:00:00Z",
      revoked_at: null,
    },
  ];

  it.each([
    [{}, "customer", 1],
    [{ status: "past_due" }, "payment_failed", 1],
    [{ status: "canceled", past_due_since: PAID_AT }, "payment_failed", 1],
    [{ status: "canceled", cancel_reason: "admin" }, "admin", 1],
    [{ status: "canceled", cancel_reason: "upgrade" }, "upgrade", 0],
    [{ status: "canceled", cancel_reason: "plan_change" }, "plan_change", 0],
    [{ status: "canceled", cancel_reason: "refund" }, "refund", 0],
  ])("ends %j as %s", async (patch, reason, emails) => {
    seed(patch, periods);
    await run(
      "customer.subscription.deleted",
      stripeSub({ status: "canceled" }),
    );
    await run(
      "customer.subscription.deleted",
      stripeSub({ status: "canceled" }),
    );
    expect(row()).toMatchObject({ status: "canceled", cancel_reason: reason });
    expect(mocks.send).toHaveBeenCalledTimes(emails);
    expect(kinds().filter((k) => k === "subscription_ended")).toHaveLength(1);
  });
});
