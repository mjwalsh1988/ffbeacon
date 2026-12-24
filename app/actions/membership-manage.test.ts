/**
 * Cancel, resume and change plan. The database is in memory, Stripe is answered
 * by a fetch mock and email is a stub.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "@/lib/membership/settings";
import { fakeDb } from "@/lib/membership/test-db";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("@/lib/membership/test-db").fakeDb>,
  user: { id: "u" } as { id: string } | null,
  suspended: null as string | null,
  claim: vi.fn(),
  send: vi.fn(),
}));

vi.mock("next/server", () => ({ after: (work: () => unknown) => void work() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.user } }) } }),
  createAdminClient: () => h.db.client,
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({
  suspendedRefusal: async () => h.suspended,
}));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: h.claim }));
vi.mock("@/lib/email/send", () => ({ sendEmail: h.send }));
vi.mock("@/lib/commerce/orders", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/orders")>()),
  customerEmailFor: async () => "u@example.com",
}));

import {
  cancelMembershipRenewalAction,
  changeMembershipPlanAction,
  resumeMembershipRenewalAction,
} from "./membership-manage";

const NOW = "2027-04-10T16:00:00.000Z";
const RENEWS = "2028-04-10T16:00:00.000Z";

let calls: { method: string; path: string; form: Record<string, string> }[];
let stripeStatus: number;
let renewalStatus: string;
let invoices: Record<string, unknown>[];
const writes = () => calls.filter((c) => c.method !== "GET");

const row = (over: Record<string, unknown> = {}) => ({
  id: "row-1",
  user_id: "u",
  plan: "yearly",
  status: "active",
  cancel_at_period_end: false,
  cancel_reason: null,
  current_period_end: RENEWS,
  renewal_amount_cents: 8999,
  coupon_id: null,
  stripe_subscription_id: "sub_1",
  livemode: false,
  stripe_customer_id: "cus_1",
  origin_order_id: "order-1",
  ...over,
});

function seed(over: Record<string, unknown> | null = {}) {
  h.db = fakeDb({
    membership_subscriptions: [
      ...(over ? [row(over)] : []),
      row({ id: "row-other", user_id: "other", stripe_subscription_id: "sub_other" }),
    ],
    membership_periods: [{ id: "p1", user_id: "u", ends_at: RENEWS, revoked_at: null }],
    membership_events: [],
    membership_settings: [],
    products: [
      { id: "p-m", membership_plan: "monthly", price_cents: 750 },
      { id: "p-s", membership_plan: "season", price_cents: 4499 },
    ],
    coupons: [],
  });
}

const mine = () => h.db.tables.membership_subscriptions[0];
const kinds = () => h.db.tables.membership_events.map((e) => e.kind);
const realKey = process.env.STRIPE_SECRET_KEY;

beforeEach(() => {
  vi.clearAllMocks();
  process.env.STRIPE_SECRET_KEY = "sk_test_abc123";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.user = { id: "u" };
  h.suspended = null;
  h.claim.mockResolvedValue(true);
  h.send.mockResolvedValue({ ok: true });
  calls = [];
  stripeStatus = 200;
  renewalStatus = "active";
  invoices = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = url.replace("https://api.stripe.com/v1", "");
    calls.push({
      method: init.method ?? "GET",
      path,
      form: Object.fromEntries(new URLSearchParams((init.body as string) ?? "")),
    });
    const body = path.startsWith("/invoices?")
      ? { data: invoices }
      : { id: "sub_1", status: renewalStatus, items: { data: [{ id: "si_1" }] } };
    return new Response(JSON.stringify(body), { status: stripeStatus });
  });
  seed();
});

afterEach(() => {
  process.env.STRIPE_SECRET_KEY = realKey;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ALL = [
  ["cancel", () => cancelMembershipRenewalAction()],
  ["resume", () => resumeMembershipRenewalAction()],
  ["change", () => changeMembershipPlanAction("monthly")],
] as const;

describe("the checks", () => {
  it.each(ALL)("%s needs a signed-in account", async (_name, run) => {
    h.user = null;
    expect(await run()).toMatchObject({ ok: false, code: "signin" });
    expect(calls).toHaveLength(0);
  });

  it.each(ALL.filter(([name]) => name !== "cancel"))(
    "%s is refused for a suspended account",
    async (_name, run) => {
      h.suspended = "Suspended.";
      expect(await run()).toMatchObject({ ok: false, message: "Suspended." });
      expect(calls).toHaveLength(0);
    },
  );

  it("lets a suspended account cancel", async () => {
    h.suspended = "Suspended.";
    expect(await cancelMembershipRenewalAction()).toMatchObject({ ok: true, changed: true });
    expect(mine()).toMatchObject({ cancel_at_period_end: true });
  });

  it.each(ALL)("%s never touches another account's renewal", async (_name, run) => {
    seed(null);
    expect(await run()).toMatchObject({ ok: false, code: "refused" });
    expect(calls).toHaveLength(0);
    expect(h.db.tables.membership_subscriptions[0]).toMatchObject({ status: "active" });
  });

  it.each([
    ["cancel", () => cancelMembershipRenewalAction(), {}],
    ["resume", () => resumeMembershipRenewalAction(), { cancel_at_period_end: true }],
    ["change", () => changeMembershipPlanAction("monthly"), {}],
  ])("%s stops at the rate limit before Stripe", async (_name, run, over) => {
    seed(over);
    h.claim.mockResolvedValue(false);
    expect(await run()).toMatchObject({ ok: false, message: expect.stringContaining("minute") });
    expect(calls).toHaveLength(0);
  });

  it("answers a failed read without throwing", async () => {
    h.db.failNext("membership_subscriptions", "select");
    expect(await cancelMembershipRenewalAction()).toMatchObject({ ok: false, code: "refused" });
  });
});

describe("cancel", () => {
  it("turns renewal off at the period end and emails once", async () => {
    expect(await cancelMembershipRenewalAction()).toEqual({
      ok: true,
      changed: true,
      message: "Renewal canceled. You have Beacon Plus through April 10, 2028.",
    });
    expect(writes()[0].form).toEqual({ cancel_at_period_end: "true" });
    expect(mine()).toMatchObject({ cancel_at_period_end: true, status: "active" });
    await vi.waitFor(() => expect(kinds()).toEqual(["renewal_turned_off", "email_sent"]));
    expect(h.db.tables.membership_events[0]).toMatchObject({ actor: "customer" });
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it("is quiet when already canceled", async () => {
    seed({ cancel_at_period_end: true });
    expect(await cancelMembershipRenewalAction()).toMatchObject({ ok: true, changed: false });
    expect(calls).toHaveLength(0);
    expect(h.send).not.toHaveBeenCalled();
    expect(h.claim).not.toHaveBeenCalled();
  });

  it("ends a renewal whose charge has started, so the card is not charged", async () => {
    vi.setSystemTime(new Date("2028-04-10T16:20:00.000Z"));
    seed({ current_period_end: "2029-04-10T16:00:00.000Z" });
    invoices = [{ id: "in_1", status: "draft", billing_reason: "subscription_cycle" }];
    expect(await cancelMembershipRenewalAction()).toMatchObject({
      ok: true,
      message: "Renewal canceled. Your membership ended April 10, 2028.",
    });
    expect(writes().map((c) => `${c.method} ${c.path}`)).toEqual([
      "DELETE /subscriptions/sub_1",
      "POST /invoices/in_1",
    ]);
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it("states the end of a year charged a moment ago", async () => {
    vi.setSystemTime(new Date("2028-04-10T17:20:00.000Z"));
    seed({ current_period_end: "2029-04-10T16:00:00.000Z" });
    invoices = [{ id: "in_1", status: "paid", billing_reason: "subscription_cycle" }];
    expect(await cancelMembershipRenewalAction()).toMatchObject({
      message: "Renewal canceled. You have Beacon Plus through April 10, 2029.",
    });
  });

  it("ends a declined renewal at once, keyed as the ended email", async () => {
    seed({ status: "past_due" });
    renewalStatus = "past_due";
    expect(await cancelMembershipRenewalAction()).toMatchObject({ ok: true });
    expect(writes()[0].method).toBe("DELETE");
    expect(mine()).toMatchObject({ status: "canceled", cancel_reason: "customer" });
    expect(h.db.tables.membership_events.at(-1)?.data).toMatchObject({ key: "ended:row-1" });
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it("sends no second ended email when the webhook's is already claimed", async () => {
    seed({ status: "past_due" });
    renewalStatus = "past_due";
    h.db.tables.membership_events.push({
      id: "webhook",
      kind: "email_sent",
      data: { key: "ended:row-1", status: "sending" },
    });
    expect(await cancelMembershipRenewalAction()).toMatchObject({ ok: true });
    expect(h.send).not.toHaveBeenCalled();
  });

  it("still reports the cancel when its email cannot be claimed", async () => {
    seed({ status: "past_due" });
    renewalStatus = "past_due";
    h.db.failNext("membership_events", "select");
    expect(await cancelMembershipRenewalAction()).toMatchObject({ ok: true, changed: true });
    expect(mine()).toMatchObject({ status: "canceled" });
  });

  it.each(["active", "past_due"])("leaves a %s row as it was when Stripe fails", async (status) => {
    seed({ status });
    stripeStatus = 500;
    expect(await cancelMembershipRenewalAction()).toMatchObject({
      ok: false,
      message: "That did not go through. Nothing changed. Try again.",
    });
    expect(mine()).toMatchObject({ status, cancel_at_period_end: false, cancel_reason: null });
    expect(h.send).not.toHaveBeenCalled();
  });
});

describe("resume", () => {
  it("turns renewal back on", async () => {
    seed({ cancel_at_period_end: true });
    expect(await resumeMembershipRenewalAction()).toEqual({
      ok: true,
      changed: true,
      message: "Renewal is on. Your next payment is $89.99 on April 10, 2028.",
    });
    expect(calls[0].form).toEqual({ cancel_at_period_end: "false" });
    expect(mine()).toMatchObject({ cancel_at_period_end: false });
    await vi.waitFor(() => expect(h.send).toHaveBeenCalledTimes(1));
  });

  it("refuses a past due renewal", async () => {
    seed({ status: "past_due", cancel_at_period_end: true });
    expect(await resumeMembershipRenewalAction()).toMatchObject({
      ok: false,
      message: expect.stringContaining("Your card was declined."),
    });
    expect(calls).toHaveLength(0);
  });

  it("counts the time left to fix a card from the decline", async () => {
    seed({ status: "past_due", past_due_since: "2027-08-01T12:00:00.000Z" });
    Object.assign(h.db.tables.membership_periods[0], {
      order_id: "order-1",
      ends_at: "2027-02-01T05:00:00.000Z",
    });
    expect(await resumeMembershipRenewalAction()).toMatchObject({
      message: "Your card was declined. Update it by August 8, 2027 to keep Beacon Plus.",
    });
  });

  it("says an ended membership has ended", async () => {
    seed({ status: "canceled" });
    vi.setSystemTime(new Date("2028-05-01T00:00:00.000Z"));
    expect(await resumeMembershipRenewalAction()).toMatchObject({
      ok: false,
      message: "Your membership ended April 10, 2028.",
    });
  });

  it("leaves the row alone when Stripe fails", async () => {
    seed({ cancel_at_period_end: true });
    stripeStatus = 500;
    expect(await resumeMembershipRenewalAction()).toMatchObject({ ok: false });
    expect(mine()).toMatchObject({ cancel_at_period_end: true });
  });
});

describe("change plan", () => {
  it("rejects a plan that does not exist", async () => {
    expect(await changeMembershipPlanAction("gold")).toMatchObject({ ok: false });
    expect(h.claim).not.toHaveBeenCalled();
  });

  it("schedules a downgrade at the product's price", async () => {
    expect(await changeMembershipPlanAction("monthly")).toEqual({
      ok: true,
      changed: true,
      message: "Your plan changes to monthly on April 10, 2028.",
    });
    expect(mine()).toMatchObject({ plan: "monthly", renewal_amount_cents: 750 });
    await vi.waitFor(() => expect(h.send).toHaveBeenCalledTimes(1));
    expect(h.send.mock.calls[0][0].text).toContain("$7.50");
    expect(kinds()).toContain("plan_changed");
  });

  it("sends an upgrade to checkout", async () => {
    seed({ plan: "monthly" });
    expect(await changeMembershipPlanAction("yearly")).toMatchObject({
      ok: false,
      code: "checkout",
      redirect: "/plus/checkout?plan=yearly",
    });
    expect(calls).toHaveLength(0);
  });

  it("does nothing for the plan already set", async () => {
    expect(await changeMembershipPlanAction("yearly")).toMatchObject({ ok: true, changed: false });
    expect(calls).toHaveLength(0);
  });

  it("asks to try again while a renewal charge is in progress", async () => {
    invoices = [{ id: "in_1", status: "open", billing_reason: "subscription_cycle" }];
    expect(await changeMembershipPlanAction("monthly")).toMatchObject({
      ok: false,
      message: "Your renewal is being processed right now. Try again in about an hour.",
    });
    expect(writes()).toHaveLength(0);
  });

  it("asks for renewal to be on first", async () => {
    seed({ cancel_at_period_end: true });
    expect(await changeMembershipPlanAction("monthly")).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
  });

  it("leaves the row alone when Stripe fails", async () => {
    stripeStatus = 500;
    expect(await changeMembershipPlanAction("monthly")).toMatchObject({ ok: false });
    expect(mine()).toMatchObject({ plan: "yearly", renewal_amount_cents: 8999 });
    expect(h.send).not.toHaveBeenCalled();
  });
});
