/**
 * An open chargeback holds the renewal: from the dispute event to what Stripe is
 * asked. The database is in memory, Stripe is one subscription behind a fetch mock
 * and email is a stub.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_COMMERCE_SETTINGS } from "@/lib/commerce/default-settings";
import { applyDisputeEvent, type DisputeEventType } from "@/lib/commerce/disputes";
import type { Order } from "@/lib/commerce/types";
import { signPayloadForTest } from "@/lib/donate/webhook-signature";
import { bustMemo } from "@/lib/memo-ttl";
import { POST } from "@/app/api/orders/webhook/route";
import { accountsWithHolds, settleChargebackHolds } from "./chargeback-hold";
import { resendHoldEmail, unsentHoldEmails } from "./hold-emails";
import { handleRenewalEvent } from "./renewals";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "./settings";
import {
  cancelRenewal,
  cancelSubscriptionNow,
  changeRenewalPlan,
  createSubscriptionForOrder,
  keepMonthlyUntilSeason,
  keepRenewalOff,
  replaceEarlierRenewal,
  restoreRenewalPlan,
  resumeRenewal,
  type SubscriptionRow,
} from "./stripe";
import { fakeDb } from "./test-db";
import { loadWaitingRenewal, stopWaitingRenewal } from "./waiting-renewal";

const h = vi.hoisted(() => ({
  send: vi.fn(),
  refund: vi.fn(),
  realRefund: null as unknown as (...args: unknown[]) => Promise<unknown>,
  admin: null as unknown,
  after: [] as Array<() => unknown>,
}));

vi.mock("@/lib/email/send", () => ({ sendEmail: h.send }));
vi.mock("@/lib/commerce/notify", () => ({
  adminEmailFor: () => "admin@example.com",
  notifyDisputeOpened: vi.fn(async () => {}),
  notifyDisputeClosed: vi.fn(async () => {}),
  notifyOrderPaid: vi.fn(async () => {}),
}));
vi.mock("@/lib/commerce/orders", async (original) => {
  const real = await original<typeof import("@/lib/commerce/orders")>();
  h.realRefund = real.recordRefund as unknown as typeof h.realRefund;
  // A stub, but for the tests that follow a lost chargeback all the way.
  return { ...real, customerEmailFor: async () => "u@example.com", recordRefund: h.refund };
});
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
  createAdminClient: () => h.admin,
}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (work: () => unknown) => h.after.push(work),
}));

const NOW = "2027-04-10T16:00:00.000Z";
const RENEWS = "2027-05-01T16:00:00.000Z";
const ends = Date.parse(RENEWS) / 1000;

type Row = Record<string, unknown>;
let db: ReturnType<typeof fakeDb>;
let calls: { method: string; path: string; form: Record<string, string> }[];
/** Stripe's own copy of the subscription. */
let stripe: { status: string; cancel_at_period_end: boolean; cancel_at: number | null };
/** Answers for the next writes to Stripe, before it works again. */
let refuse: number;
let invoices: Row[];
/** Runs once, after Stripe has made a change and before its answer is read. */
let meanwhile: (() => unknown) | null;

const order = (id: string, over: Row = {}): Row => ({
  id,
  user_id: "u",
  amount_cents: 799,
  refunded_cents: 0,
  payment_status: "paid",
  fulfillment_status: "delivered",
  stripe_payment_intent_id: `pi_${id}`,
  livemode: false,
  dispute_id: null,
  dispute_status: null,
  disputed_at: null,
  context: { kind: "membership", plan: "monthly" },
  ...over,
});

function seed(sub: Row = {}, orders: Row[] = [order("first"), order("renewal")]) {
  db = fakeDb({
    orders,
    order_events: [],
    membership_events: [],
    membership_settings: [],
    membership_periods: [
      { id: "p1", user_id: "u", order_id: "renewal", ends_at: RENEWS, revoked_at: null },
    ],
    membership_subscriptions: [
      {
        id: "row-1",
        user_id: "u",
        plan: "monthly",
        status: "active",
        cancel_at_period_end: false,
        cancel_requested_at: null,
        cancel_reason: null,
        renewal_held_at: null,
        current_period_end: RENEWS,
        renewal_amount_cents: 799,
        stripe_subscription_id: "sub_1",
        origin_order_id: "first",
        livemode: false,
        created_at: "2027-03-01T16:00:00.000Z",
        metadata: {},
        ...sub,
      },
    ],
  });
  h.admin = db.client;
}

const row = () => db.tables.membership_subscriptions[0] as unknown as SubscriptionRow;
const kinds = () => db.tables.membership_events.map((e) => e.kind);
const writes = () => calls.filter((c) => c.method !== "GET");
const sent = () => h.send.mock.calls.map((c) => c[0].subject as string);

async function event(orderId: string, type: "created" | "closed", status = "needs_response") {
  const found = db.tables.orders.find((o) => o.id === orderId) as unknown as Order;
  const notice = await applyDisputeEvent(
    db.client,
    { ...found },
    `charge.dispute.${type}` as DisputeEventType,
    { id: `dp_${orderId}`, amount: 799, payment_intent: `pi_${orderId}`, status },
    "primary",
    new Date().toISOString(),
    DEFAULT_COMMERCE_SETTINGS,
  );
  await notice?.();
}

/** What the hourly run does for the account. */
async function hourly() {
  for (const send of await settleChargebackHolds(db.client, "u")) await send();
}

const realKey = process.env.STRIPE_SECRET_KEY;

beforeEach(() => {
  vi.clearAllMocks();
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
  process.env.STRIPE_SECRET_KEY = "sk_test_abc123";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.send.mockResolvedValue({ ok: true });
  h.refund.mockResolvedValue({ ok: true });
  calls = [];
  refuse = 0;
  invoices = [];
  meanwhile = null;
  h.after = [];
  stripe = { status: "active", cancel_at_period_end: false, cancel_at: null };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = url.replace("https://api.stripe.com/v1", "");
    const method = init.method ?? "GET";
    const form = Object.fromEntries(new URLSearchParams((init.body as string) ?? ""));
    calls.push({ method, path, form });
    if (path.startsWith("/invoices")) {
      return new Response(JSON.stringify({ data: invoices }), { status: 200 });
    }
    if (method !== "GET" && refuse > 0) {
      refuse -= 1;
      return new Response(JSON.stringify({ error: { message: "no" } }), { status: 400 });
    }
    if (method === "DELETE") stripe.status = "canceled";
    if (form.cancel_at_period_end) {
      stripe.cancel_at_period_end = form.cancel_at_period_end === "true";
    }
    if (form.cancel_at) {
      stripe.cancel_at = Number(form.cancel_at);
      stripe.cancel_at_period_end = false;
    }
    if (method !== "GET" && meanwhile) {
      const work = meanwhile;
      meanwhile = null;
      await work();
    }
    const body = { id: "sub_1", ...stripe, items: { data: [{ current_period_end: ends }] } };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  seed();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  process.env.STRIPE_SECRET_KEY = realKey;
});

describe("a chargeback opens", () => {
  it.each(["first", "renewal"])("on the %s payment: the renewal stops and says why", async (id) => {
    await event(id, "created");
    expect(stripe.cancel_at_period_end).toBe(true);
    expect(row()).toMatchObject({
      status: "active",
      cancel_at_period_end: true,
      cancel_reason: null,
      renewal_held_at: NOW,
    });
    const recorded = db.tables.membership_events;
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ kind: "chargeback_renewal_stopped", order_id: id });
    // Access already paid for stays, and no email goes to the member.
    expect(db.tables.membership_periods[0]).toMatchObject({ ends_at: RENEWS, revoked_at: null });
    expect(h.send).not.toHaveBeenCalled();
  });

  it("does the work once when the notice is repeated", async () => {
    await event("first", "created");
    const asked = writes().length;
    await event("first", "created");
    await hourly();
    expect(writes()).toHaveLength(asked);
    expect(kinds()).toEqual(["chargeback_renewal_stopped"]);
  });

  it("leaves a renewal the member had already stopped as theirs", async () => {
    seed({ cancel_at_period_end: true, cancel_requested_at: "2027-04-01T00:00:00.000Z" });
    await event("first", "created");
    expect(row().renewal_held_at).toBeNull();
    expect(writes()).toHaveLength(0);
    await event("first", "closed", "won");
    expect(row().cancel_at_period_end).toBe(true);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("ends a declined renewal at once, and a win does not bring it back", async () => {
    seed({ status: "past_due" });
    stripe.status = "past_due";
    await event("renewal", "created");
    expect(row()).toMatchObject({ status: "canceled", cancel_reason: "admin" });
    expect(db.tables.membership_periods[0].revoked_at).toBeNull();
    await event("renewal", "closed", "won");
    expect(row()).toMatchObject({ status: "canceled", renewal_held_at: null });
    expect(kinds()).toContain("chargeback_renewal_over");
    expect(h.send).not.toHaveBeenCalled();
  });

  it("ignores an order that is not a membership", async () => {
    seed({}, [order("first", { context: null })]);
    await event("first", "created");
    expect(calls).toHaveLength(0);
    expect(row().renewal_held_at).toBeNull();
  });

  it("is stopped on the second try when Stripe refused the first", async () => {
    refuse = 1;
    await event("first", "created");
    expect(row()).toMatchObject({ cancel_at_period_end: true, renewal_held_at: NOW });
    expect(kinds()).toEqual(["chargeback_renewal_stopped"]);
  });

  it("is stopped by the hourly run when Stripe refused both tries", async () => {
    refuse = 2;
    await event("first", "created");
    expect(row()).toMatchObject({ cancel_at_period_end: false, renewal_held_at: NOW });
    expect(kinds()).toEqual([]);
    expect(await accountsWithHolds(db.client)).toEqual(["u"]);
    await hourly();
    expect(stripe.cancel_at_period_end).toBe(true);
    expect(row()).toMatchObject({ cancel_at_period_end: true, renewal_held_at: NOW });
    expect(kinds()).toEqual(["chargeback_renewal_stopped"]);
  });

  it("never lets a live chargeback touch a test renewal, or the reverse", async () => {
    seed({}, [order("first", { livemode: true, dispute_status: "open" })]);
    await hourly();
    expect(row().renewal_held_at).toBeNull();
    seed({ livemode: true }, [order("first", { dispute_status: "open" })]);
    await hourly();
    expect(row().renewal_held_at).toBeNull();
    expect(calls).toHaveLength(0);
  });
});

describe("while it is open", () => {
  it.each([
    ["customer", /payment dispute with your bank is open/],
    ["admin", /chargeback open/],
  ] as const)("the %s cannot turn it back on", async (actor, words) => {
    await event("first", "created");
    const asked = writes().length;
    const result = await resumeRenewal(db.client, row(), { actor });
    expect(result).toMatchObject({ ok: false, message: expect.stringMatching(words) });
    expect(writes()).toHaveLength(asked);
  });
});

describe("it closes without a loss", () => {
  it.each(["won", "warning_closed"])("%s: renewal is back on, with one email", async (status) => {
    await event("first", "created");
    await event("first", "closed", status);
    expect(stripe.cancel_at_period_end).toBe(false);
    expect(row()).toMatchObject({
      cancel_at_period_end: false,
      cancel_requested_at: null,
      renewal_held_at: null,
    });
    await event("first", "closed", status);
    await hourly();
    expect(sent()).toEqual(["We turned your Beacon Plus renewal back on"]);
    expect(h.send.mock.calls[0][0].text).toContain("The payment dispute with your bank has closed");
    expect(kinds().filter((k) => k === "chargeback_renewal_resumed")).toHaveLength(1);
  });

  it("restarts nothing when the paid period had ended", async () => {
    await event("first", "created");
    Object.assign(row(), { status: "canceled", cancel_reason: "admin" });
    const asked = writes().length;
    await event("first", "closed", "won");
    expect(writes()).toHaveLength(asked);
    expect(row()).toMatchObject({ status: "canceled", renewal_held_at: null });
    expect(kinds().at(-1)).toBe("chargeback_renewal_over");
    expect(h.send).not.toHaveBeenCalled();
  });

  it("asks nothing when the period is over and Stripe has not said so yet", async () => {
    await event("first", "created");
    vi.setSystemTime(new Date(Date.parse(RENEWS) + 60_000));
    const asked = writes().length;
    await event("first", "closed", "won");
    expect(writes()).toHaveLength(asked);
    expect(row().renewal_held_at).toBe(NOW);
  });

  it("stays off when the member asked to stop meanwhile", async () => {
    await event("first", "created");
    expect(await keepRenewalOff(db.client, { ...row() }, { actor: "customer" })).toBe(true);
    await event("first", "closed", "won");
    expect(stripe.cancel_at_period_end).toBe(true);
    expect(row().cancel_at_period_end).toBe(true);
    expect(h.send).not.toHaveBeenCalled();
  });

  // An upgrade wrote its reason and its cancel at Stripe has not finished, so the
  // row is still live and still held. Found in the review of 2026-12-24.
  it("stays off when an upgrade is ending the renewal, and drops the mark", async () => {
    await event("first", "created");
    Object.assign(row(), { cancel_reason: "upgrade" });
    await event("first", "closed", "won");
    expect(stripe.cancel_at_period_end).toBe(true);
    expect(row()).toMatchObject({ cancel_reason: "upgrade", renewal_held_at: null });
    expect(h.send).not.toHaveBeenCalled();
  });

  it("takes the hold's own reason off a renewal it turns back on", async () => {
    await event("first", "created");
    Object.assign(row(), { cancel_reason: "admin" });
    await event("first", "closed", "won");
    expect(row()).toMatchObject({
      cancel_at_period_end: false,
      cancel_reason: null,
      renewal_held_at: null,
    });
  });

  it("waits for a second open chargeback to close as well", async () => {
    await event("first", "created");
    await event("renewal", "created");
    await event("first", "closed", "won");
    expect(stripe.cancel_at_period_end).toBe(true);
    expect(h.send).not.toHaveBeenCalled();
    await event("renewal", "closed", "won");
    expect(stripe.cancel_at_period_end).toBe(false);
    expect(sent()).toHaveLength(1);
  });

  it("is turned back on by the hourly run when Stripe refused both tries", async () => {
    await event("first", "created");
    refuse = 2;
    await event("first", "closed", "won");
    expect(row().renewal_held_at).toBe(NOW);
    expect(h.send).not.toHaveBeenCalled();
    await hourly();
    expect(row().renewal_held_at).toBeNull();
    expect(sent()).toHaveLength(1);
  });

  it("puts back the stop date of monthly kept until a season pass", async () => {
    const stops = Date.parse("2027-08-01T04:00:00.000Z") / 1000;
    seed({ metadata: { cancel_at: stops } });
    await event("first", "created");
    expect(stripe.cancel_at_period_end).toBe(true);
    await event("first", "closed", "won");
    expect(stripe).toMatchObject({ cancel_at_period_end: false, cancel_at: stops });
    expect(row().renewal_held_at).toBeNull();
  });
});

describe("it is lost", () => {
  it("stays stopped for good, even if another one is then won", async () => {
    await event("first", "created");
    await event("renewal", "created");
    await event("first", "closed", "lost");
    expect(h.refund).toHaveBeenCalledTimes(1);
    expect(row()).toMatchObject({ cancel_at_period_end: true, renewal_held_at: null });
    expect(kinds()).toContain("chargeback_renewal_stays_off");
    await event("renewal", "closed", "won");
    await hourly();
    expect(stripe.cancel_at_period_end).toBe(true);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("stops a renewal whose opening notice never came, and a late one changes nothing", async () => {
    await event("first", "closed", "lost");
    expect(row()).toMatchObject({ cancel_at_period_end: true, renewal_held_at: null });
    const asked = writes().length;
    await event("first", "created");
    expect(writes()).toHaveLength(asked);
    expect(row().renewal_held_at).toBeNull();
  });

  it("leaves a stop Stripe refused to the hourly cancel retry", async () => {
    refuse = 1;
    await event("first", "closed", "lost");
    const failed = db.tables.membership_events.find((e) => e.kind === "subscription_cancel_failed");
    // Marked, so the retry can tell it from a refund's.
    expect(failed?.data).toEqual({ reason: "refund", cause: "chargeback_lost" });
  });
});

it("a late opening notice after a win does not stop the renewal", async () => {
  await event("first", "closed", "won");
  await event("first", "created");
  await hourly();
  expect(writes()).toHaveLength(0);
  expect(row()).toMatchObject({ cancel_at_period_end: false, renewal_held_at: null });
});

it("a member's own cancel is still recorded as theirs", async () => {
  await cancelRenewal(db.client, { ...row() }, { actor: "customer" });
  expect(kinds()).toEqual(["renewal_turned_off"]);
  expect(row().renewal_held_at).toBeNull();
});

const cycle = (status: string) => ({ id: "in_1", status, billing_reason: "subscription_cycle" });
const STOPS = Date.parse(RENEWS) / 1000;
const lastMonth = { cancel_at_period_end: true, metadata: { cancel_at: STOPS } };

describe("a charge that is already on its way", () => {
  it.each(["draft", "open"])("ends a normal renewal with an invoice in %s", async (status) => {
    invoices = [cycle(status)];
    await event("first", "created");
    expect(stripe.status).toBe("canceled");
    expect(row()).toMatchObject({ status: "canceled", cancel_reason: "admin" });
    expect(writes().some((c) => c.path.startsWith("/invoices/in_1"))).toBe(true);
  });

  it.each(["draft", "open"])("ends monthly whose last short month is in %s", async (status) => {
    seed(lastMonth);
    invoices = [cycle(status)];
    await event("first", "created");
    expect(row()).toMatchObject({ status: "canceled", cancel_reason: "admin" });
    expect(writes().some((c) => c.path.startsWith("/invoices/in_1"))).toBe(true);
  });

  it("does the same when the chargeback is lost with no notice before it", async () => {
    seed(lastMonth);
    invoices = [cycle("draft")];
    await event("first", "closed", "lost");
    expect(row().status).toBe("canceled");
  });

  it("leaves monthly alone when its last month is paid", async () => {
    seed(lastMonth);
    invoices = [cycle("paid")];
    await event("first", "created");
    expect(writes()).toHaveLength(0);
    expect(row()).toMatchObject({ status: "active", renewal_held_at: null });
  });
});

describe("the email that renewal is back on", () => {
  const later = (days: number) => new Date(Date.parse(NOW) + days * 86_400_000);
  const retry = async (now: Date) => {
    vi.setSystemTime(now);
    const unsent = await unsentHoldEmails(db.client, now);
    for (const email of unsent) await resendHoldEmail(db.client, email);
    return unsent.length;
  };
  /** The fake database writes no creation date on an event. */
  const dated = () => {
    for (const e of db.tables.membership_events) e.created_at ??= new Date().toISOString();
  };
  const lifted = async () => {
    await event("first", "created");
    await event("first", "closed", "won");
    dated();
  };

  it("is sent again by the hourly run when it failed, and then no more", async () => {
    h.send.mockResolvedValueOnce({ ok: false, error: "down" });
    await lifted();
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(await retry(later(0.1))).toBe(1);
    dated();
    expect(h.send).toHaveBeenCalledTimes(2);
    expect(await retry(later(0.2))).toBe(0);
  });

  it("is sent when the run died before the first try", async () => {
    await lifted();
    db.tables.membership_events = db.tables.membership_events.filter((e) => e.kind !== "email_sent");
    h.send.mockClear();
    expect(await retry(later(0.1))).toBe(1);
    expect(sent()).toEqual(["We turned your Beacon Plus renewal back on"]);
  });

  it("is not sent when it went out, or once the renewal is off again", async () => {
    await lifted();
    expect(await retry(later(0.1))).toBe(0);
    db.tables.membership_events = db.tables.membership_events.filter((e) => e.kind !== "email_sent");
    h.send.mockClear();
    row().cancel_at_period_end = true;
    await retry(later(0.2));
    expect(h.send).not.toHaveBeenCalled();
  });

  it("goes to the admin, once, after three days", async () => {
    h.send.mockResolvedValue({ ok: false, error: "down" });
    await lifted();
    // The notice to the admin fails too, and is tried again.
    await expect(retry(later(4))).rejects.toThrow("The admin could not be told");
    h.send.mockReset();
    h.send.mockResolvedValue({ ok: true });
    await retry(later(4.1));
    dated();
    await retry(later(4.2));
    expect(sent()).toEqual(["[Beacon Plus] A member was not told their renewal is back on"]);
  });
});

describe("a season pass renewal still waiting, and one being set up", () => {
  const passes = () =>
    order("pass", {
      payment_method: "stripe",
      paid_at: "2027-04-01T00:00:00Z",
      context: {
        kind: "membership",
        plan: "season",
        autoRenew: true,
        renewsAt: "2028-08-01T04:00:00.000Z",
        renewalCents: 4499,
        monthlyEnding: { choice: "until-season" },
      },
    });
  const withPass = () => {
    seed({}, [order("first"), passes()]);
    db.tables.membership_periods.push({
      id: "p2",
      user_id: "u",
      order_id: "pass",
      ends_at: "2028-02-01T05:00:00Z",
      revoked_at: null,
    });
  };
  const autoRenew = () => (db.tables.orders[1].context as { autoRenew: boolean }).autoRenew;

  it("a loss stops the waiting renewal and keeps the pass", async () => {
    withPass();
    await event("first", "closed", "lost");
    expect(autoRenew()).toBe(false);
    expect(kinds()).toContain("season_renewal_stopped");
    expect(db.tables.membership_periods[1].revoked_at).toBeNull();
  });

  it("an open one, or a win, leaves it waiting", async () => {
    withPass();
    await event("first", "created");
    await event("first", "closed", "won");
    expect(autoRenew()).toBe(true);
  });

  it("a loss ends a renewal that is still being set up", async () => {
    seed({ status: "pending", stripe_subscription_id: null });
    await event("first", "closed", "lost");
    expect(row()).toMatchObject({ status: "canceled", cancel_reason: "admin" });
    expect(kinds()).toContain("chargeback_renewal_stays_off");
  });

  it("one being set up while a chargeback is open is held once it runs", async () => {
    seed({ status: "pending", stripe_subscription_id: null });
    await event("first", "created");
    expect(row()).toMatchObject({ status: "pending", renewal_held_at: null });
    Object.assign(row(), { status: "active", stripe_subscription_id: "sub_1" });
    await hourly();
    expect(row()).toMatchObject({ cancel_at_period_end: true, renewal_held_at: NOW });
  });
});

describe("two things at once", () => {
  it("holds again, and sends nothing, when a new chargeback opens during the win", async () => {
    await event("first", "created");
    meanwhile = () => {
      Object.assign(db.tables.orders[1], { dispute_status: "open", dispute_id: "dp_renewal" });
    };
    await event("first", "closed", "won");
    expect(stripe.cancel_at_period_end).toBe(true);
    expect(row()).toMatchObject({ cancel_at_period_end: true, renewal_held_at: NOW });
    expect(h.send).not.toHaveBeenCalled();
    expect(kinds()).not.toContain("chargeback_renewal_resumed");
  });

  it("stays off when the member cancels while Stripe is turning it on", async () => {
    await event("first", "created");
    meanwhile = async () => {
      await keepRenewalOff(db.client, { ...row() }, { actor: "customer" });
    };
    await event("first", "closed", "won");
    expect(stripe.cancel_at_period_end).toBe(true);
    expect(row()).toMatchObject({ cancel_at_period_end: true, renewal_held_at: null });
    expect(h.send).not.toHaveBeenCalled();
  });

  it("two runs lifting one hold send one email and leave it on", async () => {
    await event("first", "created");
    meanwhile = hourly;
    await event("first", "closed", "won");
    expect(stripe.cancel_at_period_end).toBe(false);
    expect(row()).toMatchObject({ cancel_at_period_end: false, renewal_held_at: null });
    expect(sent()).toHaveLength(1);
    expect(kinds().filter((k) => k === "chargeback_renewal_resumed")).toHaveLength(1);
  });

  it("finishes a stop Stripe made and our write lost", async () => {
    meanwhile = () => db.failNext("membership_subscriptions", "update");
    const [first] = db.tables.orders;
    Object.assign(first, { dispute_status: "open" });
    await expect(settleChargebackHolds(db.client, "u")).rejects.toThrow();
    expect(stripe.cancel_at_period_end).toBe(true);
    expect(row()).toMatchObject({ cancel_at_period_end: false, renewal_held_at: NOW });
    await hourly();
    expect(row()).toMatchObject({ cancel_at_period_end: true, cancel_requested_at: NOW });
    expect(kinds()).toEqual(["chargeback_renewal_stopped"]);
  });

  it("turns Stripe back on after such a stop, with no email when nobody saw it off", async () => {
    meanwhile = () => db.failNext("membership_subscriptions", "update");
    db.tables.orders[0].dispute_status = "open";
    await expect(settleChargebackHolds(db.client, "u")).rejects.toThrow();
    db.tables.orders[0].dispute_status = "won";
    await hourly();
    expect(stripe.cancel_at_period_end).toBe(false);
    expect(row().renewal_held_at).toBeNull();
    expect(h.send).not.toHaveBeenCalled();
  });
});

describe("two chargebacks on one payment", () => {
  const second = () =>
    seed({}, [order("first", { dispute_status: "open", dispute_id: "dp_2", disputed_at: NOW })]);

  it("an earlier one won leaves the newer one open and the renewal stopped", async () => {
    second();
    await hourly();
    await event("first", "closed", "won");
    expect(db.tables.orders[0]).toMatchObject({ dispute_status: "open", dispute_id: "dp_2" });
    expect(stripe.cancel_at_period_end).toBe(true);
    expect(db.tables.order_events.at(-1)?.title).toContain("A newer one is still open");
    expect(h.send).not.toHaveBeenCalled();
  });

  it("an earlier one lost still records its money and ends the hold", async () => {
    second();
    await hourly();
    await event("first", "closed", "lost");
    expect(h.refund).toHaveBeenCalledTimes(1);
    expect(db.tables.orders[0].dispute_status).toBe("open");
    expect(row()).toMatchObject({ cancel_at_period_end: true, renewal_held_at: null });
  });

  /** One event of either dispute on the first payment. */
  const on = async (
    id: string,
    type: "created" | "closed",
    { status = "won", at = NOW, amount = 799 } = {},
  ) => {
    const notice = await applyDisputeEvent(
      db.client,
      { ...db.tables.orders[0] } as unknown as Order,
      `charge.dispute.${type}`,
      { id, amount, payment_intent: "pi_first", status },
      "primary",
      at,
      DEFAULT_COMMERCE_SETTINGS,
    );
    await notice?.();
  };
  const EARLIER = "2027-04-09T16:00:00.000Z";

  it("the newer one won first keeps the renewal held until the earlier one closes", async () => {
    seed({}, [order("first")]);
    await on("dp_1", "created", { at: EARLIER });
    await on("dp_2", "created");
    await on("dp_2", "closed");
    expect(db.tables.orders[0]).toMatchObject({ dispute_status: "open", dispute_id: "dp_1" });
    await hourly();
    expect(stripe.cancel_at_period_end).toBe(true);
    expect(row().renewal_held_at).toBe(NOW);
    expect(h.send).not.toHaveBeenCalled();
    await on("dp_1", "closed");
    expect(db.tables.orders[0]).toMatchObject({ dispute_status: "won", dispute_id: "dp_1" });
    expect(stripe.cancel_at_period_end).toBe(false);
    expect(sent()).toHaveLength(1);
  });

  it("a late opening notice of an earlier one that closed does not reopen the order", async () => {
    seed({}, [order("first")]);
    await on("dp_2", "created");
    await on("dp_1", "closed");
    await on("dp_2", "closed");
    await on("dp_1", "created", { at: EARLIER });
    await hourly();
    expect(db.tables.orders[0]).toMatchObject({ dispute_status: "won", dispute_id: "dp_2" });
    expect(row()).toMatchObject({ cancel_at_period_end: false, renewal_held_at: null });
  });

  it("two that close at the same moment do not leave the order open", async () => {
    seed({}, [order("first")]);
    await on("dp_1", "created", { at: EARLIER });
    await on("dp_2", "created");
    // The earlier one's result lands after the newer one's reads.
    const from = db.client.from.bind(db.client);
    let done = false;
    const client = {
      from: (table: string) => {
        if (table === "orders" && !done) {
          done = true;
          db.tables.order_events.push({
            id: "z",
            order_id: "first",
            kind: "dispute_closed",
            data: { disputeId: "dp_1" },
          });
        }
        return from(table as "orders");
      },
    } as unknown as typeof db.client;
    const close = applyDisputeEvent(
      client,
      { ...db.tables.orders[0] } as unknown as Order,
      "charge.dispute.closed",
      { id: "dp_2", amount: 799, payment_intent: "pi_first", status: "won" },
      "primary",
      NOW,
      DEFAULT_COMMERCE_SETTINGS,
    );
    await expect(close).rejects.toThrow("status changed");
    await on("dp_2", "closed");
    expect(db.tables.orders[0].dispute_status).toBe("won");
    expect(stripe.cancel_at_period_end).toBe(false);
  });

  it("is sent again when its timeline row could not be written", async () => {
    seed({}, [order("first")]);
    db.failNext("order_events", "insert");
    await expect(on("dp_1", "created")).rejects.toThrow("timeline");
  });

  describe("one lost and one won", () => {
    const lost = { status: "lost", amount: 300 };
    beforeEach(async () => {
      h.refund.mockImplementation((...args) => h.realRefund(...args));
      seed({}, [order("first")]);
      await on("dp_1", "created", { at: EARLIER });
      await on("dp_2", "created");
    });
    afterEach(async () => {
      expect(db.tables.orders[0]).toMatchObject({ dispute_status: "lost", refunded_cents: 300 });
      expect(db.tables.order_events.filter((e) => e.kind === "dispute_closed")).toHaveLength(2);
      await hourly();
      expect(row()).toMatchObject({ cancel_at_period_end: true, renewal_held_at: null });
      expect(h.send).not.toHaveBeenCalled();
    });

    it("the newer lost, then the earlier won", async () => {
      await on("dp_2", "closed", lost);
      await on("dp_1", "closed");
      expect(db.tables.orders[0].dispute_id).toBe("dp_2");
    });

    it("the earlier lost, then the newer won", async () => {
      await on("dp_1", "closed", lost);
      expect(db.tables.orders[0]).toMatchObject({ dispute_status: "open", dispute_id: "dp_2" });
      await on("dp_2", "closed");
      expect(db.tables.orders[0].dispute_id).toBe("dp_1");
    });

    it("the newer won, then the earlier lost", async () => {
      await on("dp_2", "closed");
      await on("dp_1", "closed", lost);
    });

    it("the earlier won, then the newer lost", async () => {
      await on("dp_1", "closed");
      await on("dp_2", "closed", lost);
    });
  });

  it("one opened after a loss and won leaves the order lost", async () => {
    seed({}, [order("first")]);
    await on("dp_1", "closed", { status: "lost", amount: 300 });
    await on("dp_2", "created");
    expect(db.tables.orders[0].dispute_status).toBe("open");
    await on("dp_2", "closed");
    expect(db.tables.orders[0]).toMatchObject({ dispute_status: "lost", dispute_id: "dp_1" });
  });

  it("a partial loss cut off after its refund is counted once", async () => {
    seed({}, [order("first", { metadata: { kept: "yes" } })]);
    h.refund.mockImplementationOnce(async (...args) => {
      await h.realRefund(...args);
      throw new Error("cut off");
    });
    await expect(on("dp_1", "closed", { status: "lost", amount: 300 })).rejects.toThrow("cut off");
    h.refund.mockImplementation((...args) => h.realRefund(...args));
    await on("dp_1", "closed", { status: "lost", amount: 300 });
    expect(db.tables.orders[0]).toMatchObject({
      refunded_cents: 300,
      payment_status: "paid",
      metadata: { kept: "yes" },
    });
    // A second dispute of its own is still added.
    await on("dp_2", "closed", { status: "lost", amount: 200 });
    expect(db.tables.orders[0].refunded_cents).toBe(500);
  });

  it("a late opening notice of the earlier one does not replace the newer one", async () => {
    second();
    db.tables.orders[0].disputed_at = "2027-04-11T00:00:00.000Z";
    await event("first", "created");
    expect(db.tables.orders[0].dispute_id).toBe("dp_2");
  });
});

it("a lost chargeback of the other Stripe mode leaves the renewals alone", async () => {
  seed({}, [order("first", { livemode: true })]);
  await event("first", "closed", "lost");
  expect(db.tables.orders[0].dispute_status).toBe("lost");
  expect(h.refund).toHaveBeenCalledTimes(1);
  expect(calls).toHaveLength(0);
  expect(row()).toMatchObject({ cancel_at_period_end: false, cancel_reason: null });
});

it("still records and emails a lifted hold when the second look fails", async () => {
  await event("first", "created");
  meanwhile = () => db.failNext("orders", "select");
  await event("first", "closed", "won");
  await hourly();
  expect(row()).toMatchObject({ cancel_at_period_end: false, renewal_held_at: null });
  expect(kinds().filter((k) => k === "chargeback_renewal_resumed")).toHaveLength(1);
  expect(sent()).toEqual(["We turned your Beacon Plus renewal back on"]);
});

describe("a season pass paid by PayPal and confirmed while monthly is held", () => {
  const SEASON = "2027-08-01T04:00:00.000Z";
  const stops = Date.parse(SEASON) / 1000;
  const paypal = (over: Row = {}) =>
    order("pass", {
      payment_method: "paypal",
      paid_at: NOW,
      livemode: null,
      context: {
        kind: "membership",
        plan: "season",
        autoRenew: false,
        renewsAt: null,
        windowStartsAt: SEASON,
        ...over,
      },
    });
  const kept = {
    monthlyEnding: { choice: "until-season", subscriptionId: "row-1", stopsAt: SEASON, text: "" },
  };
  const pass = () => db.tables.orders[1] as unknown as Order;

  it("keeps the day monthly stops, and the win sends it to Stripe", async () => {
    seed({}, [order("first"), paypal(kept)]);
    await event("first", "created");
    const asked = writes().length;
    expect(await keepMonthlyUntilSeason(db.client, pass())).toBe(true);
    expect(writes()).toHaveLength(asked);
    expect(row()).toMatchObject({ renewal_held_at: NOW, metadata: { cancel_at: stops } });
    await event("first", "closed", "won");
    expect(stripe).toMatchObject({ cancel_at_period_end: false, cancel_at: stops });
    expect(row().renewal_held_at).toBeNull();
  });

  it("sets it at Stripe when the hold is lifted before it could be saved", async () => {
    seed({}, [order("first"), paypal(kept)]);
    await event("first", "created");
    let reads = 0;
    const client = {
      from: (table: string) => {
        if (table === "membership_subscriptions" && (reads += 1) === 2) {
          Object.assign(row(), { renewal_held_at: null, cancel_at_period_end: false });
        }
        return db.client.from(table as "orders");
      },
    } as unknown as typeof db.client;
    expect(await keepMonthlyUntilSeason(client, pass())).toBe(true);
    expect(stripe.cancel_at).toBe(stops);
    expect(row().metadata).toMatchObject({ cancel_at: stops });
  });

  it("sends it on the next try when it was saved while the hold was being lifted", async () => {
    seed({}, [order("first"), paypal(kept)]);
    await event("first", "created");
    meanwhile = () => keepMonthlyUntilSeason(db.client, pass());
    await event("first", "closed", "won");
    expect(stripe.cancel_at).toBe(stops);
    expect(row().renewal_held_at).toBeNull();
    expect(sent()).toHaveLength(1);
  });

  /** A chargeback that holds monthly after it was read and before the date is sent. */
  const heldMeanwhile = (then: () => void = () => {}) => {
    const answer = globalThis.fetch;
    let done = false;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const result = await answer(url, init);
      if (!done) {
        done = true;
        await event("first", "created");
        expect(stripe.cancel_at_period_end).toBe(true);
        then();
      }
      return result;
    });
  };

  it("stops monthly again when a hold lands while the date is being sent", async () => {
    seed({}, [order("first"), paypal(kept)]);
    heldMeanwhile();
    expect(await keepMonthlyUntilSeason(db.client, pass())).toBe(true);
    expect(writes().map((c) => Object.keys(c.form)[0])).toEqual([
      "cancel_at_period_end",
      "cancel_at",
      "cancel_at_period_end",
    ]);
    expect(stripe.cancel_at_period_end).toBe(true);
    expect(row()).toMatchObject({
      cancel_at_period_end: true,
      cancel_requested_at: NOW,
      renewal_held_at: NOW,
      metadata: { cancel_at: stops },
    });
    await event("first", "closed", "won");
    expect(stripe).toMatchObject({ cancel_at_period_end: false, cancel_at: stops });
  });

  it("leaves that stop to the hourly run when Stripe refuses it", async () => {
    seed({}, [order("first"), paypal(kept)]);
    heldMeanwhile(() => {
      meanwhile = () => {
        refuse = 2;
      };
    });
    // Refused as a period end stop and as an end at once.
    await expect(keepMonthlyUntilSeason(db.client, pass())).rejects.toThrow("did not confirm");
    expect(stripe.cancel_at_period_end).toBe(false);
    await hourly();
    expect(stripe.cancel_at_period_end).toBe(true);
    expect(row()).toMatchObject({ renewal_held_at: NOW, metadata: { cancel_at: stops } });
  });

  it("does not end held monthly whose buyer was never asked about it", async () => {
    seed({}, [order("first"), paypal()]);
    await event("first", "created");
    expect(await replaceEarlierRenewal(db.client, pass())).toBe("left");
    expect(row()).toMatchObject({ status: "active", renewal_held_at: NOW });
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
  });
});

describe("a season pass renewal waiting for monthly bought after it", () => {
  const SEASON = "2027-08-01T04:00:00.000Z";
  const RENEWAL = { orderId: "pass", renewsAt: "2028-08-01T04:00:00.000Z", amountCents: 4499 };
  const waiting = (sub: Row = {}) => {
    seed({ metadata: { cancel_at: Date.parse(SEASON) / 1000 }, ...sub }, [
      order("first"),
      order("pass", {
        payment_method: "stripe",
        paid_at: "2027-02-20T00:00:00Z",
        context: {
          kind: "membership",
          plan: "season",
          renewal: false,
          autoRenew: true,
          windowStartsAt: SEASON,
          renewsAt: RENEWAL.renewsAt,
          renewalCents: RENEWAL.amountCents,
        },
      }),
    ]);
    db.tables.membership_periods.push({
      id: "p2",
      user_id: "u",
      order_id: "pass",
      ends_at: "2028-02-01T05:00:00Z",
      revoked_at: null,
    });
  };
  const autoRenew = () => (db.tables.orders[1].context as { autoRenew: boolean }).autoRenew;

  it("is shown to the member, also once monthly has ended", async () => {
    waiting();
    expect(await createSubscriptionForOrder(db.client, { id: "pass" })).toBe("waiting");
    expect(await loadWaitingRenewal(db.session("u"), "u")).toEqual(RENEWAL);
    waiting({ status: "canceled" });
    expect(await loadWaitingRenewal(db.session("u"), "u")).toEqual(RENEWAL);
  });

  it("is not claimed beside monthly that does not stop for the pass", async () => {
    waiting({ metadata: {} });
    expect(await loadWaitingRenewal(db.session("u"), "u")).toBeNull();
    waiting({ status: "canceled", created_at: "2026-03-01T00:00:00Z" });
    expect(await loadWaitingRenewal(db.session("u"), "u")).toBeNull();
  });

  it("can be canceled, and is then never set up", async () => {
    waiting();
    const found = await loadWaitingRenewal(db.client, "u");
    const by = { actor: "customer" as const };
    expect(await stopWaitingRenewal(db.client, "u", found?.orderId ?? "", by)).toBe(true);
    expect(await loadWaitingRenewal(db.session("u"), "u")).toBeNull();
    expect(await createSubscriptionForOrder(db.client, { id: "pass" })).toBe("not-needed");
  });

  it("is stopped by a lost chargeback, and the pass is kept", async () => {
    waiting();
    await event("first", "closed", "lost");
    expect(autoRenew()).toBe(false);
    expect(kinds()).toContain("season_renewal_stopped");
    expect(db.tables.membership_periods[1].revoked_at).toBeNull();
  });
});

describe("a change of plan while one is open", () => {
  it.each([
    ["customer", /payment dispute with your bank is open/],
    ["admin", /chargeback open/],
  ] as const)("is refused by Stripe's own side for the %s", async (actor, words) => {
    seed({ plan: "yearly" }, [order("first", { dispute_status: "open" })]);
    const message = expect.stringMatching(words);
    expect(await changeRenewalPlan(db.client, row(), "monthly", { actor })).toMatchObject({
      ok: false,
      message,
    });
    seed({}, [order("first", { dispute_status: "open" })]);
    expect(
      await restoreRenewalPlan(db.client, row(), "yearly", RENEWS, { actor }),
    ).toMatchObject({ ok: false, message });
    expect(writes()).toHaveLength(0);
  });

  it.each([
    ["customer" as const, "Beacon Plus card and bank purchases and renewals are off on this account."],
    ["admin" as const, "Allow card payments on the member's page first."],
  ])("after a lost one, until the admin allows it (%s)", async (actor, words) => {
    const lost = [order("first", { dispute_status: "lost", dispute_id: "dp_1" })];
    seed({ cancel_at_period_end: true }, lost);
    stripe.cancel_at_period_end = true;
    const message = expect.stringContaining(words);
    expect(await resumeRenewal(db.client, row(), { actor })).toEqual({ ok: false, message });
    expect(writes()).toHaveLength(0);
    db.tables.membership_events.push({
      user_id: "u",
      kind: "card_block_lifted",
      data: { disputes: ["dp_1"] },
    });
    expect(await resumeRenewal(db.client, row(), { actor })).toEqual({ ok: true });

    seed({ plan: "yearly" }, lost);
    expect(await changeRenewalPlan(db.client, row(), "monthly", { actor })).toMatchObject({
      ok: false,
      message,
    });
    seed({}, lost);
    expect(await restoreRenewalPlan(db.client, row(), "yearly", RENEWS, { actor })).toMatchObject({
      ok: false,
      message,
    });
  });

  it("and when the chargebacks cannot be read, with no reason claimed", async () => {
    seed({ plan: "yearly" });
    db.failNext("orders", "select");
    const changed = await changeRenewalPlan(db.client, row(), "monthly");
    expect(changed).toEqual({ ok: false, reason: "failed" });
    seed();
    db.failNext("orders", "select");
    expect(await restoreRenewalPlan(db.client, row(), "yearly", RENEWS)).toEqual({ ok: false });
    db.failNext("orders", "select");
    expect(await resumeRenewal(db.client, row())).toEqual({ ok: false });
    expect(writes()).toHaveLength(0);
  });
});

describe("the end of the paid period", () => {
  const over = async () => {
    const { followUp } = await handleRenewalEvent(
      db.client,
      {
        type: "customer.subscription.deleted",
        created: ends,
        data: { object: { id: "sub_1", metadata: { product: "ffbeacon_membership" } } },
      },
      DEFAULT_COMMERCE_SETTINGS as never,
      {},
    );
    await followUp?.();
  };

  it("is put down to us while held, and the email does not say join again", async () => {
    await event("first", "created");
    vi.setSystemTime(new Date(Date.parse(RENEWS) + 1000));
    await over();
    expect(row()).toMatchObject({ status: "canceled", cancel_reason: "admin", renewal_held_at: NOW });
    const { text, html } = h.send.mock.calls[0][0] as { text: string; html: string };
    expect(text).toContain("You can start a plan by card or bank once it closes.");
    expect(text + html).not.toContain("Join again");
    // Sales are off here, so no other way to pay is named.
    expect(text).not.toContain("You can pay with");
  });

  it("names the other ways to pay while sales are on", async () => {
    db.tables.membership_settings.push({ id: "global", settings: { sales: { enabled: true } } });
    await event("first", "created");
    vi.setSystemTime(new Date(Date.parse(RENEWS) + 1000));
    await over();
    const { text } = h.send.mock.calls[0][0] as { text: string };
    expect(text).toContain("You can pay with PayPal or Venmo now.");
    expect(text).toContain("See the plans: ");
  });

  it("is not put down to the member after a loss either", async () => {
    await event("first", "created");
    await event("first", "closed", "lost");
    await over();
    expect(row()).toMatchObject({ status: "canceled", cancel_reason: "admin" });
    // Card payments are off after a loss, so the email does not send them to checkout.
    const { text } = h.send.mock.calls[0][0] as { text: string };
    expect(text).toContain("Beacon Plus card and bank purchases and renewals are off on this account.");
    expect(text).not.toContain("Join again");
  });
});

describe("an account whose card payments an earlier loss turned off", () => {
  const seedBlocked = () =>
    seed({}, [
      order("first", { dispute_status: "lost", dispute_id: "dp_first" }),
      order("renewal"),
    ]);

  it.each(["won", "warning_closed"])("does not get its renewal back when a later one is %s", async (as) => {
    seedBlocked();
    await event("renewal", "created");
    expect(row().renewal_held_at).toBe(NOW);
    await event("renewal", "closed", as);
    expect(stripe.cancel_at_period_end).toBe(true);
    expect(row()).toMatchObject({
      cancel_at_period_end: true,
      cancel_reason: "admin",
      renewal_held_at: null,
    });
    expect(kinds()).toEqual(["chargeback_renewal_stopped", "chargeback_renewal_stays_off"]);
    expect(h.send).not.toHaveBeenCalled();
    await hourly();
    expect(kinds()).toHaveLength(2);
  });

  it("gets it back once the admin has allowed card payments", async () => {
    seedBlocked();
    db.tables.membership_events.push({
      user_id: "u",
      kind: "card_block_lifted",
      data: { disputes: ["dp_first"], livemode: false },
    });
    await event("renewal", "created");
    await event("renewal", "closed", "won");
    expect(row()).toMatchObject({ cancel_at_period_end: false, renewal_held_at: null });
  });
});

describe("a card page that was open when a chargeback was lost", () => {
  const waiting = (id: string, over: Row = {}) =>
    order(id, {
      payment_status: "unpaid",
      stripe_session_id: `cs_test_${id}`,
      stripe_payment_intent_id: null,
      created_at: NOW,
      ...over,
    });
  const closed = () => calls.filter((c) => c.path.endsWith("/expire")).map((c) => c.path);

  it("is closed, for a membership of this account only", async () => {
    seed({}, [
      order("first"),
      waiting("open"),
      waiting("review", { context: { kind: "team-review" } }),
      waiting("other", { user_id: "x" }),
      waiting("manual", { stripe_session_id: null }),
    ]);
    await event("first", "created");
    await event("first", "closed", "won");
    expect(closed()).toEqual([]);
    await event("first", "created");
    db.tables.orders[0].dispute_status = "open";
    await event("first", "closed", "lost");
    expect(closed()).toEqual(["/checkout/sessions/cs_test_open/expire"]);
  });

  it.each([
    ["unpaid", {}, 1],
    ["renewal", { renewal: true }, 0],
  ])("leaves a note on the order when it is paid all the same (%s)", async (_what, context, notes) => {
    seed({}, [
      order("first", { dispute_status: "lost", dispute_id: "dp_first" }),
      waiting("open", { context: { kind: "membership", plan: "monthly", ...context } }),
    ]);
    const { markPaidIfWon } = await import("@/lib/commerce/orders");
    const client = {
      from: db.client.from.bind(db.client),
      rpc: async () => ({ data: true, error: null }),
    } as unknown as typeof db.client;
    const paid = await markPaidIfWon(
      client,
      db.tables.orders[1] as unknown as Order,
      DEFAULT_COMMERCE_SETTINGS,
      { paidVia: "stripe-webhook", actor: "system", title: "Payment received", via: "stripe" },
    );
    expect(paid.won).toBe(true);
    const noted = db.tables.order_events.filter((e) => e.kind === "note");
    expect(noted).toHaveLength(notes);
    if (notes) {
      expect(noted[0]).toMatchObject({
        order_id: "open",
        visible_to_customer: false,
        title: "Paid while card payments are off for this member",
      });
    }
  });
});

describe("a renewal that an upgrade is ending in the same moment", () => {
  const deleted = async () => {
    const { followUp } = await handleRenewalEvent(
      db.client,
      {
        type: "customer.subscription.deleted",
        created: Date.parse(NOW) / 1000,
        data: { object: { id: "sub_1", metadata: { product: "ffbeacon_membership" } } },
      },
      DEFAULT_COMMERCE_SETTINGS as never,
      {},
    );
    await followUp?.();
  };
  const upgrade = () => cancelSubscriptionNow(db.client, { ...row() }, "upgrade");
  const upgraded = () => {
    expect(row()).toMatchObject({
      status: "canceled",
      cancel_reason: "upgrade",
      canceled_at: NOW,
      renewal_held_at: null,
    });
    const ended = db.tables.membership_events.filter((e) => e.kind === "subscription_canceled");
    expect(ended.map((e) => e.data)).toEqual([{ reason: "upgrade" }]);
    expect(kinds().filter((k) => String(k).startsWith("chargeback_"))).toEqual([]);
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
  };

  it.each([
    ["a chargeback opens", () => event("renewal", "created")],
    ["the hourly run settles one", hourly],
    ["a chargeback is lost", () => event("renewal", "closed", "lost")],
  ])("%s: the upgrade stands and no ended email goes out", async (what, work) => {
    if (work === hourly) db.tables.orders[1].dispute_status = "open";
    // After Stripe ended it and before the upgrade wrote that down.
    meanwhile = work;
    expect(await upgrade()).toBe(true);
    upgraded();
    await deleted();
    await hourly();
    upgraded();
    expect(h.send).not.toHaveBeenCalled();
  });

  it("leaves no mark when the upgrade died before it was written down", async () => {
    await event("first", "created");
    // Marked as held, and ended at Stripe by an upgrade that never finished.
    row().cancel_reason = "upgrade";
    stripe.status = "canceled";
    await deleted();
    expect(row()).toMatchObject({
      status: "canceled",
      cancel_reason: "upgrade",
      renewal_held_at: null,
    });
    expect(h.send).not.toHaveBeenCalled();
  });

  it("takes the mark off a held renewal that is then upgraded", async () => {
    await event("first", "created");
    expect(row().renewal_held_at).toBe(NOW);
    expect(await upgrade()).toBe(true);
    expect(row()).toMatchObject({ cancel_reason: "upgrade", renewal_held_at: null });
    await event("first", "closed", "won");
    expect(kinds()).not.toContain("chargeback_renewal_over");
  });

  it("still ends one Stripe may charge, under the upgrade's reason", async () => {
    seed({ status: "past_due", cancel_reason: "upgrade" });
    stripe.status = "past_due";
    await event("renewal", "created");
    expect(stripe.status).toBe("canceled");
    upgraded();
  });

  it("a declined renewal with no other end is ended for the chargeback", async () => {
    seed({ status: "past_due" });
    stripe.status = "past_due";
    await event("renewal", "created");
    expect(row()).toMatchObject({
      status: "canceled",
      cancel_reason: "admin",
      renewal_held_at: NOW,
    });
    expect(kinds()).toEqual(["subscription_canceled", "chargeback_renewal_stopped"]);
  });

  it("gives the reason back when Stripe refuses to end a declined one", async () => {
    seed({ status: "past_due" });
    stripe.status = "past_due";
    refuse = 2;
    await event("renewal", "created");
    expect(row()).toMatchObject({ status: "past_due", cancel_reason: null, renewal_held_at: NOW });
    await hourly();
    expect(row()).toMatchObject({ status: "canceled", cancel_reason: "admin" });
  });
});

describe("a season pass between seasons", () => {
  it("is turned back on when the win comes before its renewal date", async () => {
    vi.setSystemTime(new Date("2027-03-10T16:00:00Z"));
    seed({ plan: "season", current_period_end: RENEWS });
    db.tables.membership_periods[0].ends_at = "2027-02-01T05:00:00Z";
    await event("first", "created");
    vi.setSystemTime(new Date(NOW));
    await event("first", "closed", "won");
    expect(row()).toMatchObject({ status: "active", cancel_at_period_end: false });
    expect(sent()).toHaveLength(1);
  });
});

describe("a loss, all the way through", () => {
  const withAccess = () => {
    Object.assign(db.tables.orders[0], { subscription_id: "row-1" });
    db.tables.membership_periods[0] = {
      id: "p1",
      user_id: "u",
      plan: "monthly",
      order_id: "first",
      starts_at: "2027-04-01T16:00:00Z",
      ends_at: RENEWS,
      revoked_at: null,
    };
  };

  it("takes the access, ends the renewal and leaves nothing to turn on", async () => {
    h.refund.mockImplementation((...args) => h.realRefund(...args));
    withAccess();
    await event("first", "created");
    await event("first", "closed", "lost");
    expect(db.tables.orders[0]).toMatchObject({
      dispute_status: "lost",
      payment_status: "refunded",
      refunded_cents: 799,
    });
    expect(db.tables.membership_periods[0]).toMatchObject({
      revoked_reason: "refund",
      revoked_at: expect.any(String),
    });
    expect(stripe.status).toBe("canceled");
    expect(row()).toMatchObject({ status: "canceled", renewal_held_at: null });
    // The hold ended before the order said "lost", and the access went after it.
    const order_ = db.log.findIndex((l) => l.table === "orders" && l.value?.dispute_status === "lost");
    const hold = db.log.findIndex(
      (l) => l.table === "membership_subscriptions" && l.value?.renewal_held_at === null,
    );
    const access = db.log.findIndex((l) => l.table === "membership_periods" && l.op === "update");
    expect(hold).toBeGreaterThan(-1);
    expect(hold).toBeLessThan(order_);
    expect(order_).toBeLessThan(access);
    await hourly();
    expect(h.send).not.toHaveBeenCalled();
  });

  it("answers 500 when our database fails, and the resend doubles nothing", async () => {
    h.refund.mockImplementation((...args) => h.realRefund(...args));
    withAccess();
    await event("first", "created");
    process.env.STRIPE_ORDERS_WEBHOOK_SECRET = "whsec_test";
    const deliver = async () => {
      const payload = JSON.stringify({
        id: "evt_1",
        type: "charge.dispute.closed",
        created: Date.parse(NOW) / 1000,
        livemode: false,
        data: { object: { id: "dp_first", amount: 799, payment_intent: "pi_first", status: "lost" } },
      });
      const signature = signPayloadForTest(payload, "whsec_test", Math.floor(Date.now() / 1000));
      const { status } = await POST(
        new Request("http://localhost/api/orders/webhook", {
          method: "POST",
          body: payload,
          headers: { "stripe-signature": signature },
        }),
      );
      return status;
    };
    db.failNext("membership_subscriptions", "update");
    expect(await deliver()).toBe(500);
    expect(db.tables.orders[0].dispute_status).toBe("open");
    expect(row().renewal_held_at).toBe(NOW);

    db.tables.payment_webhook_events = [];
    expect(await deliver()).toBe(200);
    expect(db.tables.orders[0]).toMatchObject({ dispute_status: "lost", refunded_cents: 799 });
    expect(kinds().filter((k) => k === "chargeback_renewal_stays_off")).toHaveLength(1);
    expect(db.tables.order_events.filter((e) => e.kind === "dispute_closed")).toHaveLength(1);
    expect(db.tables.order_events.filter((e) => e.kind === "refunded")).toHaveLength(1);
  });
});
