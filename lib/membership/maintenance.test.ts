/** The hourly membership housekeeping, step by step, on the fake database. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { MAINTENANCE_CAPS, runMembershipMaintenance } from "./maintenance";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "./settings";
import { fakeDb } from "./test-db";
import type { MembershipContext } from "./types";

const h = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  sendPerkCodeEmail: vi.fn(),
  fulfill: vi.fn(),
  cancel: vi.fn(),
  invoices: vi.fn(),
  createSubscription: vi.fn(),
  resendCodes: vi.fn(),
  renewalEvent: vi.fn(),
  followUp: vi.fn(),
}));

vi.mock("@/lib/email/send", () => ({ sendEmail: h.sendEmail }));
vi.mock("@/lib/commerce/orders", () => ({
  customerEmailFor: async () => "member@example.com",
  sendPerkCodeEmail: h.sendPerkCodeEmail,
}));
vi.mock("./fulfill", () => ({ fulfillMembershipOrder: h.fulfill }));
vi.mock("./stripe", () => ({
  CANCEL_REASONS: ["customer", "admin", "payment_failed", "upgrade", "plan_change", "refund"],
  cancelSubscriptionNow: h.cancel,
  cycleInvoices: h.invoices,
  createSubscriptionForOrder: h.createSubscription,
  RENEWAL_WAITING: "renewal_waiting",
}));
vi.mock("./perk-email", () => ({ resendMissedPerkCodeEmails: h.resendCodes }));
vi.mock("./renewals", () => ({ handleRenewalEvent: h.renewalEvent }));
vi.mock("./access", async () => {
  const real = await vi.importActual<typeof import("./access")>("./access");
  return { graceEndsAt: real.graceEndsAt };
});
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(), createAdminClient: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ getIsAdmin: vi.fn() }));

type Row = Record<string, unknown>;

const NOW = new Date("2027-06-15T12:00:00.000Z");
const at = (days: number) => new Date(NOW.getTime() + days * 86_400_000).toISOString();

const context = (over: Partial<MembershipContext> = {}) =>
  ({
    kind: "membership",
    plan: "yearly",
    renewal: false,
    autoRenew: true,
    includedReview: "premium",
    ...over,
  }) as MembershipContext;

const order = (id: string, over: Row = {}, ctx: Partial<MembershipContext> = {}): Row => ({
  id,
  user_id: "u",
  payment_status: "paid",
  payment_method: "stripe",
  paid_at: at(-2),
  subscription_id: null,
  context: context(ctx),
  ...over,
});

const period = (id: string, over: Row = {}): Row => ({
  id,
  user_id: "u",
  plan: "yearly",
  order_id: null,
  subscription_id: null,
  starts_at: at(-300),
  ends_at: at(10),
  revoked_at: null,
  reminders_sent: [],
  updated_at: at(-300),
  ...over,
});

const subscription = (id: string, over: Row = {}): Row => ({
  id,
  user_id: "u",
  plan: "yearly",
  status: "active",
  cancel_at_period_end: false,
  current_period_end: at(20),
  renewal_amount_cents: 8999,
  renewal_reminder_sent_for: null,
  origin_order_id: null,
  stripe_subscription_id: `stripe-${id}`,
  past_due_since: null,
  livemode: true,
  created_at: at(-300),
  ...over,
});

function db(seed: Record<string, Row[]> = {}) {
  return fakeDb({
    orders: [],
    products: [{ id: "p", slug: "team-review-premium", is_active: true }],
    coupons: [],
    membership_periods: [],
    membership_subscriptions: [],
    membership_events: [],
    ...seed,
  });
}

type Db = ReturnType<typeof fakeDb>;
const run = (d: Db) => runMembershipMaintenance(d.client, NOW);
const nothing = {
  fulfilled: 0,
  codeEmails: 0,
  expiryReminders: 0,
  renewalReminders: 0,
  renewalsFound: 0,
  graceEnded: 0,
  cancelsRetried: 0,
  waitingRenewals: 0,
  partial: false,
};
const subjects = () => h.sendEmail.mock.calls.map((c) => c[0].subject as string);

const realKey = process.env.STRIPE_SECRET_KEY;
afterEach(() => {
  process.env.STRIPE_SECRET_KEY = realKey;
});

beforeEach(() => {
  process.env.STRIPE_SECRET_KEY = "sk_live_abc123";
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.sendEmail.mockResolvedValue({ ok: true, id: "e" });
  h.fulfill.mockResolvedValue({ failed: [], perkCode: null, renewal: "created" });
  h.invoices.mockResolvedValue([]);
  h.resendCodes.mockResolvedValue(0);
  h.cancel.mockImplementation(async (_admin, row: Row) => {
    row.status = "canceled";
    return true;
  });
  h.renewalEvent.mockResolvedValue({ handled: true, followUp: h.followUp });
});

describe("runMembershipMaintenance", () => {
  it("does nothing when there is nothing to do", async () => {
    expect(await run(db())).toEqual(nothing);
    expect(h.fulfill).not.toHaveBeenCalled();
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it("stops at the deadline and says so", async () => {
    const d = db({ membership_periods: [period("a")] });
    const result = await runMembershipMaintenance(d.client, NOW, Date.now() - 1);
    expect(result).toEqual({ ...nothing, partial: true });
  });

  it("runs the other steps when one fails", async () => {
    const d = db({
      membership_periods: [period("a")],
      membership_subscriptions: [subscription("s", { user_id: "other" })],
    });
    d.failNext("orders", "select");
    await expect(run(d)).rejects.toThrow("membership fulfillment: boom");
    expect(subjects()).toHaveLength(2);
  });
});

describe("fulfillment repair", () => {
  const whole = {
    membership_periods: [
      period("p1", { order_id: "o1", ends_at: at(300) }),
    ],
    coupons: [{ id: "c1", source_order_id: "o1" }],
    membership_subscriptions: [subscription("s1", { origin_order_id: "o1", current_period_end: at(300) })],
  };

  it("leaves a complete order alone", async () => {
    await run(db({ orders: [order("o1")], ...whole }));
    expect(h.fulfill).not.toHaveBeenCalled();
  });

  it.each([
    ["period", { ...whole, membership_periods: [] }],
    ["review code", { ...whole, coupons: [] }],
    ["renewal", { ...whole, membership_subscriptions: [] }],
    [
      "confirmed renewal",
      { ...whole, membership_subscriptions: [subscription("s1", { origin_order_id: "o1", status: "pending" })] },
    ],
  ])("reruns an order missing its %s", async (_what, seed) => {
    const result = await run(db({ orders: [order("o1")], ...seed }));
    expect(h.fulfill).toHaveBeenCalledWith(expect.anything(), "o1");
    expect(result.fulfilled).toBe(1);
  });

  it("reruns an order whose last run failed at a step, until one completes", async () => {
    const d = db({
      orders: [order("o1")],
      ...whole,
      membership_events: [
        { id: "1", order_id: "o1", kind: "fulfillment_failed", created_at: at(-2) },
      ],
    });
    h.fulfill.mockResolvedValueOnce({ failed: ["code"], perkCode: null, renewal: "existing" });
    expect((await run(d)).fulfilled).toBe(0);
    expect((await run(d)).fulfilled).toBe(1);
    expect(d.tables.membership_events.at(-1)).toMatchObject({ kind: "fulfillment_completed" });
    d.tables.membership_events.at(-1)!.created_at = at(-1);
    expect((await run(d)).fulfilled).toBe(0);
    expect(h.fulfill).toHaveBeenCalledTimes(2);
  });

  it("skips what a rerun cannot or must not finish", async () => {
    const d = db({
      orders: [
        order("conflict"),
        order("refunded", { payment_status: "refunded" }),
        order("old", { paid_at: at(-31) }),
        order("fresh", { paid_at: NOW.toISOString() }),
        order("revoked"),
        order("no-card"),
      ],
      coupons: [{ id: "c", source_order_id: "no-card" }],
      membership_periods: [
        period("r", { order_id: "revoked", ends_at: at(300), revoked_at: at(-1) }),
        period("n", { order_id: "no-card", ends_at: at(300) }),
      ],
      membership_events: [
        { id: "1", order_id: "conflict", kind: "credit_conflict" },
        { id: "2", order_id: "no-card", kind: "renewal_no_card" },
      ],
    });
    await run(d);
    expect(h.fulfill).not.toHaveBeenCalled();
  });

  it("emails a code only when this run made it", async () => {
    const code = { code: "PLUSX", expiresAt: null, reviewName: "Premium Review" };
    h.fulfill
      .mockResolvedValueOnce({ failed: [], perkCode: { ...code, created: true }, renewal: "created" })
      .mockResolvedValueOnce({ failed: [], perkCode: { ...code, created: false }, renewal: "created" });
    await run(db({ orders: [order("o1"), order("o2", { paid_at: at(-1) })] }));
    expect(h.sendPerkCodeEmail).toHaveBeenCalledTimes(1);
    expect(h.sendPerkCodeEmail.mock.calls[0][1]).toBe("o1");
  });

  it("caps a run, oldest first, with repeat failures last", async () => {
    const orders = Array.from({ length: 1200 }, (_, i) =>
      order(`o${i}`, { paid_at: new Date(NOW.getTime() - 86_400_000 + i * 1000).toISOString() }),
    );
    const d = db({
      orders,
      membership_events: [{ id: "1", order_id: "o0", kind: "fulfillment_failed" }],
    });
    await run(d);
    expect(h.fulfill).toHaveBeenCalledTimes(MAINTENANCE_CAPS.fulfill);
    expect(h.fulfill.mock.calls[0][1]).toBe("o1");
  });

  it("goes on after one order throws, and reports it", async () => {
    h.fulfill.mockRejectedValueOnce(new Error("bad order"));
    const d = db({ orders: [order("o1"), order("o2", { paid_at: at(-1) })] });
    await expect(run(d)).rejects.toThrow("bad order");
    expect(h.fulfill).toHaveBeenCalledTimes(2);
  });
});

describe("review code emails", () => {
  it("sends the missed ones after the fulfillment step, within the cap", async () => {
    h.resendCodes.mockResolvedValue(3);
    expect((await run(db({ orders: [order("o1")] }))).codeEmails).toBe(3);
    expect(h.resendCodes).toHaveBeenCalledWith(expect.anything(), {
      now: NOW,
      cap: MAINTENANCE_CAPS.codeEmails,
      outOfTime: expect.any(Function),
    });
    expect(h.fulfill.mock.invocationCallOrder[0]).toBeLessThan(
      h.resendCodes.mock.invocationCallOrder[0],
    );
  });

  it("does not stop the other steps when it fails", async () => {
    h.resendCodes.mockRejectedValue(new Error("no codes"));
    const d = db({ membership_periods: [period("a")] });
    await expect(run(d)).rejects.toThrow("membership review code emails: no codes");
    expect(subjects()).toHaveLength(1);
  });
});

describe("expiry reminders", () => {
  it("sends each reminder once", async () => {
    const d = db({ membership_periods: [period("a")] });
    expect((await run(d)).expiryReminders).toBe(1);
    expect((await run(d)).expiryReminders).toBe(0);
    expect(h.sendEmail).toHaveBeenCalledTimes(1);
    expect(d.tables.membership_periods[0].reminders_sent).toEqual(["expiry-14"]);
    const later = await runMembershipMaintenance(d.client, new Date(at(8)));
    expect(later.expiryReminders).toBe(1);
    expect(d.tables.membership_periods[0].reminders_sent).toEqual(["expiry-14", "expiry-3"]);
  });

  it("reminds a one-month period at three days only", async () => {
    const monthly = (days: number) =>
      db({ membership_periods: [period("a", { plan: "monthly", ends_at: at(days) })] });
    expect((await run(monthly(10))).expiryReminders).toBe(0);
    expect((await run(monthly(2))).expiryReminders).toBe(1);
  });

  it.each([
    ["touching", at(10)],
    ["after a gap", at(40)],
  ])("says nothing to a member who paid for a later period, %s", async (_what, startsAt) => {
    const d = db({
      membership_periods: [period("a"), period("b", { starts_at: startsAt, ends_at: at(400) })],
    });
    expect((await run(d)).expiryReminders).toBe(0);
    expect(h.sendEmail).not.toHaveBeenCalled();
  });

  it("says nothing while a renewal will run, and reminds once it is turned off", async () => {
    const seed = (cancel: boolean) =>
      db({
        membership_periods: [period("a")],
        membership_subscriptions: [
          subscription("s", { cancel_at_period_end: cancel, current_period_end: at(100) }),
        ],
      });
    expect((await run(seed(false))).expiryReminders).toBe(0);
    expect((await run(seed(true))).expiryReminders).toBe(1);
    expect(h.sendEmail.mock.calls[0][0].text).toContain("You canceled renewal.");
  });

  it("tells a member with no card renewal to pay again or use a card", async () => {
    await run(db({ membership_periods: [period("a")] }));
    expect(h.sendEmail.mock.calls[0][0].text).toContain("switch to a card");
  });

  it("tries again after a failed send", async () => {
    h.sendEmail.mockResolvedValueOnce({ ok: false, skipped: false, error: "down" });
    const d = db({ membership_periods: [period("a")] });
    expect((await run(d)).expiryReminders).toBe(0);
    expect((await run(d)).expiryReminders).toBe(1);
  });

  it("caps a run and takes the rest next time, past a full page", async () => {
    const d = db({
      membership_periods: Array.from({ length: 1100 }, (_, i) =>
        period(`p${i}`, { user_id: `u${i}` }),
      ),
    });
    expect((await run(d)).expiryReminders).toBe(MAINTENANCE_CAPS.expiryReminders);
    expect((await run(d)).expiryReminders).toBe(MAINTENANCE_CAPS.expiryReminders);
  });
});

describe("renewal reminders", () => {
  it("states the amount once for each renewal date", async () => {
    const d = db({ membership_subscriptions: [subscription("s")] });
    expect((await run(d)).renewalReminders).toBe(1);
    expect(h.sendEmail.mock.calls[0][0].text).toContain("$89.99");
    expect((await run(d)).renewalReminders).toBe(0);
    d.tables.membership_subscriptions[0].current_period_end = at(21);
    expect((await run(d)).renewalReminders).toBe(1);
  });

  it("skips monthly, canceled renewals and dates further out", async () => {
    const d = db({
      membership_subscriptions: [
        subscription("m", { plan: "monthly" }),
        subscription("c", { user_id: "c", cancel_at_period_end: true }),
        subscription("f", { user_id: "f", current_period_end: at(22) }),
      ],
    });
    expect((await run(d)).renewalReminders).toBe(0);
  });
});

describe("the other Stripe mode", () => {
  it("leaves test orders and renewals alone on the live site", async () => {
    const test = { livemode: false };
    const d = db({
      orders: [order("o1", test)],
      membership_subscriptions: [
        subscription("reminder", test),
        subscription("late", { ...test, user_id: "b", status: "past_due", past_due_since: at(-30) }),
        subscription("missed", { ...test, user_id: "c", current_period_end: at(-1) }),
      ],
      membership_events: [
        { id: "1", kind: "subscription_cancel_failed", subscription_id: "missed", created_at: at(-1) },
      ],
    });
    expect(await run(d)).toEqual(nothing);
    expect(h.fulfill).not.toHaveBeenCalled();
    expect(h.cancel).not.toHaveBeenCalled();
    expect(h.invoices).not.toHaveBeenCalled();
    expect(h.sendEmail).not.toHaveBeenCalled();
  });
});

describe("missed renewals", () => {
  const paid = { id: "in_1", status: "paid", created: 1, status_transitions: { paid_at: 5 } };
  // Stripe's "updated" event arrived and moved the date on; "paid" never did.
  const seed = (over: Row = {}, periodOver: Row = {}) =>
    db({
      membership_periods: [
        period("a", { subscription_id: "s", ends_at: at(-1), ...periodOver }),
      ],
      membership_subscriptions: [subscription("s", { current_period_end: at(300), ...over })],
    });

  it("records a paid renewal whose event never arrived", async () => {
    h.invoices.mockResolvedValue([paid, { id: "in_0", status: "open", created: 0 }]);
    const d = seed();
    expect((await run(d)).renewalsFound).toBe(1);
    expect(h.renewalEvent).toHaveBeenCalledTimes(1);
    expect(h.renewalEvent.mock.calls[0][1]).toMatchObject({
      type: "invoice.paid",
      created: 5,
      data: { object: { id: "in_1" } },
    });
    expect(h.followUp).toHaveBeenCalledTimes(1);
    expect(d.tables.membership_events[0]).toMatchObject({ kind: "renewal_found" });
  });

  it("goes by the subscription's own date as well", async () => {
    const d = seed({ current_period_end: at(-1) }, { ends_at: at(100) });
    await run(d);
    expect(h.invoices).toHaveBeenCalledWith("stripe-s");
  });

  it("leaves a recorded payment alone", async () => {
    h.invoices.mockResolvedValue([paid]);
    const d = seed();
    d.tables.orders.push({ id: "r", stripe_invoice_id: "in_1", payment_status: "paid" });
    expect((await run(d)).renewalsFound).toBe(0);
    expect(h.renewalEvent).not.toHaveBeenCalled();
  });

  it.each([
    ["inside three hours", {}, { ends_at: new Date(NOW.getTime() - 7_200_000).toISOString() }],
    ["between seasons", { plan: "season" }, { plan: "season", season_year: 2026, ends_at: at(-130) }],
  ])("does not ask Stripe %s", async (_what, over, periodOver) => {
    await run(seed(over, periodOver));
    expect(h.invoices).not.toHaveBeenCalled();
  });

  it("asks once more when the row was not brought in line", async () => {
    h.invoices.mockResolvedValue([paid]);
    h.renewalEvent.mockResolvedValueOnce({ handled: true, followUp: h.followUp, retry: true });
    h.renewalEvent.mockResolvedValueOnce({ handled: true });
    expect((await run(seed())).renewalsFound).toBe(1);
    expect(h.renewalEvent).toHaveBeenCalledTimes(2);
    expect(h.followUp).toHaveBeenCalledTimes(1);
  });

  it("reports a payment the handler would not take", async () => {
    h.invoices.mockResolvedValue([paid]);
    h.renewalEvent.mockResolvedValue({ handled: false, reason: "not-membership" });
    await expect(run(seed())).rejects.toThrow("not recorded: not-membership");
  });

  it("caps a run and takes others the next hour", async () => {
    const d = db({
      membership_subscriptions: Array.from({ length: 40 }, (_, i) =>
        subscription(`s${i}`, { user_id: `u${i}`, current_period_end: at(-1) }),
      ),
    });
    await run(d);
    expect(h.invoices).toHaveBeenCalledTimes(MAINTENANCE_CAPS.missedRenewals);
    await runMembershipMaintenance(d.client, new Date(NOW.getTime() + 3_600_000));
    expect(new Set(h.invoices.mock.calls.map((c) => c[0])).size).toBe(40);
  });
});

/** Fails every cancel for some hours in a row, and counts the renewals tried. */
async function expectEveryRow(d: Db, hours: number, rows: number) {
  h.cancel.mockResolvedValue(false);
  for (let hour = 0; hour < hours; hour += 1) {
    const now = new Date(NOW.getTime() + hour * 3_600_000);
    await expect(runMembershipMaintenance(d.client, now)).rejects.toThrow("could not");
  }
  expect(new Set(h.cancel.mock.calls.map((c) => (c[1] as Row).id)).size).toBe(rows);
}

describe("grace end", () => {
  const late = (days: number, over: Row = {}) =>
    subscription("s", { status: "past_due", past_due_since: at(-days), ...over });

  it("ends a renewal past its grace days, once", async () => {
    const d = db({
      membership_periods: [period("a", { subscription_id: "s", ends_at: at(-8) })],
      membership_subscriptions: [late(8)],
    });
    h.cancel.mockImplementation(async () => {
      d.tables.membership_subscriptions[0].status = "canceled";
      return true;
    });
    expect((await run(d)).graceEnded).toBe(1);
    expect(h.cancel.mock.calls[0][2]).toBe("payment_failed");
    expect(h.renewalEvent.mock.calls[0][1]).toMatchObject({
      type: "customer.subscription.deleted",
      data: { object: { id: "stripe-s" } },
    });
    expect(h.followUp).toHaveBeenCalledTimes(1);
    expect((await run(d)).graceEnded).toBe(0);
    expect(h.cancel).toHaveBeenCalledTimes(1);
  });

  it("counts the grace days from now when the decline was never recorded", async () => {
    const d = db({
      membership_periods: [period("a", { subscription_id: "s", ends_at: at(-150) })],
      membership_subscriptions: [late(0, { past_due_since: null })],
    });
    expect((await run(d)).graceEnded).toBe(0);
    expect(h.cancel).not.toHaveBeenCalled();
    expect(d.tables.membership_subscriptions[0].past_due_since).toBe(NOW.toISOString());
  });

  it("waits out the grace days, counted from the decline for a season pass", async () => {
    const d = db({
      membership_periods: [period("a", { subscription_id: "s", ends_at: at(-150) })],
      membership_subscriptions: [late(3)],
    });
    expect((await run(d)).graceEnded).toBe(0);
  });

  it("caps a run", async () => {
    const d = db({
      membership_subscriptions: Array.from({ length: 30 }, (_, i) =>
        subscription(`s${i}`, { user_id: `u${i}`, status: "past_due", past_due_since: at(-30) }),
      ),
    });
    expect((await run(d)).graceEnded).toBe(MAINTENANCE_CAPS.graceEnded);
  });

  it("reaches every row in turn when they all keep failing", async () => {
    const d = db({
      membership_subscriptions: Array.from({ length: 40 }, (_, i) =>
        subscription(`s${i}`, { user_id: `u${i}`, status: "past_due", past_due_since: at(-30) }),
      ),
    });
    await expectEveryRow(d, 2, 40);
  });
});

describe("cancel retry", () => {
  const failed = (id: string, subscriptionId: string): Row => ({
    id,
    kind: "subscription_cancel_failed",
    subscription_id: subscriptionId,
    created_at: at(-1),
  });
  const seed = (n: number) =>
    db({
      membership_events: Array.from({ length: n }, (_, i) => failed(`e${i}`, `s${i}`)),
      membership_subscriptions: Array.from({ length: n }, (_, i) =>
        subscription(`s${i}`, { user_id: `u${i}`, current_period_end: at(300) }),
      ),
    });

  it("cancels a renewal still live, once", async () => {
    const d = seed(1);
    d.tables.membership_events.push(failed("again", "s0"));
    h.cancel.mockImplementation(async () => {
      d.tables.membership_subscriptions[0].status = "canceled";
      const done = { kind: "subscription_canceled", subscription_id: "s0", created_at: at(0) };
      d.tables.membership_events.push({ id: "done", ...done });
      return true;
    });
    expect((await run(d)).cancelsRetried).toBe(1);
    expect((await run(d)).cancelsRetried).toBe(0);
    expect(h.cancel).toHaveBeenCalledTimes(1);
    expect(h.cancel.mock.calls[0][2]).toBe("refund");
  });

  it("reaches every failed cancel in turn when they all keep failing", async () => {
    await expectEveryRow(seed(30), 3, 30);
  });

  it("keeps the reason of the failed cancel", async () => {
    const d = seed(1);
    d.tables.membership_events[0].data = { reason: "upgrade" };
    await run(d);
    expect(h.cancel.mock.calls[0][2]).toBe("upgrade");
  });

  it("finds the renewal of a failure that names only the order", async () => {
    const d = seed(2);
    d.tables.membership_events = [
      { ...failed("a", ""), subscription_id: null, order_id: "first" },
      { ...failed("b", ""), subscription_id: null, order_id: "renewal" },
    ];
    d.tables.membership_subscriptions[0].origin_order_id = "first";
    d.tables.orders.push({ id: "renewal", subscription_id: "s1" });
    expect((await run(d)).cancelsRetried).toBe(2);
  });

  it("retries a canceled renewal only while its failure is the last word", async () => {
    const d = seed(1);
    d.tables.membership_subscriptions[0].status = "canceled";
    const canceled = { kind: "subscription_canceled", subscription_id: "s0" };
    d.tables.membership_events.push({ ...canceled, id: "before", created_at: at(-2) });
    expect((await run(d)).cancelsRetried).toBe(1);
    d.tables.membership_events.push({ ...canceled, id: "after", created_at: NOW.toISOString() });
    expect((await run(d)).cancelsRetried).toBe(0);
  });

  it("caps a run and reports one Stripe still refuses", async () => {
    h.cancel.mockResolvedValue(false);
    await expect(run(seed(15))).rejects.toThrow("still could not cancel");
    expect(h.cancel).toHaveBeenCalledTimes(MAINTENANCE_CAPS.cancelRetries);
  });
});

describe("a season renewal waiting for monthly to stop", () => {
  const seed = () =>
    db({
      // Fifty days old, past the repair step's look-back.
      orders: [order("o", { paid_at: at(-50), livemode: true }, { plan: "season" })],
      membership_events: [
        { id: "e", order_id: "o", user_id: "u", kind: "renewal_waiting", created_at: at(-50) },
      ],
    });
  const over = (d: Db) => d.tables.membership_events.filter((e) => e.kind === "renewal_wait_over");

  it("asks again every hour until monthly has gone, then once", async () => {
    const d = seed();
    h.createSubscription.mockReset().mockResolvedValue("waiting");
    expect(await run(d)).toMatchObject({ waitingRenewals: 0 });
    expect(over(d)).toHaveLength(0);

    h.createSubscription.mockResolvedValue("created");
    expect(await run(d)).toMatchObject({ waitingRenewals: 1 });
    expect(over(d)).toEqual([expect.objectContaining({ order_id: "o", data: { result: "created" } })]);

    await run(d);
    expect(h.createSubscription).toHaveBeenCalledTimes(2);
  });

  it("tries again after a failure, and leaves the other mode alone", async () => {
    const d = seed();
    h.createSubscription.mockReset().mockRejectedValue(new Error("stripe down"));
    await expect(run(d)).rejects.toThrow("waiting renewals");
    expect(over(d)).toHaveLength(0);

    h.createSubscription.mockReset();
    d.tables.orders[0].livemode = false;
    await run(d);
    expect(h.createSubscription).not.toHaveBeenCalled();
  });

  it("is not taken for an unfinished order", async () => {
    const d = seed();
    h.fulfill.mockReset();
    h.createSubscription.mockReset().mockResolvedValue("waiting");
    d.tables.orders[0].paid_at = at(-2);
    d.tables.membership_periods.push(period("p", { order_id: "o" }));
    d.tables.coupons.push({ id: "c", source_order_id: "o" });
    await run(d);
    expect(h.fulfill).not.toHaveBeenCalled();
  });
});
