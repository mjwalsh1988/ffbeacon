/** The hourly membership housekeeping, step by step, on the fake database. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { DEFAULT_MEMBERSHIP_SETTINGS } from "./default-settings";
import { MAINTENANCE_CAPS, runMembershipMaintenance } from "./maintenance";
import { issuePerkCodeForOrder } from "./perk-codes";
import { reviewCodeExpiry } from "./review-code-life";
import type { Order } from "@/lib/commerce/types";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "./settings";
import { fakeDb } from "./test-db";
import type { MembershipContext } from "./types";

const h = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  sendPerkCodeEmail: vi.fn(),
  fulfill: vi.fn(),
  cancel: vi.fn(),
  hold: vi.fn(),
  invoices: vi.fn(),
  createSubscription: vi.fn(),
  resendCodes: vi.fn(),
  renewalEvent: vi.fn(),
  followUp: vi.fn(),
  revoke: vi.fn(),
  subscription: vi.fn(),
  customers: vi.fn(),
}));

vi.mock("@/lib/email/send", () => ({ sendEmail: h.sendEmail }));
vi.mock("@/lib/commerce/orders", () => ({
  CHARGEBACK_NOTE: "Chargeback lost",
  customerEmailFor: async () => "member@example.com",
  sendPerkCodeEmail: h.sendPerkCodeEmail,
}));
vi.mock("@/lib/commerce/customers", () => ({ lookupCustomersStrict: h.customers }));
vi.mock("@/lib/stripe/client", async (original) => ({
  ...(await original<typeof import("@/lib/stripe/client")>()),
  retrieveSubscription: h.subscription,
}));
vi.mock("./grants", () => ({ revokePeriodForOrder: h.revoke }));
vi.mock("./fulfill", () => ({ fulfillMembershipOrder: h.fulfill }));
vi.mock("./stripe", () => ({
  CANCEL_REASONS: ["customer", "admin", "payment_failed", "upgrade", "plan_change", "refund"],
  cancelSubscriptionNow: h.cancel,
  cancelRenewal: h.hold,
  resumeHeldRenewal: async () => "changed",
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
    replacesPeriodIds: [],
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
  memberEmails: 0,
  expiryReminders: 0,
  renewalReminders: 0,
  renewalsFound: 0,
  renewalsCorrected: 0,
  graceEnded: 0,
  cancelsRetried: 0,
  refundsFinished: 0,
  waitingRenewals: 0,
  adminAlerts: 0,
  codesMade: 0,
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
  h.revoke.mockResolvedValue(true);
  h.subscription.mockResolvedValue({ ok: true, data: { status: "active", livemode: true } });
  h.customers.mockImplementation(
    async (_admin, ids: string[]) => new Map(ids.map((id) => [id, { email: "member@example.com" }])),
  );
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
    // The chargeback holds read the orders first.
    d.failNext("orders", "select");
    d.failNext("orders", "select");
    await expect(run(d)).rejects.toThrow("membership fulfillment: boom");
    expect(subjects()).toHaveLength(2);
  });
});

describe("admin alerts that never went out", () => {
  const event = (id: string, kind: string, data: Row, over: Row = {}): Row => ({
    id,
    kind,
    order_id: "o1",
    data,
    created_at: at(-1),
    ...over,
  });
  const unpaid = { adminEmailed: false };
  const unrecognized = event(
    "u",
    "renewal_unrecognized",
    { ...unpaid, invoiceId: "in_9", stripeSubscriptionId: "sub_9", paidCents: 799, userId: null },
    { order_id: null },
  );
  /** A complete order, so the fulfillment step has nothing to do. */
  const seed = (events: Row[], over: Record<string, Row[]> = {}) =>
    db({
      orders: [order("o1", { order_number: "FFB-1", paid_at: at(-40) })],
      membership_events: events,
      membership_subscriptions: [subscription("m", { plan: "monthly" })],
      ...over,
    });
  const owed = (d: Db) => d.tables.membership_events.map((e) => (e.data as Row).adminEmailed);

  it("sends each kind once, and leaves an older event alone", async () => {
    const d = seed([
      event("a", "code_not_issued", { ...unpaid, slug: "team-review-premium" }),
      event("b", "smaller_renewal_left", { ...unpaid }),
      unrecognized,
      event("c", "smaller_renewal_left", {}),
    ]);
    expect((await run(d)).adminAlerts).toBe(3);
    expect(subjects().map((s) => s.replace("[Beacon Plus] ", "")).sort()).toEqual([
      "A paid member is owed a review code",
      "A renewal was charged with no membership on record",
      "A season pass was paid for while monthly still renews",
    ]);
    expect(owed(d)).toEqual([true, true, true, undefined]);
    expect((await run(d)).adminAlerts).toBe(0);
    expect(h.sendEmail).toHaveBeenCalledTimes(3);
  });

  it("keeps an alert owed while the email fails", async () => {
    h.sendEmail.mockResolvedValue({ ok: false, error: "down" });
    const d = seed([unrecognized]);
    expect((await run(d)).adminAlerts).toBe(0);
    expect(owed(d)).toEqual([false]);
    h.sendEmail.mockResolvedValue({ ok: true, id: "e" });
    expect((await run(d)).adminAlerts).toBe(1);
  });

  it("closes without an email an alert the order no longer needs", async () => {
    const code = seed([event("a", "code_not_issued", { ...unpaid, slug: "x" })], {
      coupons: [{ id: "c", code: "PLUS1", source_order_id: "o1" }],
    });
    await run(code);
    const refunded = seed([event("b", "smaller_renewal_left", { ...unpaid })]);
    refunded.tables.orders[0].payment_status = "refunded";
    await run(refunded);
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect([...owed(code), ...owed(refunded)]).toEqual([null, null]);
  });

  const left = () => event("b", "smaller_renewal_left", { ...unpaid });
  const noCode = () => event("a", "code_not_issued", { ...unpaid, slug: "x" });

  it("leaves a fresh event to the request that wrote it", async () => {
    const d = seed([{ ...unrecognized, created_at: at(-1 / 288) }]);
    expect((await run(d)).adminAlerts).toBe(0);
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(owed(d)).toEqual([false]);
  });

  it("closes a code alert once the order's access has ended", async () => {
    const d = seed([noCode()], {
      membership_periods: [period("p", { order_id: "o1", revoked_at: at(-1) })],
    });
    await run(d);
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(owed(d)).toEqual([null]);
  });

  it.each([
    ["is gone", []],
    ["is off", [subscription("m", { plan: "monthly", cancel_at_period_end: true })]],
    ["is set to stop", [subscription("m", { plan: "monthly", metadata: { cancel_at: 1 } })]],
    ["is another plan", [subscription("m")]],
  ])("closes the monthly alert when monthly %s", async (_what, rows) => {
    const d = seed([left()], { membership_subscriptions: rows as Row[] });
    await run(d);
    expect(subjects().join()).not.toContain("monthly still renews");
    expect(owed(d)[0]).toBeNull();
  });

  it("still sends it while a held monthly renewal may charge again", async () => {
    const d = seed([left()], {
      membership_subscriptions: [
        subscription("m", { plan: "monthly", cancel_at_period_end: true, renewal_held_at: at(-1) }),
      ],
    });
    expect((await run(d)).adminAlerts).toBe(1);
  });

  it("leaves a test purchase's alerts alone", async () => {
    const test = { ...unrecognized, data: { ...(unrecognized.data as Row), livemode: false } };
    const d = seed([left(), test], {
      orders: [order("o1", { order_number: "FFB-1", livemode: false })],
    });
    await run(d);
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(owed(d)).toEqual([false, false]);
  });

  it("sends nothing while the event cannot be written", async () => {
    const d = seed([unrecognized]);
    d.failNext("membership_events", "update");
    await expect(run(d)).rejects.toThrow("not marked");
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(owed(d)).toEqual([false]);
  });

  it("records a failed mark after a sent email", async () => {
    const d = seed([unrecognized]);
    h.sendEmail.mockImplementation(async () => {
      d.failNext("membership_events", "update");
      return { ok: true, id: "e" };
    });
    await expect(run(d)).rejects.toThrow("not marked");
  });

  it("does not put back an account id removed while the email was sent", async () => {
    const d = seed([{ ...unrecognized, data: { ...(unrecognized.data as Row), userId: "u" } }]);
    h.sendEmail.mockImplementation(async () => {
      delete (d.tables.membership_events[0].data as Row).userId;
      return { ok: true, id: "e" };
    });
    await run(d);
    expect(d.tables.membership_events[0].data).not.toHaveProperty("userId");
    expect(owed(d)).toEqual([true]);
  });

  it("closes a code alert whose account is gone", async () => {
    const d = seed([noCode()], {
      orders: [order("o1", { order_number: "FFB-1", user_id: null, paid_at: at(-40) })],
    });
    await run(d);
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(owed(d)).toEqual([null]);
  });

  it("sends no more than the cap in a run", async () => {
    const many = Array.from({ length: MAINTENANCE_CAPS.adminAlerts + 5 }, (_, i) => ({
      ...unrecognized,
      id: `u${i}`,
    }));
    expect((await run(seed(many))).adminAlerts).toBe(MAINTENANCE_CAPS.adminAlerts);
  });
});

describe("a review code still owed", () => {
  const owed = (days: number, over: Row = {}, more: Record<string, Row[]> = {}) =>
    db({
      orders: [order("o1", { order_number: "FFB-1", paid_at: at(-days), ...over }, { autoRenew: false, replacesPeriodIds: [] })],
      membership_periods: [period("p", { order_id: "o1", ends_at: at(100) })],
      membership_events: [
        { id: "1", order_id: "o1", kind: "code_not_issued", data: {}, created_at: at(-days) },
      ],
      ...more,
    });
  const expiry = reviewCodeExpiry(NOW, DEFAULT_MEMBERSHIP_SETTINGS).toISOString();

  it.each([31, 200])("is made %s days after the payment, once, counted from today", async (days) => {
    const d = owed(days);
    expect((await run(d)).codesMade).toBe(1);
    expect((await run(d)).codesMade).toBe(0);
    expect(d.tables.coupons).toHaveLength(1);
    expect(d.tables.coupons[0]).toMatchObject({ source_order_id: "o1", expires_at: expiry });
    expect(h.sendPerkCodeEmail).toHaveBeenCalledTimes(1);
    expect(h.fulfill).not.toHaveBeenCalled();
  });

  it("is made once when two runs overlap", async () => {
    const d = owed(200);
    await Promise.all([run(d), run(d)]);
    expect(d.tables.coupons).toHaveLength(1);
    expect(h.sendPerkCodeEmail).toHaveBeenCalledTimes(1);
  });

  it("is found with no event saved", async () => {
    expect((await run(owed(60, {}, { membership_events: [] }))).codesMade).toBe(1);
  });

  it("finishes switching off the earlier code on a later run", async () => {
    const upgrade = order(
      "o1",
      { order_number: "FFB-1", paid_at: at(-60) },
      { autoRenew: false, replacesPeriodIds: ["old"] },
    );
    const d = owed(60, {}, {
      orders: [upgrade],
      membership_periods: [
        period("old", { order_id: "o0", revoked_at: at(-60) }),
        period("p", { order_id: "o1", ends_at: at(300) }),
      ],
      coupons: [{ id: "basic", code: "A", source_order_id: "o0", is_active: true }],
    });
    const basic = () => d.tables.coupons.find((c) => c.id === "basic")!.is_active;
    d.failNext("coupons", "update");
    await expect(run(d)).rejects.toThrow("still on");
    expect(basic()).toBe(true);
    expect(d.tables.coupons).toHaveLength(2);
    await run(d);
    expect(basic()).toBe(false);
    const writes = d.log.filter((l) => l.op !== "select").length;
    await run(d);
    expect(d.log.filter((l) => l.op !== "select")).toHaveLength(writes);
    expect(h.sendPerkCodeEmail).toHaveBeenCalledTimes(1);
  });

  it("is not made for a pass credited to an upgrade that left it running", async () => {
    const season = order(
      "o1",
      { order_number: "S", paid_at: at(-60) },
      { autoRenew: false, plan: "season", includedReview: "premium" },
    );
    const upgrade = order(
      "o2",
      { order_number: "Y", paid_at: at(-50) },
      { autoRenew: false, replacesPeriodIds: ["p"] },
    );
    const d = owed(60, {}, {
      orders: [season, upgrade],
      membership_periods: [
        period("p", { order_id: "o1", ends_at: at(50) }),
        period("q", { order_id: "o2", ends_at: at(300) }),
      ],
      coupons: [{ id: "c", code: "A", source_order_id: "o2", is_active: true }],
      membership_events: [{ id: "d", order_id: "o2", kind: "code_swap_done", created_at: at(-50) }],
    });
    expect((await run(d)).codesMade).toBe(0);
    expect(d.tables.coupons).toHaveLength(1);
    const made = d.tables.orders[0] as unknown as Order;
    expect(
      await issuePerkCodeForOrder(d.client, made, DEFAULT_MEMBERSHIP_SETTINGS, NOW),
    ).toBeNull();
  });

  it("does not call the swap done while an unpaid order holds the earlier code", async () => {
    const upgrade = order(
      "o1",
      { order_number: "FFB-1", paid_at: at(-60) },
      { autoRenew: false, replacesPeriodIds: ["old"] },
    );
    const d = owed(60, {}, {
      orders: [upgrade, { id: "r", coupon_id: "basic", payment_status: "unpaid" }],
      membership_periods: [
        period("old", { order_id: "o0", revoked_at: at(-60) }),
        period("p", { order_id: "o1", ends_at: at(300) }),
      ],
      coupons: [{ id: "basic", code: "A", source_order_id: "o0", is_active: true }],
    });
    const done = () => d.tables.membership_events.filter((e) => e.kind === "code_swap_done");
    await run(d);
    expect(done()).toHaveLength(0);
    d.tables.orders[1].payment_status = "cancelled";
    await run(d);
    expect(d.tables.coupons.find((c) => c.id === "basic")!.is_active).toBe(false);
    expect(done()).toHaveLength(1);
  });

  it("gets somewhere in each run the deadline cuts short, on every page", async () => {
    const orders = Array.from({ length: 150 }, (_, i) =>
      order(
        `o${i}`,
        { order_number: `${i}`, paid_at: new Date(NOW.getTime() - 60 * 86_400_000 + i).toISOString() },
        { autoRenew: false },
      ),
    );
    // One owed on each page.
    const d = owed(60, {}, {
      orders,
      membership_periods: ["o0", "o120"].map((id) =>
        period(`p-${id}`, { order_id: id, ends_at: at(100) }),
      ),
    });
    for (const hour of [0, 1]) {
      const deadline = Date.now() + 45_000;
      h.sendPerkCodeEmail.mockImplementation(async () => {
        vi.spyOn(Date, "now").mockReturnValue(deadline + 1);
      });
      const later = new Date(NOW.getTime() + hour * 3_600_000);
      await runMembershipMaintenance(d.client, later, deadline);
      vi.mocked(Date.now).mockRestore();
    }
    expect(d.tables.coupons.map((c) => c.source_order_id).sort()).toEqual(["o0", "o120"]);
  });

  it("is not made when the access is removed earlier in the same run", async () => {
    const two = ["o1", "o2"].map((id, i) =>
      order(id, { order_number: id, paid_at: at(-60 + i) }, { autoRenew: false, replacesPeriodIds: [] }),
    );
    const d = owed(60, {}, {
      orders: two,
      membership_periods: two.map((o, i) => period(`p${i}`, { order_id: o.id, ends_at: at(100) })),
    });
    h.sendPerkCodeEmail.mockImplementation(async (_admin, id: string) => {
      const other = d.tables.membership_periods.find((p) => p.order_id !== id)!;
      other.revoked_at = at(0);
    });
    expect((await run(d)).codesMade).toBe(1);
    expect(d.tables.coupons).toHaveLength(1);
  });

  it("is noted under an open dispute, and made once when it is won 75 days later", async () => {
    const d = owed(2, { dispute_status: "open" }, { membership_events: [] });
    const made = d.tables.orders[0] as unknown as Order;
    await issuePerkCodeForOrder(d.client, made, DEFAULT_MEMBERSHIP_SETTINGS, NOW);
    await issuePerkCodeForOrder(d.client, made, DEFAULT_MEMBERSHIP_SETTINGS, NOW);
    expect(d.tables.membership_events.map((e) => e.kind)).toEqual(["code_waiting_dispute"]);
    // No repair slot is spent on it while the dispute is open.
    await run(d);
    expect(h.fulfill).not.toHaveBeenCalled();
    Object.assign(d.tables.orders[0], { dispute_status: "won", paid_at: at(-77) });
    expect((await run(d)).codesMade).toBe(1);
    expect(d.tables.coupons).toHaveLength(1);
  });

  it.each<[string, Row, Record<string, Row[]>]>([
    ["a refunded order", { payment_status: "refunded" }, {}],
    ["a canceled order", { payment_status: "cancelled" }, {}],
    ["an open dispute", { dispute_status: "open" }, {}],
    ["a lost dispute", { dispute_status: "lost" }, {}],
    ["a deleted account", { user_id: null }, {}],
    ["a test purchase", { livemode: false }, {}],
    ["access that was ended", {}, { membership_periods: [period("p", { order_id: "o1", revoked_at: at(-1) })] }],
    ["a product that is off", {}, { products: [] }],
  ])("is not made for %s", async (_what, over, more) => {
    const d = owed(31, over, more);
    expect((await run(d)).codesMade).toBe(0);
    expect(d.tables.coupons).toHaveLength(0);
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
        { id: "2", order_id: "no-card", kind: "renewal_no_card" },
      ],
    });
    await run(d);
    expect(h.fulfill).not.toHaveBeenCalled();
  });

  it("does not ask again for a renewal refused after a lost chargeback", async () => {
    const seed = (events: Row[]) =>
      db({ orders: [order("o1")], ...whole, membership_subscriptions: [], membership_events: events });
    await run(seed([{ id: "1", order_id: "o1", kind: "renewal_card_blocked", created_at: at(-1) }]));
    expect(h.fulfill).not.toHaveBeenCalled();
    await run(seed([]));
    expect(h.fulfill).toHaveBeenCalledTimes(1);
  });

  describe("a monthly charge inside a season pass", () => {
    const month = { plan: "monthly", renewal: true, includedReview: null } as const;
    const seed = (data: Row, passOver: Row = {}) =>
      db({
        orders: [order("o1", {}, month)],
        membership_periods: [period("pass", { plan: "season", ends_at: at(200), ...passOver })],
        membership_events: [
          { id: "1", order_id: "o1", kind: "monthly_inside_season", period_id: "pass", data, created_at: at(-1) },
        ],
      });

    it("is left alone once the admin was emailed and the pass stands", async () => {
      await run(seed({ adminEmailed: true }));
      expect(h.fulfill).not.toHaveBeenCalled();
    });

    it("runs again while the email is owed, or once the pass was taken back", async () => {
      await run(seed({}));
      expect(h.fulfill).toHaveBeenCalledTimes(1);
      await run(seed({ adminEmailed: true }, { revoked_at: at(-1) }));
      expect(h.fulfill).toHaveBeenCalledTimes(2);
    });
  });

  it("reruns a renewal order whose grant died before its dates were written", async () => {
    const seed = (windowStartsAt: string | null) =>
      db({
        orders: [order("o1", {}, { plan: "monthly", renewal: true, includedReview: null, windowStartsAt })],
        membership_periods: [period("p1", { order_id: "o1", ends_at: at(300) })],
      });
    await run(seed(at(-2)));
    expect(h.fulfill).not.toHaveBeenCalled();
    await run(seed(null));
    expect(h.fulfill).toHaveBeenCalledTimes(1);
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

  it("tries a credit conflict again until it completes", async () => {
    const d = db({
      orders: [order("o1")],
      membership_events: [
        { id: "1", order_id: "o1", kind: "credit_conflict", created_at: at(-2) },
      ],
    });
    h.fulfill.mockResolvedValueOnce({ failed: ["access"], perkCode: null, renewal: null });
    expect((await run(d)).fulfilled).toBe(0);
    expect((await run(d)).fulfilled).toBe(1);
    expect(d.tables.membership_events.at(-1)).toMatchObject({ kind: "fulfillment_completed" });
  });

  describe("an order that waits for a chargeback to close", () => {
    const waiting = (more: Row[] = []) =>
      db({
        // Paid 45 days ago, past the look-back.
        orders: [order("o1", { paid_at: at(-45) })],
        membership_events: [
          { id: "1", order_id: "o1", kind: "credit_disputed", created_at: at(-45) },
          ...more,
        ],
      });

    it("is tried however long ago it was paid, until it is granted", async () => {
      const d = waiting();
      h.fulfill.mockResolvedValueOnce({ failed: ["grant"], perkCode: null, renewal: null });
      expect((await run(d)).fulfilled).toBe(0);
      expect((await run(d)).fulfilled).toBe(1);
      expect(d.tables.membership_events.at(-1)).toMatchObject({ kind: "fulfillment_completed" });
    });

    it("is with the admin once it is a credit conflict, or once refunded", async () => {
      await run(waiting([{ id: "2", order_id: "o1", kind: "credit_conflict", created_at: at(-5) }]));
      const refunded = waiting();
      refunded.tables.orders[0].payment_status = "refunded";
      await run(refunded);
      expect(h.fulfill).not.toHaveBeenCalled();
    });

    it("keeps trying an old credit conflict the admin was never emailed about", async () => {
      const conflict = (adminEmailed?: boolean) => ({
        id: "2",
        order_id: "o1",
        kind: "credit_conflict",
        data: { adminEmailed },
        created_at: at(-5),
      });
      await run(waiting([conflict(true)]));
      await run(waiting([conflict(undefined)]));
      expect(h.fulfill).not.toHaveBeenCalled();
      await run(waiting([conflict(false)]));
      expect(h.fulfill).toHaveBeenCalledTimes(1);
    });

    it("is read once when it is recent too", async () => {
      const d = waiting();
      d.tables.orders[0].paid_at = at(-2);
      await run(d);
      expect(h.fulfill).toHaveBeenCalledTimes(1);
    });
  });

  const failure = (id: string): Row => ({
    id: `e-${id}`,
    order_id: id,
    kind: "fulfillment_failed",
    created_at: at(-1),
  });
  const ids = (n: number, name: string) => Array.from({ length: n }, (_, i) => `${name}${i}`);

  it("puts an order with no access ahead of ones that keep failing at something else", async () => {
    const stuck = ids(MAINTENANCE_CAPS.fulfill, "stuck");
    const d = db({
      orders: [
        ...stuck.map((id) => order(id, { paid_at: at(-9) })),
        order("no-access", { paid_at: at(-1) }),
      ],
      membership_periods: stuck.map((id) =>
        period(`p-${id}`, { user_id: id, order_id: id, ends_at: at(300) }),
      ),
      membership_events: [...stuck, "no-access"].map(failure),
    });
    h.fulfill.mockResolvedValue({ failed: ["code"], perkCode: null, renewal: "existing" });
    await run(d);
    expect(h.fulfill.mock.calls[0][1]).toBe("no-access");
    expect(h.fulfill).toHaveBeenCalledTimes(MAINTENANCE_CAPS.fulfill);
  });

  it("reaches every order in turn when they all keep failing", async () => {
    const noAccess = ids(16, "a");
    const other = ids(4, "b");
    const d = db({
      orders: [...noAccess, ...other].map((id) => order(id)),
      membership_periods: other.map((id) =>
        period(`p-${id}`, { user_id: id, order_id: id, ends_at: at(300) }),
      ),
      membership_events: [...noAccess, ...other].map(failure),
    });
    h.fulfill.mockResolvedValue({ failed: ["access"], perkCode: null, renewal: null });
    for (const hour of [0, 1]) {
      await runMembershipMaintenance(d.client, new Date(NOW.getTime() + hour * 3_600_000));
    }
    expect(new Set(h.fulfill.mock.calls.map((c) => c[1])).size).toBe(20);
  });

  it("reads only the columns it needs of each paid order", async () => {
    const d = db({ orders: [order("o1")] });
    const from = d.client.from.bind(d.client);
    const columns: unknown[] = [];
    d.client.from = ((table: string) => {
      const builder = from(table as "orders");
      const select = builder.select.bind(builder);
      builder.select = ((...args: Parameters<typeof select>) => {
        if (table === "orders") columns.push(args[0]);
        return select(...args);
      }) as typeof builder.select;
      return builder;
    }) as typeof d.client.from;
    await run(d);
    expect(columns.length).toBeGreaterThan(0);
    expect(columns).not.toContain("*");
    expect(columns.join()).not.toContain("metadata");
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

  it("does not send a member back to card payment after a lost chargeback", async () => {
    const d = db({ membership_periods: [period("a")] });
    d.tables.orders.push({
      id: "lost",
      user_id: d.tables.membership_periods[0].user_id,
      livemode: null,
      dispute_id: "dp_1",
      dispute_status: "lost",
      context: { kind: "membership" },
    });
    expect((await run(d)).expiryReminders).toBe(1);
    const { text } = h.sendEmail.mock.calls[0][0];
    expect(text).toContain("Beacon Plus card and bank purchases and renewals are off on this account.");
    expect(text).not.toContain("pay by card or bank so it renews");
  });

  it("tells a member with no card renewal to pay again or use a card", async () => {
    await run(db({ membership_periods: [period("a")] }));
    expect(h.sendEmail.mock.calls[0][0].text).toContain("pay by card or bank so it renews");
  });

  it("tries again after a failed send", async () => {
    h.sendEmail.mockResolvedValueOnce({ ok: false, skipped: false, error: "down" });
    const d = db({ membership_periods: [period("a")] });
    expect((await run(d)).expiryReminders).toBe(0);
    expect((await run(d)).expiryReminders).toBe(1);
  });

  it("gives the claim back when the address could not be read", async () => {
    h.customers.mockRejectedValueOnce(new Error("lookup failed"));
    const d = db({ membership_periods: [period("a")] });
    await expect(run(d)).rejects.toThrow("lookup failed");
    expect(d.tables.membership_periods[0].reminders_sent).toEqual([]);
    expect((await run(d)).expiryReminders).toBe(1);
  });

  it("neither counts nor claims a reminder on a server with no email set up", async () => {
    h.sendEmail.mockResolvedValue({ ok: false, skipped: true });
    const d = db({ membership_periods: [period("a")] });
    expect((await run(d)).expiryReminders).toBe(0);
    expect(d.tables.membership_periods[0].reminders_sent).toEqual([]);
    expect(d.tables.membership_events).toHaveLength(0);
  });

  it("asks once about an account with no address, and does not count it", async () => {
    h.customers.mockResolvedValue(new Map());
    const d = db({ membership_periods: [period("a")] });
    expect((await run(d)).expiryReminders).toBe(0);
    expect((await run(d)).expiryReminders).toBe(0);
    expect(h.customers).toHaveBeenCalledTimes(1);
    expect(h.sendEmail).not.toHaveBeenCalled();
  });

  it("reaches the one who will not renew past 1,100 who will, in few reads", async () => {
    const n = 1100;
    const members = Array.from({ length: n }, (_, i) => `u${i}`);
    const d = db({
      membership_periods: [
        ...members.map((id) => period(`p-${id}`, { user_id: id, ends_at: at(9) })),
        period("last", { user_id: "leaving" }),
      ],
      membership_subscriptions: [
        ...members.map((id) =>
          subscription(`s-${id}`, { user_id: id, plan: "season", current_period_end: at(180) }),
        ),
        subscription("refunded", { user_id: "refunded", current_period_end: at(180) }),
      ],
      membership_events: [
        {
          id: "e",
          kind: "subscription_cancel_failed",
          subscription_id: "refunded",
          created_at: at(-1),
        },
      ],
    });
    expect(await run(d)).toMatchObject({ expiryReminders: 1, cancelsRetried: 1, partial: false });
    expect(h.customers).toHaveBeenCalledWith(expect.anything(), ["leaving"]);
    expect(d.log.length).toBeLessThan(80);
    // The money comes before the emails.
    expect(h.cancel.mock.invocationCallOrder[0]).toBeLessThan(
      h.sendEmail.mock.invocationCallOrder[0],
    );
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

describe("renewal reminders, by what changes", () => {
  const text = () => h.sendEmail.mock.calls[0][0].text as string;
  const one = (sub: Row, paid: Row) =>
    db({
      membership_subscriptions: [subscription("s", sub)],
      membership_periods: [period("p", { subscription_id: "s", ...paid })],
    });

  it("gives the claim back when the address could not be read", async () => {
    h.customers.mockRejectedValueOnce(new Error("lookup failed"));
    const d = db({ membership_subscriptions: [subscription("s")] });
    await expect(run(d)).rejects.toThrow("lookup failed");
    expect(d.tables.membership_subscriptions[0].renewal_reminder_sent_for).toBeNull();
    expect((await run(d)).renewalReminders).toBe(1);
  });

  it("gives the claim back when the send failed", async () => {
    h.sendEmail.mockResolvedValueOnce({ ok: false, skipped: false, error: "down" });
    const d = db({ membership_subscriptions: [subscription("s")] });
    expect((await run(d)).renewalReminders).toBe(0);
    expect(d.tables.membership_subscriptions[0].renewal_reminder_sent_for).toBeNull();
    expect((await run(d)).renewalReminders).toBe(1);
  });

  it("reminds a yearly member moving to monthly, as the change it is", async () => {
    const d = one(
      { plan: "monthly", renewal_amount_cents: 999 },
      { plan: "yearly", ends_at: at(20) },
    );
    expect((await run(d)).renewalReminders).toBe(1);
    expect(subjects()[0]).toContain("plan changes on");
    expect(text()).toContain("Your yearly membership ends");
    expect(text()).toContain("Your monthly membership starts");
    expect(text()).toContain("$9.99");
    expect((await run(d)).renewalReminders).toBe(0);
  });

  it("does not tell a yearly member moving to a season pass that one renews", async () => {
    await run(
      one({ plan: "season", renewal_amount_cents: 4499 }, { plan: "yearly", ends_at: at(18) }),
    );
    expect(text()).toContain("Your season pass starts");
    expect(text()).not.toContain("renews");
  });

  it("says nothing to a monthly member whose monthly has started", async () => {
    const d = one({ plan: "monthly" }, { plan: "yearly", ends_at: at(-10) });
    d.tables.membership_periods.push(
      period("m", { plan: "monthly", subscription_id: "s", ends_at: at(20) }),
    );
    expect((await run(d)).renewalReminders).toBe(0);
  });

  it("states the days without access before a season pass renews", async () => {
    await run(one({ plan: "season" }, { plan: "season", season_year: 2026, ends_at: at(-130) }));
    expect(text()).toContain("Your access ended");
    expect(text()).toContain("It starts again");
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

  it("does not ask about a month whose charge fell inside a season pass", async () => {
    const charged = (created_at: string, end = at(20)) => {
      const d = seed({ plan: "monthly", current_period_end: end }, { plan: "monthly" });
      const event = { id: "e", kind: "monthly_inside_season", subscription_id: "s", created_at };
      d.tables.membership_events.push(event);
      return d;
    };
    await run(charged(at(-10)));
    expect(h.invoices).not.toHaveBeenCalled();
    // An event from an earlier month says nothing of this one.
    await run(charged(at(-45)));
    expect(h.invoices).toHaveBeenCalledTimes(1);
    // The next charge is late.
    await run(charged(at(-10), at(-1)));
    expect(h.invoices).toHaveBeenCalledTimes(2);
  });

  it("leaves a recorded payment alone", async () => {
    h.invoices.mockResolvedValue([paid]);
    const d = seed();
    d.tables.orders.push({ id: "r", stripe_invoice_id: "in_1", payment_status: "paid" });
    expect((await run(d)).renewalsFound).toBe(0);
    const types = h.renewalEvent.mock.calls.map((c) => (c[1] as { type: string }).type);
    expect(types).toEqual(["customer.subscription.updated"]);
  });

  /** What the renewals handler would write, for these three. */
  const becomes = (d: Db, status: string) =>
    h.renewalEvent.mockImplementation(async () => {
      d.tables.membership_subscriptions[0].status = status;
      return { handled: true, followUp: h.followUp };
    });

  it("records a decline whose event was lost, with its email", async () => {
    const open = { id: "in_2", status: "open", created: 2 };
    h.invoices.mockResolvedValue([open]);
    h.subscription.mockResolvedValue({ ok: true, data: { status: "past_due", livemode: true } });
    const d = seed({ current_period_end: at(-1) });
    becomes(d, "past_due");
    // Counted from now, so the grace step of this run leaves it alone.
    d.tables.membership_subscriptions[0].past_due_since = NOW.toISOString();
    expect(await run(d)).toMatchObject({ renewalsCorrected: 1, graceEnded: 0 });
    expect(h.renewalEvent.mock.calls.map((c) => c[1])).toMatchObject([
      { type: "invoice.payment_failed", data: { object: open } },
      { type: "customer.subscription.updated", data: { object: { id: "stripe-s" } } },
    ]);
    expect(h.followUp).toHaveBeenCalledTimes(2);
    expect(d.tables.membership_events.at(-1)).toMatchObject({ kind: "renewal_corrected" });

    // Known now, so the member is not told again.
    h.renewalEvent.mockClear();
    expect((await run(d)).renewalsCorrected).toBe(0);
    const types = h.renewalEvent.mock.calls.map((c) => (c[1] as { type: string }).type);
    expect(types).toEqual(["customer.subscription.updated"]);
  });

  it("records an ending whose event was lost, once", async () => {
    h.subscription.mockResolvedValue({ ok: true, data: { status: "canceled", livemode: true } });
    const d = seed({ current_period_end: at(-1), cancel_at_period_end: true });
    becomes(d, "canceled");
    expect((await run(d)).renewalsCorrected).toBe(1);
    expect(h.followUp).toHaveBeenCalledTimes(1);
    await run(d);
    expect(h.subscription).toHaveBeenCalledTimes(1);
  });

  it("reports a late renewal Stripe could not read", async () => {
    h.subscription.mockResolvedValue({ ok: false, reason: "error", detail: "stripe 500" });
    await expect(run(seed())).rejects.toThrow("could not read a renewal that is late");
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
    const ended = h.renewalEvent.mock.calls
      .map((c) => c[1] as { type: string })
      .filter((event) => event.type === "customer.subscription.deleted");
    expect(ended).toHaveLength(1);
    expect(ended[0]).toMatchObject({ data: { object: { id: "stripe-s" } } });
    expect((await run(d)).graceEnded).toBe(0);
    expect(h.cancel).toHaveBeenCalledTimes(1);
  });

  const paidLate = { id: "in_1", status: "paid", created: 1, status_transitions: { paid_at: 5 } };
  /** Past its grace days, and not late by any date step 3 goes by. */
  const overdue = () =>
    db({
      membership_periods: [period("a", { subscription_id: "s", ends_at: at(-8) })],
      membership_subscriptions: [late(8)],
    });
  /** Step 3 sees nothing, as when its cap or its time ran out. */
  const onlyGraceSees = (invoices: Row[]) =>
    h.invoices.mockResolvedValueOnce([]).mockResolvedValue(invoices);

  it("records a payment Stripe took and does not end the renewal", async () => {
    onlyGraceSees([paidLate]);
    expect(await run(overdue())).toMatchObject({ graceEnded: 0, renewalsFound: 1 });
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it("still ends one whose only paid invoices are already on record", async () => {
    h.invoices.mockResolvedValue([paidLate]);
    const d = overdue();
    d.tables.orders.push({ id: "r", stripe_invoice_id: "in_1", payment_status: "paid" });
    expect((await run(d)).graceEnded).toBe(1);
  });

  it("leaves one the webhook has just brought back", async () => {
    const d = overdue();
    h.invoices.mockResolvedValueOnce([]).mockImplementation(async () => {
      d.tables.membership_subscriptions[0].status = "active";
      return [];
    });
    expect((await run(d)).graceEnded).toBe(0);
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it("waits for the next hour when the invoices cannot be read", async () => {
    h.invoices.mockResolvedValueOnce([]).mockRejectedValue(new Error("stripe down"));
    await expect(run(overdue())).rejects.toThrow("grace end s: stripe down");
    expect(h.cancel).not.toHaveBeenCalled();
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

  const turnedOn = (days: number): Row => ({
    id: `on${days}`,
    kind: "renewal_turned_on",
    subscription_id: "s0",
    created_at: at(days),
  });

  it.each([
    ["the member's own stop", { reason: "customer" }, 0],
    ["a lost chargeback's stop", { reason: "refund", cause: "chargeback_lost" }, 0],
    ["a refund's", { reason: "refund" }, 1],
    ["an upgrade's", { reason: "upgrade" }, 1],
  ])("after the renewal is turned back on, %s is retried or not", async (_what, data, retried) => {
    const d = seed(1);
    d.tables.membership_events[0].data = data;
    d.tables.membership_events.push(turnedOn(-0.5));
    expect((await run(d)).cancelsRetried).toBe(retried);
  });

  it("still retries a stop that failed after the renewal was turned on", async () => {
    const d = seed(1);
    d.tables.membership_events[0].data = { reason: "customer" };
    d.tables.membership_events.push(turnedOn(-2));
    expect((await run(d)).cancelsRetried).toBe(1);
  });

  /** Paid at -0.5 with a card added at `added`. The failed stop is from -1. */
  const newCard = (added: number): Row => ({
    id: "card",
    kind: "renewal_paid_new_card",
    subscription_id: "s0",
    created_at: at(-0.5),
    data: { outcome: "paid", cardAddedAt: at(added) },
  });

  it.each([
    ["added after the member's own stop", { reason: "customer" }, -0.6, 0],
    ["added before the member's own stop", { reason: "customer" }, -1.5, 1],
    ["added after a refund", { reason: "refund" }, -0.6, 1],
  ])("after a payment with a card %s, the stop is retried or not", async (_what, data, added, retried) => {
    const d = seed(1);
    d.tables.membership_events[0].data = data;
    d.tables.membership_events.push(newCard(added));
    expect((await run(d)).cancelsRetried).toBe(retried);
  });

  it.each([
    ["active", 0],
    ["past_due", 1],
  ])("after a refused new card, a renewal now %s is left on or not", async (status, retried) => {
    const d = seed(1);
    Object.assign(d.tables.membership_subscriptions[0], { status, past_due_since: at(-1) });
    d.tables.membership_events[0].data = { reason: "customer" };
    const card = newCard(-0.6);
    d.tables.membership_events.push({
      ...card,
      data: { ...(card.data as Row), outcome: "declined" },
    });
    expect((await run(d)).cancelsRetried).toBe(retried);
  });

  it("drops both stops of one lost chargeback, and keeps the renewal on in the refunds step", async () => {
    const d = seed(1);
    d.tables.membership_subscriptions[0].origin_order_id = "o";
    d.tables.orders.push(
      order("o", { payment_status: "refunded", refunded_at: at(-1), refund_note: "Chargeback lost" }),
    );
    const data = { reason: "refund", cause: "chargeback_lost" };
    d.tables.membership_events = [
      { ...failed("hold", "s0"), order_id: "o", created_at: at(-1.01), data },
      { ...failed("order", "s0"), order_id: "o", data },
      turnedOn(-0.5),
    ];
    expect(await run(d)).toMatchObject({ cancelsRetried: 0, refundsFinished: 0 });
    expect(h.revoke).not.toHaveBeenCalled();
    expect(d.tables.membership_subscriptions[0].status).toBe("active");
  });

  // Chargeback lost, then the renewal turned on or not, then a repeat run fails at -1.
  it.each([
    ["turned on between the two", "active", turnedOn(-2), 0],
    ["turned on before the chargeback", "active", turnedOn(-4), 1],
    ["never turned on", "active", null, 1],
    // Something still runs at Stripe, so a canceled one goes by the failure's own date.
    ["ended between the two", "canceled", { ...turnedOn(-2), kind: "subscription_canceled" }, 1],
  ])("a lost chargeback's stop that failed again later: %s", async (_what, status, event, retried) => {
    const d = seed(1);
    d.tables.membership_subscriptions[0].status = status;
    d.tables.membership_events[0].data = {
      reason: "refund",
      cause: "chargeback_lost",
      chargebackAt: at(-3),
    };
    if (event) d.tables.membership_events.push(event);
    expect((await run(d)).cancelsRetried).toBe(retried);
  });

  it("still owes an earlier refund's when a later stop was taken back", async () => {
    const d = seed(1);
    d.tables.membership_events[0].data = { reason: "refund" };
    d.tables.membership_events.push(
      { ...failed("own", "s0"), created_at: at(-0.75), data: { reason: "customer" } },
      turnedOn(-0.5),
    );
    expect((await run(d)).cancelsRetried).toBe(1);
    expect(h.cancel.mock.calls[0][2]).toBe("refund");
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

describe("refunds left unfinished", () => {
  const refunded = (id: string, over: Row = {}) =>
    order(id, { payment_status: "refunded", refunded_at: at(-1), refund_note: null, ...over });
  const revokes = (d: Db) =>
    h.revoke.mockImplementation(async (_admin, id: string) => {
      for (const p of d.tables.membership_periods) if (p.order_id === id) p.revoked_at = at(0);
      for (const c of d.tables.coupons) if (c.source_order_id === id) c.is_active = false;
      for (const s of d.tables.membership_subscriptions) {
        if (s.origin_order_id === id) s.status = "canceled";
      }
      return true;
    });
  const failed = (id: string, over: Row = {}): Row => ({
    id: `e-${id}`,
    order_id: id,
    kind: "revoke_failed",
    created_at: at(-1),
    ...over,
  });

  it.each([
    ["access", { membership_periods: [period("p", { order_id: "o", ends_at: at(300) })] }],
    ["review code", { coupons: [{ id: "c", source_order_id: "o", is_active: true }] }],
    [
      "renewal",
      {
        membership_subscriptions: [
          subscription("s", { origin_order_id: "o", current_period_end: at(300) }),
        ],
      },
    ],
  ])("takes back the %s of a refunded order, once", async (_what, seed) => {
    const d = db({ orders: [refunded("o")], ...seed });
    revokes(d);
    expect((await run(d)).refundsFinished).toBe(1);
    expect((await run(d)).refundsFinished).toBe(0);
    expect(h.revoke).toHaveBeenCalledTimes(1);
    expect(h.revoke).toHaveBeenCalledWith(expect.anything(), "o", "refund", at(-1));
  });

  it("takes back a renewal the cancel retry no longer has, once its order is refunded", async () => {
    const d = db({
      orders: [refunded("o")],
      membership_subscriptions: [subscription("s", { origin_order_id: "o", current_period_end: at(300) })],
      membership_events: [
        {
          id: "own",
          kind: "subscription_cancel_failed",
          order_id: "o",
          subscription_id: "s",
          data: { reason: "customer" },
          created_at: at(-3),
        },
        { id: "on", kind: "renewal_turned_on", subscription_id: "s", created_at: at(-2) },
      ],
    });
    revokes(d);
    expect(await run(d)).toMatchObject({ cancelsRetried: 0, refundsFinished: 1 });
  });

  it("finds the renewal of a refunded renewal order", async () => {
    const d = db({
      orders: [refunded("o", { subscription_id: "s", refund_note: "Chargeback lost" })],
      membership_subscriptions: [subscription("s", { current_period_end: at(300) })],
    });
    h.revoke.mockImplementation(async () => {
      d.tables.membership_subscriptions[0].status = "canceled";
      return true;
    });
    expect((await run(d)).refundsFinished).toBe(1);
    expect(h.revoke.mock.calls[0][2]).toBe("dispute");
  });

  const lost = { refund_note: "Chargeback lost" };
  const kept = (days: number): Row => ({
    id: "on",
    kind: "renewal_turned_on",
    subscription_id: "s",
    created_at: at(days),
  });

  it.each([
    ["a lost chargeback, turned on since", lost, -0.5, 0],
    ["a lost chargeback, turned on before", lost, -2, 1],
    ["a refund, turned on since", {}, -0.5, 1],
  ])("ends or leaves the renewal of %s", async (_what, over, on, finished) => {
    const d = db({
      orders: [refunded("o", over)],
      membership_subscriptions: [subscription("s", { origin_order_id: "o", current_period_end: at(300) })],
      membership_events: [kept(on)],
    });
    revokes(d);
    expect((await run(d)).refundsFinished).toBe(finished);
  });

  it("ends a renewal turned on after a lost chargeback once its order is refunded", async () => {
    const d = db({
      orders: [refunded("o")],
      membership_subscriptions: [subscription("s", { origin_order_id: "o", current_period_end: at(300) })],
      membership_events: [
        failed("o", {
          kind: "subscription_cancel_failed",
          subscription_id: "s",
          created_at: at(-3),
          data: { reason: "refund", cause: "chargeback_lost" },
        }),
        kept(-2),
      ],
    });
    revokes(d);
    expect(await run(d)).toMatchObject({ cancelsRetried: 0, refundsFinished: 1 });
  });

  it("tries a recorded failure again until it completes, and says so once", async () => {
    const d = db({ orders: [refunded("o")], membership_events: [failed("o")] });
    h.revoke.mockResolvedValueOnce(false);
    await expect(run(d)).rejects.toThrow("could not be fully taken back");
    expect((await run(d)).refundsFinished).toBe(1);
    expect(d.tables.membership_events.at(-1)).toMatchObject({
      kind: "revoke_completed",
      order_id: "o",
      user_id: "u",
    });
    d.tables.membership_events.at(-1)!.created_at = NOW.toISOString();
    expect((await run(d)).refundsFinished).toBe(0);
    expect(h.revoke).toHaveBeenCalledTimes(2);
  });

  it("leaves finished, old, fresh and other mode refunds alone", async () => {
    const d = db({
      orders: [
        refunded("finished"),
        refunded("old", { refunded_at: at(-31) }),
        refunded("fresh", { refunded_at: NOW.toISOString() }),
        refunded("test", { livemode: false }),
      ],
      membership_periods: ["old", "fresh", "test"].map((id) =>
        period(`p-${id}`, { user_id: id, order_id: id, ends_at: at(300) }),
      ),
    });
    expect(await run(d)).toEqual(nothing);
    expect(h.revoke).not.toHaveBeenCalled();
  });

  it("leaves a renewal whose cancel failed to the cancel retry", async () => {
    const d = db({
      orders: [refunded("o")],
      membership_subscriptions: [
        subscription("s", { origin_order_id: "o", current_period_end: at(300) }),
      ],
      membership_events: [failed("o", { kind: "subscription_cancel_failed", subscription_id: "s" })],
    });
    h.cancel.mockResolvedValue(false);
    await expect(run(d)).rejects.toThrow("still could not cancel");
    expect(h.revoke).not.toHaveBeenCalled();
  });

  it("caps a run and reaches every order in turn when they all keep failing", async () => {
    const ids = Array.from({ length: 30 }, (_, i) => `o${i}`);
    const d = db({ orders: ids.map((id) => refunded(id)), membership_events: ids.map((id) => failed(id)) });
    h.revoke.mockResolvedValue(false);
    for (const hour of [0, 1, 2]) {
      const now = new Date(NOW.getTime() + hour * 3_600_000);
      await expect(runMembershipMaintenance(d.client, now)).rejects.toThrow("taken back");
      expect(h.revoke).toHaveBeenCalledTimes((hour + 1) * MAINTENANCE_CAPS.refunds);
    }
    expect(new Set(h.revoke.mock.calls.map((c) => c[1])).size).toBe(30);
  });
});

describe("emails that never went out", () => {
  const seed = (template: string, status: string, over: Row = {}) =>
    db({
      membership_subscriptions: [
        subscription("s", { status, current_period_end: at(300), past_due_since: at(-1) }),
      ],
      membership_events: [
        {
          id: "e",
          kind: "email_sent",
          subscription_id: "s",
          created_at: at(-1),
          data: { template, key: "in_9", status: "failed" },
          ...over,
        },
      ],
    });

  it.each([
    [
      "payment_failed",
      "past_due",
      {
        type: "invoice.payment_failed",
        data: {
          object: { id: "in_9", parent: { subscription_details: { subscription: "stripe-s" } } },
        },
      },
    ],
    [
      "membership_ended",
      "canceled",
      { type: "customer.subscription.deleted", data: { object: { id: "stripe-s" } } },
    ],
  ])("asks for the %s email again", async (template, status, event) => {
    expect((await run(seed(template, status))).memberEmails).toBe(1);
    expect(h.renewalEvent).toHaveBeenCalledTimes(1);
    expect(h.renewalEvent.mock.calls[0][1]).toMatchObject(event);
    expect(h.followUp).toHaveBeenCalledTimes(1);
  });

  it("drops a declined card email once the card was charged", async () => {
    expect((await run(seed("payment_failed", "active"))).memberEmails).toBe(0);
    expect(h.renewalEvent).not.toHaveBeenCalled();
  });
});

describe("emails about a member's own change that never went out", () => {
  const seed = (key: string, sub: Row | null, more: Record<string, Row[]> = {}) =>
    db({
      membership_periods: [period("p", { subscription_id: "s", ends_at: at(100) })],
      membership_subscriptions: sub ? [subscription("s", { current_period_end: at(100), ...sub })] : [],
      ...more,
      membership_events: [
        {
          id: "e",
          kind: "email_sent",
          user_id: "u",
          subscription_id: sub ? "s" : null,
          created_at: at(-1),
          data: { template: key.split(":")[0], key, status: "failed" },
        },
        ...(more.membership_events ?? []),
      ],
    });
  const off = { cancel_at_period_end: true };

  it.each([
    ["renewal_canceled:current:s:1", off, "Your Beacon Plus renewal is canceled"],
    ["renewal_canceled:both:s:1", off, "Your Beacon Plus renewals are canceled"],
    ["renewal_resumed:on:s:1", {}, "Your Beacon Plus renewal is back on"],
    ["plan_change:monthly:s:1", { plan: "monthly" }, "Your Beacon Plus plan change is scheduled"],
    ["plan_kept:yearly:s:1", {}, "Your Beacon Plus plan stays the same"],
  ])("sends %s again, once", async (key, sub, subject) => {
    const d = seed(key, sub);
    expect((await run(d)).memberEmails).toBe(1);
    expect(subjects()).toEqual([subject]);
    expect(d.tables.membership_events.at(-1)).toMatchObject({
      kind: "email_sent",
      subscription_id: "s",
      data: { key, status: "sent" },
    });
    // The database stamps this. The fake does not.
    d.tables.membership_events.at(-1)!.created_at = at(0);
    expect((await run(d)).memberEmails).toBe(0);
  });

  it.each([
    ["a cancel, once resumed", "renewal_canceled:current:s:1", {}],
    ["a cancel, once ended", "renewal_canceled:current:s:1", { ...off, status: "canceled" }],
    ["a cancel, while the card is tried", "renewal_canceled:current:s:1", { ...off, status: "past_due" }],
    ["a cancel, while held", "renewal_canceled:current:s:1", { ...off, renewal_held_at: at(-1) }],
    ["a resume, once canceled", "renewal_resumed:on:s:1", off],
    ["a plan change, once undone", "plan_change:monthly:s:1", {}],
    ["a plan change, once started", "plan_change:yearly:s:1", {}],
    ["a kept plan, once moved down", "plan_kept:yearly:s:1", { plan: "monthly" }],
    ["one of the other Stripe mode", "renewal_canceled:current:s:1", { ...off, livemode: false }],
    ["another account's renewal", "renewal_canceled:current:s:1", { ...off, user_id: "other" }],
  ])("drops %s", async (_what, key, sub) => {
    const d = seed(key, sub);
    expect((await run(d)).memberEmails).toBe(0);
    expect(subjects()).not.toContain("Your Beacon Plus renewal is canceled");
    expect(d.tables.membership_events.filter((e) => e.kind === "email_sent")).not.toContainEqual(
      expect.objectContaining({ data: expect.objectContaining({ key, status: "sent" }) }),
    );
  });

  it("drops one a later change has replaced, even when it reads true again", async () => {
    const later = { id: "l", kind: "renewal_turned_on", subscription_id: "s", created_at: at(-0.5) };
    const d = seed("renewal_canceled:current:s:1", off, { membership_events: [later] });
    expect((await run(d)).memberEmails).toBe(0);
  });

  it("sends a stopped season pass renewal's again, unless the pass was refunded", async () => {
    const key = "renewal_canceled:season:o:1";
    const pass = (over: Row = {}) => ({
      orders: [
        order(
          "o",
          { paid_at: at(-50), livemode: true, ...over },
          { plan: "season", autoRenew: false, renewsAt: null },
        ),
      ],
    });
    expect((await run(seed(key, null, pass()))).memberEmails).toBe(1);
    expect(subjects()).toEqual(["Your season pass renewal is canceled"]);
    expect((await run(seed(key, null, pass({ payment_status: "refunded" })))).memberEmails).toBe(0);
    expect((await run(seed(key, { plan: "yearly" }, pass()))).memberEmails).toBe(0);
  });
});

describe("chargeback holds", () => {
  const disputed = (over: Row = {}) => order("o", { dispute_status: "open", livemode: true, ...over });

  it("stops the renewal of an account with an open chargeback", async () => {
    h.hold.mockResolvedValue({ ok: true, atOnce: false, paidThrough: null });
    const d = db({
      orders: [disputed()],
      membership_subscriptions: [subscription("s", { renewal_held_at: null })],
    });
    await run(d);
    expect(h.hold).toHaveBeenCalledTimes(1);
    expect(h.hold.mock.calls[0][1]).toMatchObject({ id: "s" });
    expect(d.tables.membership_events.map((e) => e.kind)).toContain("chargeback_renewal_stopped");
  });

  it("leaves the other Stripe mode alone", async () => {
    const d = db({
      orders: [disputed({ livemode: false })],
      membership_subscriptions: [subscription("s", { renewal_held_at: null })],
    });
    await run(d);
    expect(h.hold).not.toHaveBeenCalled();
  });

  it("comes before every other step", async () => {
    h.hold.mockResolvedValue({ ok: true, atOnce: false, paidThrough: null });
    const d = db({
      orders: [disputed()],
      membership_subscriptions: [subscription("s", { renewal_held_at: null })],
    });
    await run(d);
    expect(d.log.find((l) => l.op === "update")?.table).toBe("membership_subscriptions");
    expect(d.log[0].table).toBe("orders");
    expect(d.log[1].table).toBe("membership_subscriptions");
  });

  it("does not send a member who canceled to a button that is refused", async () => {
    const d = db({
      orders: [disputed()],
      membership_periods: [period("p", { ends_at: at(2) })],
      membership_subscriptions: [
        subscription("s", { cancel_at_period_end: true, renewal_held_at: null, current_period_end: at(2) }),
      ],
    });
    await run(d);
    const { text } = h.sendEmail.mock.calls[0][0] as { text: string };
    expect(text).toContain("It cannot be turned back on while a payment dispute");
    expect(text).not.toContain("turn renewal back on");
  });

  it.each([
    [true, true],
    [false, false],
  ])("with sales on %s, the reminder names PayPal and Venmo: %s", async (enabled, named) => {
    const d = db({
      membership_settings: [{ id: "global", settings: { sales: { enabled } } }],
      orders: [disputed()],
      membership_periods: [period("p", { ends_at: at(2) })],
    });
    await run(d);
    const { text } = h.sendEmail.mock.calls[0][0] as { text: string };
    expect(text).toContain("You cannot start a plan that renews by card or bank");
    expect(text.includes("You can pay with PayPal or Venmo now.")).toBe(named);
  });

  it("sends a missed email that renewal is back on", async () => {
    const d = db({
      membership_subscriptions: [subscription("s", { renewal_held_at: null })],
      membership_events: [
        {
          id: "e",
          kind: "chargeback_renewal_resumed",
          user_id: "u",
          subscription_id: "s",
          data: { key: "hold-lifted:s:1" },
          created_at: at(-1),
        },
      ],
    });
    expect((await run(d)).memberEmails).toBe(1);
    expect(subjects()).toContain("We turned your Beacon Plus renewal back on");
  });

  it("does not tell a held member that they canceled", async () => {
    const d = db({
      orders: [disputed()],
      membership_periods: [period("p", { ends_at: at(2) })],
      membership_subscriptions: [
        subscription("s", {
          cancel_at_period_end: true,
          cancel_requested_at: at(-1),
          renewal_held_at: at(-1),
          current_period_end: at(2),
        }),
      ],
    });
    await run(d);
    expect(h.hold).not.toHaveBeenCalled();
    expect(h.sendEmail).toHaveBeenCalledTimes(1);
    const { text } = h.sendEmail.mock.calls[0][0] as { text: string };
    expect(text).toContain("Renewal is stopped while a payment dispute with your bank is open.");
    expect(text).not.toContain("You canceled");
  });
});
