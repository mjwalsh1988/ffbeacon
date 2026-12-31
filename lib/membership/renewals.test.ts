import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_COMMERCE_SETTINGS } from "@/lib/commerce/default-settings";
import type { CommerceSettings } from "@/lib/commerce/settings";
import { handleRenewalEvent, type RenewalEvent } from "./renewals";
import { sendMembershipEmail } from "./notify";
import { STRIPE_PRODUCTS } from "./stripe";
import { fakeDb } from "./test-db";
import type { MembershipPlan } from "./types";

const mocks = vi.hoisted(() => ({
  fulfill: vi.fn(),
  send: vi.fn(),
  suspended: vi.fn(),
}));

vi.mock("@/lib/account-tracking/suspension", () => ({ isAccountSuspended: mocks.suspended }));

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
/** The refunds Stripe lists for the payment. */
let refunds: Record<string, unknown>[];
let stripeCalls: string[];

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
    name: string,
    args: Record<string, unknown>,
  ) => {
    // The other call is the customer lookup for the receipt.
    if (name !== "try_mark_order_paid") return { data: [], error: null };
    const order = db.tables.orders.find((o) => o.id === args.p_order_id)!;
    if (order.payment_status === "paid") return { data: false, error: null };
    Object.assign(order, {
      payment_status: "paid",
      paid_at: args.p_paid_at,
      // The column's default, which the stand-in does not fill in.
      refunded_cents: 0,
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

/** The invoice line and the subscription item for a plan, as Stripe sends them. */
const line = (plan: MembershipPlan, amount: number) => ({
  amount,
  pricing: { price_details: { product: STRIPE_PRODUCTS[plan].id } },
});
const item = (plan: MembershipPlan, amount: number) => ({
  current_period_end: seconds("2027-09-01T12:00:00Z"),
  price: { product: STRIPE_PRODUCTS[plan].id, unit_amount: amount },
});

const row = () => db.tables.membership_subscriptions[0];
const kinds = () => (db.tables.membership_events ?? []).map((e) => e.kind);

beforeEach(() => {
  subscription = stripeSub();
  refunds = [];
  stripeCalls = [];
  seed();
  mocks.fulfill.mockReset().mockResolvedValue(null);
  mocks.send.mockReset().mockResolvedValue({ ok: true, id: "re_1" });
  mocks.suspended.mockReset().mockResolvedValue(false);
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string }) => {
      stripeCalls.push(`${init?.method} ${new URL(url).pathname}`);
      if (url.includes("/invoice_payments")) {
        return Response.json({ data: [{ payment: { payment_intent: "pi_1" } }] });
      }
      if (url.includes("/refunds")) return Response.json({ data: refunds });
      if (url.includes("/invoices?")) return Response.json({ data: [] });
      return Response.json(subscription);
    }),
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

describe("a charge with no record that cannot be saved", () => {
  it("asks Stripe to send the event again", async () => {
    db.failNext("membership_events", "insert");
    await expect(
      paid({
        parent: {
          subscription_details: {
            subscription: "sub_x",
            metadata: { product: "ffbeacon_membership" },
          },
        },
      }),
    ).rejects.toThrow("could not be saved");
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

describe("the date a renewal is paid through", () => {
  const end = seconds("2027-08-31T12:00:00Z");
  it.each([
    ["the current line shape", { ...line("monthly", 999), period: { end } }],
    [
      "the older line shape",
      { amount: 999, price: { product: STRIPE_PRODUCTS.monthly.id }, period: { end } },
    ],
  ])("comes from the invoice, in %s", async (_name, billed) => {
    await paid({ lines: { data: [billed] } });
    expect(db.tables.orders[0].context).toMatchObject({
      paidThrough: "2027-08-31T12:00:00.000Z",
    });
  });

  it("is not kept for a season pass, which has its season's dates", async () => {
    seed({ plan: "season" });
    await paid({ lines: { data: [{ ...line("season", 999), period: { end } }] } });
    expect(db.tables.orders[0].context).not.toHaveProperty("paidThrough");
  });
});

describe("a renewal refunded before it was recorded", () => {
  const REFUNDED = "2027-08-01T15:00:00.000Z";
  const refund = (amount: number, status = "succeeded") => ({
    amount,
    status,
    created: seconds(REFUNDED),
  });
  const standing = () => [
    {
      id: "m1",
      user_id: "u1",
      order_id: db.tables.orders[0].id,
      subscription_id: "s1",
      starts_at: PAID_AT,
      ends_at: "2027-09-01T12:00:00Z",
      revoked_at: null,
    },
  ];
  /** The grant is stood in for, so the period it would write is written here. */
  const grants = () =>
    mocks.fulfill.mockImplementation(async () => {
      db.tables.membership_periods = standing();
      return null;
    });

  it("ends as a refunded order with no access and no more charges", async () => {
    refunds = [refund(999)];
    grants();
    const result = await paid();
    expect(db.tables.orders[0]).toMatchObject({
      payment_status: "refunded",
      refunded_cents: 999,
      refunded_at: REFUNDED,
    });
    expect(db.tables.membership_periods[0].revoked_at).toBe(REFUNDED);
    expect(stripeCalls).toContain("DELETE /v1/subscriptions/sub_1");
    expect(row()).toMatchObject({ status: "canceled", cancel_reason: "refund" });
    expect(result.retry).toBeUndefined();
    // One email, about the refund. No receipt and no review code for what was undone.
    db.tables.orders[0].order_number = "FFB-100001";
    await result.followUp?.();
    const emails = db.tables.order_events.filter((e) => e.kind === "email_sent");
    expect(emails.map((e) => (e.data as { template: string }).template)).toEqual(["E8"]);
  });

  it("records a part refund and leaves the access", async () => {
    refunds = [refund(300), refund(200, "failed")];
    grants();
    await paid();
    expect(db.tables.orders[0]).toMatchObject({ payment_status: "paid", refunded_cents: 300 });
    expect(db.tables.membership_periods[0].revoked_at).toBeNull();
    expect(row().status).toBe("active");
  });

  it("asks for a retry when the refunds cannot be read, and the retry records them", async () => {
    refunds = [refund(999)];
    grants();
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      url.includes("/refunds")
        ? Promise.resolve(new Response("down", { status: 500 }))
        : real(url, init),
    );
    const first = await paid();
    expect(first).toMatchObject({ handled: true, retry: true });
    expect(first.followUp).toBeTypeOf("function");
    vi.stubGlobal("fetch", real);
    expect((await paid()).retry).toBeUndefined();
    expect(db.tables.orders[0].payment_status).toBe("refunded");
    expect(db.tables.membership_periods[0].revoked_at).toBe(REFUNDED);
  });
});

describe("a renewal that does not match the row", () => {
  it("records a renewal whose plan is off sale", async () => {
    db.tables.products.forEach((p) => (p.is_active = false));
    await paid();
    expect(db.tables.orders[0]).toMatchObject({ product_id: "p-monthly", payment_status: "paid" });
  });

  it.each([
    ["the current line shape", line("monthly", 799)],
    ["the older line shape", { amount: 799, price: { product: STRIPE_PRODUCTS.monthly.id } }],
  ])("grants the plan that was billed, from %s", async (_name, billed) => {
    seed({ plan: "yearly", renewal_list_cents: 8999, renewal_amount_cents: 8999 });
    subscription = stripeSub({ items: { data: [item("monthly", 799)] } });
    await paid({ amount_paid: 799, lines: { data: [billed] } });
    expect(db.tables.orders[0]).toMatchObject({
      product_id: "p-monthly",
      amount_cents: 799,
      list_price_cents: 799,
      discount_cents: 0,
      context: { plan: "monthly", includedReview: null },
    });
    expect(kinds()).toContain("renewal_plan_mismatch");
    expect(kinds()).not.toContain("renewal_amount_mismatch");
    expect(row()).toMatchObject({ plan: "monthly", renewal_amount_cents: 799 });
  });

  it("grants the year that was billed when the row has already moved to monthly", async () => {
    subscription = stripeSub({ items: { data: [item("monthly", 999)] } });
    await paid({ amount_paid: 8999, lines: { data: [line("yearly", 8999)] } });
    expect(db.tables.orders[0]).toMatchObject({
      product_id: "p-yearly",
      amount_cents: 8999,
      context: { plan: "yearly", includedReview: "premium" },
    });
    expect(row()).toMatchObject({ plan: "monthly", renewal_amount_cents: 999 });
  });
});

describe("a failure after the payment is recorded", () => {
  it("still hands back the emails, and the retry finishes the row", async () => {
    seed({ status: "past_due", past_due_since: PAID_AT });
    db.failNext("membership_subscriptions", "update");
    const first = await paid();
    expect(first).toMatchObject({ handled: true, retry: true });
    expect(first.followUp).toBeTypeOf("function");
    expect(row().status).toBe("past_due");

    const again = await paid();
    expect(again.retry).toBeUndefined();
    expect(again.followUp).toBeUndefined();
    expect(row()).toMatchObject({ status: "active", past_due_since: null });
    expect(db.tables.orders).toHaveLength(1);
  });

  it("does not let an old paid invoice hide a later decline", async () => {
    await paid();
    Object.assign(row(), { status: "past_due", past_due_since: PAID_AT });
    subscription = stripeSub({ status: "past_due" });
    await paid();
    expect(row()).toMatchObject({ status: "past_due", past_due_since: PAID_AT });
  });
});

describe("a Stripe subscription no row names", () => {
  const ROW_ID = "22222222-2222-4222-8222-222222222222";
  const orphan = (metadata: Record<string, string> = {}) => ({
    parent: {
      subscription_details: {
        subscription: "sub_x",
        metadata: { product: "ffbeacon_membership", ...metadata },
      },
    },
  });

  it("finds the row by the id in the metadata and links it", async () => {
    seed({ id: ROW_ID, stripe_subscription_id: null });
    expect(await paid(orphan({ subscription_row_id: ROW_ID }))).toMatchObject({ reason: "renewed" });
    expect(row().stripe_subscription_id).toBe("sub_x");
    expect(db.tables.orders[0]).toMatchObject({ payment_status: "paid", subscription_id: ROW_ID });
  });

  it.each([
    [{ status: "canceled", cancel_reason: "refund", stripe_subscription_id: null }, "subscription_cancel_failed"],
    [{ stripe_subscription_id: "sub_other" }, "renewal_unrecognized"],
  ])("records the payment and tells the admin for a row like %j", async (patch, kind) => {
    seed({ id: ROW_ID, ...patch });
    const before = row().status;
    const result = await paid(orphan({ subscription_row_id: ROW_ID }));
    // The database numbers an order; the stand-in does not.
    db.tables.orders[0].order_number = "FFB-100001";
    await result.followUp?.();
    expect(db.tables.orders[0].payment_status).toBe("paid");
    expect(row().status).toBe(before);
    expect(kinds()).toContain(kind);
    expect(mocks.send.mock.calls.some(([m]) => m.subject.startsWith("[Beacon Plus]"))).toBe(true);
  });

  it("reports a charge with no row at all, once", async () => {
    const first = await paid(orphan({ subscription_row_id: ROW_ID }));
    expect(first).toMatchObject({ handled: false, reason: "no-subscription" });
    await first.followUp?.();
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send.mock.calls[0][0].text).toContain("sub_x");
    const again = await paid(orphan({ subscription_row_id: ROW_ID }));
    expect(again.followUp).toBeUndefined();
    expect(kinds()).toEqual(["renewal_unrecognized"]);
  });
});

describe("invoice.payment_failed", () => {
  // The email names a date only when it is still to come.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(PAID_AT) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("marks past due and emails once across retries", async () => {
    await run("invoice.payment_failed", invoice());
    await run("invoice.payment_failed", invoice());
    expect(row()).toMatchObject({ status: "past_due" });
    expect(row().past_due_since).toBe("2027-08-01T12:00:00.000Z");
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(kinds().filter((k) => k === "payment_failed")).toHaveLength(1);
  });

  it("counts the grace days of a season pass from the decline, not from the season's end", async () => {
    const pass = {
      id: "m1",
      user_id: "u1",
      subscription_id: null,
      order_id: "o1",
      ends_at: "2027-02-01T05:00:00Z",
      revoked_at: null,
    };
    seed({ plan: "season", origin_order_id: "o1" }, [pass]);
    await run("invoice.payment_failed", invoice());
    expect(mocks.send.mock.calls[0][0].text).toContain("Your access continues through August 8, 2027.");
  });

  it("names no date when no paid window stands", async () => {
    await run("invoice.payment_failed", invoice());
    const { text } = mocks.send.mock.calls[0][0];
    expect(text).toContain("You do not have Beacon Plus access right now.");
    expect(text).not.toContain("continues");
  });

  const access = (patch: Record<string, unknown>) => ({
    id: "m1",
    user_id: "u1",
    plan: "monthly",
    subscription_id: "s1",
    order_id: "o1",
    starts_at: "2027-07-01T12:00:00Z",
    ends_at: PAID_AT,
    revoked_at: null,
    ...patch,
  });
  const comp = {
    id: "m2",
    plan: "comp",
    subscription_id: null,
    order_id: null,
    ends_at: "2028-01-01T05:00:00Z",
  };

  it.each([
    ["other access that runs longer", [access({}), access(comp)], "December 31, 2027"],
    [
      "a season pass that starts inside the grace days",
      [access({}), access({ ...comp, plan: "season", starts_at: "2027-08-03T04:00:00Z" })],
      "December 31, 2027",
    ],
    ["the grace days alone", [access({})], "August 8, 2027"],
  ])("gives the true end with %s", async (_name, periods, day) => {
    seed({}, periods);
    await run("invoice.payment_failed", invoice());
    expect(mocks.send.mock.calls[0][0].text).toContain(`Your access continues through ${day}.`);
  });

  it.each([
    ["every period was taken back", [access({ revoked_at: PAID_AT })], PAID_AT],
    ["the notice arrives after the grace days", [access({})], "2027-08-20T12:00:00Z"],
  ])("promises nothing when %s", async (_name, periods, now) => {
    vi.setSystemTime(new Date(now));
    seed({}, periods);
    await run("invoice.payment_failed", invoice());
    expect(mocks.send.mock.calls[0][0].text).toContain("You do not have Beacon Plus access right now.");
  });

  const dispute = (status: "open" | "lost") => ({
    id: "o9",
    user_id: "u1",
    livemode: false,
    dispute_status: status,
    context: { kind: "membership" },
  });

  it.each([
    ["a normal renewal", {}, null, false, "is charged for this payment as soon as you save it"],
    ["a renewal turned off", { cancel_at_period_end: true }, null, false, "Your renewal is off, but this payment can still be tried again"],
    ["a lost chargeback", {}, "lost", false, "We will not charge a new payment method right away"],
    ["an open dispute", {}, "open", false, "A new payment method will not be charged."],
    ["a suspended account", {}, null, true, "This payment can still be tried again. You can cancel"],
    ["a suspended account, renewal off", { cancel_at_period_end: true }, null, true, "This account is suspended."],
    ["a suspended account, cards blocked", {}, "lost", true, "This account is suspended."],
    ["a suspended account, open dispute", {}, "open", true, "This account is suspended."],
  ] as const)("words the email for %s", async (_name, patch, status, suspended, words) => {
    seed(patch);
    if (status) db.tables.orders = [dispute(status)];
    mocks.suspended.mockResolvedValue(suspended);
    await run("invoice.payment_failed", invoice());
    const { text } = mocks.send.mock.calls[0][0];
    expect(text).toContain(words);
    if (suspended) expect(text).not.toMatch(/payment method/i);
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
  ])("maps %s to %s", async (from, to) => {
    subscription = stripeSub({ status: from, cancel_at_period_end: true });
    await run("customer.subscription.updated", subscription);
    expect(row()).toMatchObject({ status: to, cancel_at_period_end: true });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("ends an unpaid subscription at Stripe, with one email", async () => {
    seed({ status: "past_due", past_due_since: PAID_AT });
    subscription = stripeSub({ status: "unpaid" });
    await run("customer.subscription.updated", subscription);
    expect(stripeCalls).toContain("DELETE /v1/subscriptions/sub_1");
    expect(row()).toMatchObject({ status: "canceled", cancel_reason: "payment_failed" });
    expect(row().canceled_at).toBeTruthy();
    // The deleted event that canceling causes.
    await run("customer.subscription.deleted", stripeSub({ status: "canceled" }));
    expect(kinds().filter((k) => k === "subscription_ended")).toHaveLength(1);
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it("asks for a retry when an unpaid subscription cannot be canceled", async () => {
    subscription = stripeSub({ status: "unpaid" });
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      init?.method === "DELETE"
        ? Promise.resolve(new Response("no", { status: 400 }))
        : real(url, init),
    );
    await expect(run("customer.subscription.updated", subscription)).rejects.toThrow("unpaid");
    expect(row()).toMatchObject({ status: "active", cancel_reason: null });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("ends one that is already over at Stripe, dated when it stopped", async () => {
    subscription = stripeSub({ status: "canceled", ended_at: seconds("2027-07-30T12:00:00Z") });
    await run("customer.subscription.updated", stripeSub());
    expect(row()).toMatchObject({
      status: "canceled",
      cancel_reason: "customer",
      canceled_at: "2027-07-30T12:00:00.000Z",
    });
    expect(kinds()).toContain("subscription_ended");
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it("writes what Stripe says now, not what a late event says", async () => {
    seed({ status: "past_due", past_due_since: PAID_AT });
    subscription = stripeSub({ status: "past_due", cancel_at_period_end: true });
    await run("customer.subscription.updated", stripeSub({ status: "active" }));
    expect(row()).toMatchObject({
      status: "past_due",
      past_due_since: PAID_AT,
      cancel_at_period_end: true,
    });
    subscription = stripeSub();
    await run("customer.subscription.updated", stripeSub({ status: "past_due" }));
    expect(row()).toMatchObject({ status: "active", past_due_since: null, cancel_at_period_end: false });
  });

  it("dates a decline that arrives here before payment_failed", async () => {
    subscription = stripeSub({ status: "past_due" });
    await run("customer.subscription.updated", subscription);
    expect(row().past_due_since).toBe("2027-08-01T12:00:00.000Z");
  });

  it("syncs the plan and the amount from the subscription item", async () => {
    seed({ plan: "yearly", renewal_list_cents: 8999, renewal_amount_cents: 8999, coupon_code: "X" });
    subscription = stripeSub({ items: { data: [item("monthly", 999)] } });
    await run("customer.subscription.updated", stripeSub());
    expect(row()).toMatchObject({
      plan: "monthly",
      renewal_list_cents: 999,
      renewal_amount_cents: 999,
      coupon_code: null,
    });
  });

  it("asks for a retry when Stripe cannot be read", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("down", { status: 500 })));
    await expect(run("customer.subscription.updated", stripeSub())).rejects.toThrow();
    expect(row().status).toBe("active");
  });

  it("never revives a canceled row", async () => {
    seed({ status: "canceled" });
    await run("customer.subscription.updated", stripeSub());
    expect(row().status).toBe("canceled");
  });
});

describe("a cancel of ours whose answer was lost", () => {
  /** A drafted invoice waiting; `writes` collects what is posted to it. */
  function draft(stops: boolean) {
    const writes: string[] = [];
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      if (url.includes("/invoices?")) {
        return Promise.resolve(
          stops
            ? Response.json({
                data: [{ id: "in_d", status: "draft", billing_reason: "subscription_cycle" }],
              })
            : new Response("down", { status: 500 }),
        );
      }
      if (url.includes("/invoices/in_d")) {
        writes.push(String(init?.body));
        return Promise.resolve(Response.json({ id: "in_d" }));
      }
      return real(url, init);
    });
    return writes;
  }
  const deleted = () => run("customer.subscription.deleted", stripeSub({ status: "canceled" }));

  it("holds the draft once", async () => {
    seed({ cancel_reason: "customer" });
    const writes = draft(true);
    await deleted();
    await deleted();
    expect(writes).toEqual(["auto_advance=false"]);
    expect(kinds()).not.toContain("subscription_cancel_failed");
  });

  it("notes it and emails the owner when the draft cannot be checked", async () => {
    seed({ cancel_reason: "customer" });
    draft(false);
    await deleted();
    await deleted();
    expect(kinds().filter((k) => k === "subscription_cancel_failed")).toHaveLength(1);
    expect(
      mocks.send.mock.calls.filter(([m]) => m.subject.includes("may still have an invoice")),
    ).toHaveLength(1);
  });

  it.each([
    ["with no reason left on the row", {}, 1],
    ["before the season it was set to stop for", { metadata: { cancel_at: seconds(NEXT_SEASON) } }, 1],
    ["at the season it was set to stop for", { metadata: { cancel_at: seconds(PAID_AT) } }, 0],
  ])("holds or leaves the draft of a renewal that ended %s", async (_when, over, held) => {
    seed(over);
    const writes = draft(true);
    await deleted();
    expect(writes).toHaveLength(held);
  });
});

describe("a leftover cancel reason on a renewal that paid", () => {
  it.each([
    ["customer", null],
    ["payment_failed", null],
    ["upgrade", "upgrade"],
    ["admin", "admin"],
  ])("%s becomes %s", async (before, after) => {
    seed({ status: "past_due", past_due_since: PAID_AT, cancel_reason: before });
    await paid();
    expect(row().cancel_reason ?? null).toBe(after);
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

describe("sendMembershipEmail", () => {
  it("sends once when two runs start together", async () => {
    const args = {
      userId: "u1",
      subscriptionId: "s1",
      template: "membership_ended" as const,
      key: "ended:s1",
      email: { subject: "Ended", html: "", text: "" },
    };
    await Promise.all([sendMembershipEmail(db.client, args), sendMembershipEmail(db.client, args)]);
    await sendMembershipEmail(db.client, args);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    const sent = db.tables.membership_events.filter(
      (e) => (e.data as { status: string }).status === "sent",
    );
    expect(sent).toHaveLength(1);
  });
});

describe("the last monthly charge before a season pass", () => {
  // The season starts 12 days after this charge.
  const cancel_at = seconds("2027-08-13T12:00:00Z");
  const kept = (row: Record<string, unknown> = {}) => seed({ metadata: { cancel_at }, ...row });
  const season = {
    id: "season",
    user_id: "u1",
    plan: "season",
    starts_at: "2027-08-01T04:00:00Z",
    // Far enough off that the real clock is before it.
    ends_at: "2099-02-01T05:00:00Z",
    revoked_at: null,
  };

  it("records the smaller charge as the price, and where its access ends", async () => {
    kept();
    subscription = stripeSub({ cancel_at, items: { data: [{ current_period_end: cancel_at }] } });
    await paid({ amount_paid: 387 });
    expect(db.tables.orders[0]).toMatchObject({
      list_price_cents: 387,
      discount_cents: 0,
      amount_cents: 387,
      context: { accessUntil: "2027-08-13T12:00:00.000Z" },
    });
    expect(kinds()).not.toContain("renewal_amount_mismatch");
    // It will not renew again.
    expect(row().cancel_at_period_end).toBe(true);
  });

  it("promises no renewal after the last part, and no price before it", async () => {
    kept();
    await paid({ amount_paid: 387 });
    expect(db.tables.orders[0].context).toMatchObject({ autoRenew: false, renewalCents: null });

    kept({ metadata: { cancel_at: seconds("2027-09-10T12:00:00Z") } });
    await paid();
    expect(db.tables.orders[0].context).toMatchObject({ autoRenew: true, renewalCents: null });

    kept({ metadata: { cancel_at: seconds("2027-11-10T12:00:00Z") } });
    await paid();
    expect(db.tables.orders[0].context).toMatchObject({ autoRenew: true, renewalCents: 999 });
  });

  it("still reports a short charge that is not the last part", async () => {
    kept({ metadata: { cancel_at: seconds("2027-12-01T12:00:00Z") } });
    await paid({ amount_paid: 387 });
    expect(kinds()).toContain("renewal_amount_mismatch");
  });

  it("sends no ended email when it stops as planned", async () => {
    kept({ metadata: { cancel_at: seconds(PAID_AT) } });
    db.tables.membership_periods = [season];
    await run("customer.subscription.deleted", stripeSub({ status: "canceled" }));
    expect(row()).toMatchObject({ status: "canceled", cancel_reason: "upgrade" });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("emails when it ended early on a declined card, or its season pass was refunded", async () => {
    kept({ status: "past_due" });
    db.tables.membership_periods = [season];
    await run("customer.subscription.deleted", stripeSub({ status: "canceled" }));
    expect(row()).toMatchObject({ cancel_reason: "payment_failed" });
    expect(mocks.send).toHaveBeenCalledTimes(1);

    mocks.send.mockClear();
    kept({ metadata: { cancel_at: seconds(PAID_AT) } });
    db.tables.membership_periods = [{ ...season, revoked_at: PAID_AT }];
    await run("customer.subscription.deleted", stripeSub({ status: "canceled" }));
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });
});
