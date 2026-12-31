/**
 * Cancel, resume and change plan. The database is in memory, Stripe is answered
 * by a fetch mock and email is a stub.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "@/lib/membership/settings";
import { createSubscriptionForOrder } from "@/lib/membership/stripe";
import { fakeDb } from "@/lib/membership/test-db";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("@/lib/membership/test-db").fakeDb>,
  user: { id: "u" } as { id: string } | null,
  suspended: null as string | null,
  claim: vi.fn(),
  send: vi.fn(),
  /** Stands in for the Stripe side of the four changes; null runs the real one. */
  stripeSide: null as null | (() => Promise<unknown>),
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
vi.mock("@/lib/membership/stripe", async (original) => {
  const real = await original<typeof import("@/lib/membership/stripe")>();
  const wrap =
    (run: (...args: never[]) => Promise<unknown>) =>
    (...args: never[]) =>
      h.stripeSide ? h.stripeSide() : run(...args);
  return {
    ...real,
    cancelRenewal: wrap(real.cancelRenewal),
    resumeRenewal: wrap(real.resumeRenewal),
    changeRenewalPlan: wrap(real.changeRenewalPlan),
    restoreRenewalPlan: wrap(real.restoreRenewalPlan),
  };
});
vi.mock("@/lib/commerce/orders", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/orders")>()),
  customerEmailFor: async () => "u@example.com",
}));

import {
  applyMembershipCardAction,
  cancelMembershipRenewalAction,
  changeMembershipPlanAction,
  keepMembershipPlanAction,
  resumeMembershipRenewalAction,
  updateMembershipCardAction,
} from "./membership-manage";

const NOW = "2027-04-10T16:00:00.000Z";
const RENEWS = "2028-04-10T16:00:00.000Z";

let calls: { method: string; path: string; form: Record<string, string> }[];
let stripeStatus: number;
let renewalStatus: string;
let invoices: Record<string, unknown>[];
let card: { id: string; created: number } | null;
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
      row({
        id: "row-other",
        user_id: "other",
        stripe_subscription_id: "sub_other",
        origin_order_id: "order-other",
      }),
    ],
    membership_periods: [
      { id: "p1", user_id: "u", starts_at: "2027-04-10T15:00:00.000Z", ends_at: RENEWS, revoked_at: null },
    ],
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
  h.stripeSide = null;
  h.claim.mockResolvedValue(true);
  h.send.mockResolvedValue({ ok: true });
  calls = [];
  stripeStatus = 200;
  renewalStatus = "active";
  invoices = [];
  card = null;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = url.replace("https://api.stripe.com/v1", "");
    calls.push({
      method: init.method ?? "GET",
      path,
      form: Object.fromEntries(new URLSearchParams((init.body as string) ?? "")),
    });
    const body = path.startsWith("/invoices?")
      ? { data: invoices }
      : path.startsWith("/subscriptions?")
        ? { data: [] }
        : path === "/billing_portal/sessions"
        ? { url: "https://billing.stripe.com/p/session/x" }
        : path.startsWith("/customers/")
          ? { id: "cus_1", invoice_settings: { default_payment_method: card } }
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

  /** What claimRateLimitSlot does when the limit cannot be read. */
  const unreadable = () =>
    h.claim.mockImplementation(async ({ onFailure }: { onFailure?: () => void }) => {
      onFailure?.();
      return false;
    });

  it("lets a cancel through when the limit cannot be read, and nothing else", async () => {
    unreadable();
    expect(await cancelMembershipRenewalAction()).toMatchObject({ ok: true, changed: true });
    expect(mine()).toMatchObject({ cancel_at_period_end: true });
    calls = [];
    expect(await resumeMembershipRenewalAction()).toMatchObject({ ok: false });
    seed();
    expect(await changeMembershipPlanAction("monthly")).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
  });

  it("counts cancels apart from the other changes", async () => {
    await cancelMembershipRenewalAction();
    await resumeMembershipRenewalAction();
    expect(h.claim.mock.calls.map(([claim]) => claim.bucket)).toEqual([
      "membership-cancel",
      "membership-manage",
    ]);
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

  it("emails each cancel of one renewal, under its own key", async () => {
    const steps = [
      cancelMembershipRenewalAction,
      resumeMembershipRenewalAction,
      cancelMembershipRenewalAction,
    ];
    for (const [i, step] of steps.entries()) {
      vi.setSystemTime(new Date(Date.parse(NOW) + i * 60_000));
      expect(await step()).toMatchObject({ ok: true, changed: true });
      await vi.waitFor(() => expect(h.send).toHaveBeenCalledTimes(i + 1));
    }
    const at = Date.parse(NOW);
    const keys = h.db.tables.membership_events
      .filter((e) => e.kind === "email_sent")
      .map((e) => (e.data as { key: string }).key);
    expect(keys).toEqual([
      `renewal_canceled:current:row-1:${at}`,
      `renewal_resumed:on:row-1:${at + 60_000}`,
      `renewal_canceled:current:row-1:${at + 120_000}`,
    ]);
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

  it("ends a declined renewal already set not to renew, whose card is still tried", async () => {
    seed({ status: "past_due", cancel_at_period_end: true });
    renewalStatus = "past_due";
    expect(await cancelMembershipRenewalAction()).toMatchObject({ ok: true, changed: true });
    expect(writes()[0]).toMatchObject({ method: "DELETE", path: "/subscriptions/sub_1" });
    expect(mine()).toMatchObject({ status: "canceled" });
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

const SEASON_START = "2027-08-01T04:00:00.000Z";
const SEASON_RENEWS = "2028-08-01T04:00:00.000Z";

/** Monthly kept until a season pass whose own renewal waits for it to stop. */
function kept(over: Record<string, unknown> | null = {}) {
  seed(
    over && {
      plan: "monthly",
      current_period_end: "2027-05-10T16:00:00.000Z",
      renewal_amount_cents: 799,
      metadata: { cancel_at: Date.parse(SEASON_START) / 1000 },
      ...over,
    },
  );
  h.db.tables.membership_periods = [
    {
      id: "m",
      user_id: "u",
      plan: "monthly",
      starts_at: "2027-04-10T15:00:00.000Z",
      ends_at: "2027-05-10T16:00:00.000Z",
      order_id: "order-1",
      revoked_at: null,
    },
    {
      id: "s",
      user_id: "u",
      plan: "season",
      season_year: 2027,
      starts_at: SEASON_START,
      ends_at: "2028-02-01T05:00:00.000Z",
      order_id: "order-s",
      revoked_at: null,
    },
  ];
  h.db.tables.orders = [
    {
      id: "order-s",
      user_id: "u",
      payment_status: "paid",
      payment_method: "stripe",
      paid_at: "2027-04-01T00:00:00.000Z",
      livemode: false,
      subscription_id: null,
      stripe_payment_intent_id: "pi_1",
      context: {
        kind: "membership",
        plan: "season",
        autoRenew: true,
        renewsAt: SEASON_RENEWS,
        renewalCents: 4499,
        monthlyEnding: { choice: "until-season", subscriptionId: "row-1", stopsAt: SEASON_START, text: "" },
      },
    },
  ];
}
const passOrder = () => h.db.tables.orders[0].context as Record<string, unknown>;
/** What the hourly run does with the waiting order. */
const hourly = () => createSubscriptionForOrder(h.db.client, { id: "order-s" });
const ACCESS =
  "You have Beacon Plus through May 10, 2027. Access stops then and comes back on August 1, 2027, when your season pass starts.";
const STILL_ON =
  "You still have a season pass renewal: $44.99 will be charged on August 1, 2028. You canceled monthly only.";
const fact = (stillOn: boolean) => ({ stillOn, renewsAt: SEASON_RENEWS, amountCents: 4499 });

describe("cancel with a season pass renewal still to come", () => {
  it("stops monthly only, and says the season pass still renews", async () => {
    kept();
    expect(await cancelMembershipRenewalAction()).toEqual({
      ok: true,
      changed: true,
      message: `Monthly renewal canceled. ${ACCESS} ${STILL_ON}`,
      seasonRenewal: fact(true),
    });
    expect(mine()).toMatchObject({ status: "canceled", cancel_reason: "customer" });
    expect(passOrder()).toMatchObject({ autoRenew: true });
    const { text } = h.send.mock.calls[0][0];
    expect(text).toContain(STILL_ON);
    expect(text).not.toContain("You will not be charged again");
  });

  it("stops both when asked, and no later run can set the season's up", async () => {
    kept();
    h.suspended = "Suspended.";
    expect(await cancelMembershipRenewalAction({ scope: "both" })).toEqual({
      ok: true,
      changed: true,
      message: `Monthly and season pass renewals canceled. ${ACCESS}`,
      seasonRenewal: fact(false),
    });
    expect(mine()).toMatchObject({ status: "canceled" });
    expect(passOrder()).toMatchObject({ autoRenew: false, renewsAt: null, renewalCents: null });
    // The pass already paid for stays.
    expect(h.db.tables.membership_periods[1]).toMatchObject({ revoked_at: null });
    expect(await hourly()).toBe("not-needed");
    expect(h.db.tables.membership_subscriptions).toHaveLength(2);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.send.mock.calls[0][0].text).toContain("You will not be charged again.");
  });

  it("stops the season's alone, once monthly has gone or while it runs", async () => {
    kept(null);
    h.suspended = "Suspended.";
    expect(await cancelMembershipRenewalAction({ scope: "season" })).toMatchObject({
      ok: true,
      changed: true,
      message: `Season pass renewal canceled. You keep the season pass you already paid for. ${ACCESS}`,
      seasonRenewal: fact(false),
    });
    expect(await hourly()).toBe("not-needed");

    kept();
    expect(await cancelMembershipRenewalAction({ scope: "season" })).toMatchObject({
      message: expect.stringContaining("Your monthly renewal is still on. It stops August 1, 2027."),
    });
    expect(mine()).toMatchObject({ status: "active" });
    expect(writes()).toHaveLength(0);
  });

  it("cancels the season's renewal the usual way once it has been set up", async () => {
    kept({ plan: "season", origin_order_id: "order-s", current_period_end: SEASON_RENEWS, metadata: {} });
    expect(await cancelMembershipRenewalAction({ scope: "season" })).toMatchObject({ ok: true, changed: true });
    expect(mine()).toMatchObject({ cancel_at_period_end: true });
  });

  it("ends one the hourly run made while it was being stopped", async () => {
    kept();
    mine().status = "canceled";
    h.db.tables.membership_subscriptions.push(
      row({ id: "made", plan: "season", status: "pending", origin_order_id: "order-s", stripe_subscription_id: null }),
    );
    // Read before that row existed.
    const { stopWaitingRenewal } = await import("@/lib/membership/waiting-renewal");
    const by = { actor: "customer" as const };
    expect(await stopWaitingRenewal(h.db.client, "u", "order-s", by)).toBe(true);
    expect(h.db.tables.membership_subscriptions.at(-1)).toMatchObject({ id: "made", status: "canceled" });
    // Another account's order is out of reach.
    kept();
    expect(await stopWaitingRenewal(h.db.client, "other", "order-s", by)).toBe(false);
    expect(passOrder()).toMatchObject({ autoRenew: true });
  });

  it("says so when both were asked for and the season's could not be stopped", async () => {
    kept();
    h.db.failNext("orders", "update");
    const failed =
      "We could not cancel your season pass renewal. It is still on: $44.99 will be charged on August 1, 2028.";
    expect(await cancelMembershipRenewalAction({ scope: "both" })).toEqual({
      ok: true,
      changed: true,
      message: `Monthly renewal canceled. ${failed} Try again. ${ACCESS}`,
      seasonRenewal: fact(true),
    });
    const { subject, text } = h.send.mock.calls[0][0];
    expect(subject).toBe("Your season pass renewal is still on");
    expect(text).toContain(failed);
    expect(text).not.toContain("monthly only");
    expect(text).not.toContain("You will not be charged again");
  });

  it("names the next monthly charge when monthly has no stop date yet", async () => {
    kept({ metadata: {} });
    const on = "Your monthly renewal is still on: $7.99 will be charged on May 10, 2027.";
    expect(await cancelMembershipRenewalAction({ scope: "season" })).toMatchObject({
      ok: true,
      message: expect.stringContaining(on),
    });
    await vi.waitFor(() => expect(h.send).toHaveBeenCalledTimes(1));
    const { text } = h.send.mock.calls[0][0];
    expect(text).toContain(on);
    expect(text).not.toContain("You will not be charged again");
  });

  it("does not say so while a declined monthly charge is still being tried", async () => {
    kept({ metadata: {}, cancel_at_period_end: true, status: "past_due" });
    await cancelMembershipRenewalAction({ scope: "season" });
    await vi.waitFor(() => expect(h.send).toHaveBeenCalledTimes(1));
    const { text } = h.send.mock.calls[0][0];
    expect(text).toContain("Your monthly renewal is still on.");
    expect(text).not.toContain("You will not be charged again");
  });

  it("says nothing more is charged when monthly is already off", async () => {
    kept({ metadata: {}, cancel_at_period_end: true });
    await cancelMembershipRenewalAction({ scope: "season" });
    await vi.waitFor(() => expect(h.send).toHaveBeenCalledTimes(1));
    expect(h.send.mock.calls[0][0].text).toContain("You will not be charged again.");
  });

  it("stops the last part month, whose flag is already set while its charge is prepared", async () => {
    vi.setSystemTime(new Date("2027-07-10T16:10:00.000Z"));
    kept({ cancel_at_period_end: true, current_period_end: SEASON_START });
    invoices = [{ id: "in_1", status: "draft", billing_reason: "subscription_cycle" }];
    expect(await cancelMembershipRenewalAction()).toMatchObject({ ok: true, changed: true });
    expect(writes().map((c) => `${c.method} ${c.path}`)).toEqual([
      "DELETE /subscriptions/sub_1",
      "POST /invoices/in_1",
    ]);
  });

  it("refuses a bad choice, a season renewal that is not there and a full rate limit", async () => {
    expect(await cancelMembershipRenewalAction({ scope: "all" })).toMatchObject({ ok: false });
    expect(await cancelMembershipRenewalAction({ scope: "season" })).toMatchObject({
      ok: false,
      message: "You have no season pass renewal to cancel.",
    });
    expect(calls).toHaveLength(0);
    kept(null);
    h.claim.mockResolvedValue(false);
    expect(await cancelMembershipRenewalAction({ scope: "season" })).toMatchObject({ ok: false });
    expect(passOrder()).toMatchObject({ autoRenew: true });
  });

  it("cannot be turned back on", async () => {
    kept();
    expect(await resumeMembershipRenewalAction()).toMatchObject({
      ok: false,
      message: expect.stringContaining("is set to stop August 1, 2027 and cannot be turned back on"),
    });
    expect(calls).toHaveLength(0);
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
      message: expect.stringContaining("Your payment was declined."),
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
      message: "Your payment was declined. Update your payment method by August 8, 2027 to keep Beacon Plus. Saving a new payment method charges your overdue renewal right away.",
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

/** A yearly year being lived, with the renewal already moved down to monthly. */
function scheduled(over: Record<string, unknown> = {}, event: Record<string, unknown> | null = {}) {
  seed({ plan: "monthly", renewal_amount_cents: 750, renewal_list_cents: 750, ...over });
  Object.assign(h.db.tables.membership_periods[0], {
    plan: "yearly",
    starts_at: "2027-04-10T15:00:00.000Z",
    subscription_id: "row-1",
    order_id: "order-1",
  });
  h.db.tables.products.push({ id: "p-y", membership_plan: "yearly", price_cents: 9999 });
  if (event) {
    h.db.tables.membership_events.push({
      id: "e1",
      kind: "plan_changed",
      subscription_id: "row-1",
      created_at: NOW,
      data: {
        from: "yearly",
        to: "monthly",
        previousAmountCents: 8999,
        previousListCents: 8999,
        previousCouponId: null,
        previousCouponCode: null,
        previousPeriodEnd: RENEWS,
        ...event,
      },
    });
  }
}

describe("keep my current plan", () => {
  it("restores the earlier price and date with no charge, and emails", async () => {
    scheduled();
    expect(await keepMembershipPlanAction()).toEqual({
      ok: true,
      changed: true,
      message: "You are keeping yearly. Your next payment is $89.99 on April 10, 2028.",
    });
    const update = writes().find((c) => c.path === "/subscriptions/sub_1");
    expect(update?.form).toMatchObject({
      proration_behavior: "none",
      trial_end: String(Date.parse(RENEWS) / 1000),
      "items[0][price_data][unit_amount]": "8999",
      "metadata[plan]": "yearly",
    });
    expect(mine()).toMatchObject({ plan: "yearly", renewal_amount_cents: 8999 });
    expect(h.db.tables.membership_events.find((e) => e.title?.toString().startsWith("Kept"))).toMatchObject({
      actor: "customer",
    });
    await vi.waitFor(() => expect(h.send).toHaveBeenCalledTimes(1));
  });

  it("refuses a renewal set to stop for a season pass", async () => {
    scheduled({ metadata: { cancel_at: Date.parse("2028-08-01T04:00:00.000Z") / 1000 } });
    expect(await keepMembershipPlanAction()).toMatchObject({
      ok: false,
      message: "There is no plan change to undo.",
    });
    expect(calls).toHaveLength(0);
    expect(h.claim).not.toHaveBeenCalled();
  });

  it("uses today's price when the move recorded none", async () => {
    scheduled({}, null);
    expect(await keepMembershipPlanAction()).toMatchObject({ ok: true });
    expect(mine()).toMatchObject({ plan: "yearly", renewal_amount_cents: 9999 });
  });

  it("refuses an off sale plan only when there is no earlier price", async () => {
    scheduled({}, null);
    h.db.tables.products.at(-1)!.is_active = false;
    expect(await keepMembershipPlanAction()).toMatchObject({
      ok: false,
      message: "That plan is not on sale right now.",
    });
    expect(writes()).toHaveLength(0);
  });

  it("refuses when no move down is pending", async () => {
    expect(await keepMembershipPlanAction()).toMatchObject({
      ok: false,
      message: "There is no plan change to undo.",
    });
    expect(calls).toHaveLength(0);
    expect(h.claim).not.toHaveBeenCalled();
  });

  it("never moves up to a plan that was not paid for", async () => {
    scheduled();
    h.db.tables.membership_periods[0].plan = "monthly";
    expect(await keepMembershipPlanAction()).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
    expect(mine()).toMatchObject({ plan: "monthly" });
  });

  it("waits while a renewal invoice is being prepared", async () => {
    scheduled();
    invoices = [{ id: "in_1", status: "draft", billing_reason: "subscription_cycle" }];
    expect(await keepMembershipPlanAction()).toMatchObject({
      ok: false,
      message: "Your renewal is being processed right now. Try again in about an hour.",
    });
    expect(writes()).toHaveLength(0);
  });

  it("refuses the wrong Stripe mode, a suspended account and a full rate limit", async () => {
    scheduled({ livemode: true });
    expect(await keepMembershipPlanAction()).toMatchObject({ ok: false });
    scheduled();
    h.suspended = "Suspended.";
    expect(await keepMembershipPlanAction()).toMatchObject({ message: "Suspended." });
    h.suspended = null;
    h.claim.mockResolvedValue(false);
    expect(await keepMembershipPlanAction()).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
  });

  it("touches only the signed-in account's renewal", async () => {
    seed(null);
    expect(await keepMembershipPlanAction()).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
  });
});

describe("a change Stripe took that could not be confirmed here", () => {
  const UNCONFIRMED = "We could not confirm that change. Reload this page to see where it stands.";
  const CHANGES = [
    ["cancel", () => cancelMembershipRenewalAction(), () => seed()],
    ["resume", () => resumeMembershipRenewalAction(), () => seed({ cancel_at_period_end: true })],
    ["change", () => changeMembershipPlanAction("monthly"), () => seed()],
    ["keep", () => keepMembershipPlanAction(), () => scheduled()],
  ] as const;

  it.each(CHANGES)("%s never says nothing changed", async (_name, run, prepare) => {
    prepare();
    h.stripeSide = async () => ({ ok: false, reason: "failed", unconfirmed: true });
    expect(await run()).toEqual({ ok: false, code: "refused", message: UNCONFIRMED });
    expect(h.send).not.toHaveBeenCalled();
  });

  it.each(CHANGES)("%s still says so when nothing did change", async (_name, run, prepare) => {
    prepare();
    h.stripeSide = async () => ({ ok: false, reason: "failed" });
    expect(await run()).toMatchObject({ ok: false, message: expect.stringContaining("Nothing changed") });
  });

  it.each(CHANGES)("%s says so when Stripe accepts and our own write fails", async (name, run, prepare) => {
    prepare();
    h.db.failNext("membership_subscriptions", "update");
    expect(await run(), name).toMatchObject({ ok: false, message: UNCONFIRMED });
    expect(writes().length).toBeGreaterThan(0);
  });

  it("covers a failed read after the change went through", async () => {
    h.stripeSide = async () => {
      h.db.failNext("membership_subscriptions", "select");
      return { ok: true };
    };
    expect(await changeMembershipPlanAction("monthly")).toMatchObject({ ok: false, message: UNCONFIRMED });
  });
});

function withCustomer(over: Record<string, unknown> | null = {}) {
  seed(over);
  h.db.tables.stripe_customers = [
    { user_id: "other", livemode: false, stripe_customer_id: "cus_other" },
    { user_id: "u", livemode: false, stripe_customer_id: "cus_1" },
  ];
}

describe("update your payment method", () => {
  it("opens Stripe's card page for the account's own customer", async () => {
    withCustomer({ status: "past_due" });
    expect(await updateMembershipCardAction()).toEqual({
      ok: true,
      url: "https://billing.stripe.com/p/session/x",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].form).toMatchObject({
      customer: "cus_1",
      "flow_data[type]": "payment_method_update",
      "flow_data[after_completion][type]": "redirect",
    });
    expect(calls[0].form.return_url).toMatch(/\/my-beacon\/membership$/);
  });

  it.each([
    ["no live renewal", null, true],
    ["another mode", { livemode: true }, true],
    ["no customer", {}, false],
  ])("refuses with %s", async (_name, over, customer) => {
    withCustomer(over);
    if (!customer) h.db.tables.stripe_customers = [];
    expect(await updateMembershipCardAction()).toMatchObject({ ok: false, code: "refused" });
    expect(calls).toHaveLength(0);
  });

  it("is refused for a suspended account, at both steps", async () => {
    withCustomer({ status: "past_due" });
    h.suspended = "Suspended.";
    const refusal = { ok: false, code: "refused", message: "Suspended." };
    expect(await updateMembershipCardAction()).toEqual(refusal);
    expect(await applyMembershipCardAction()).toEqual(refusal);
    expect(calls).toHaveLength(0);
    expect(h.claim).not.toHaveBeenCalled();
  });

  it("needs a session and a rate limit slot", async () => {
    withCustomer();
    h.user = null;
    expect(await updateMembershipCardAction()).toMatchObject({ code: "signin" });
    h.user = { id: "u" };
    h.claim.mockResolvedValue(false);
    expect(await updateMembershipCardAction()).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
  });

  it("answers plainly when Stripe has no portal configuration", async () => {
    withCustomer();
    stripeStatus = 400;
    expect(await updateMembershipCardAction()).toMatchObject({
      ok: false,
      message: expect.stringContaining("could not open the payment method page"),
    });
  });

  it("moves the renewal to the card just added", async () => {
    withCustomer();
    card = { id: "pm_new", created: Date.parse(NOW) / 1000 - 60 };
    expect(await applyMembershipCardAction()).toMatchObject({ ok: true, changed: true });
    expect(writes()[0]).toMatchObject({
      path: "/subscriptions/sub_1",
      form: { default_payment_method: "pm_new" },
    });
  });

  it("tries a declined payment with the new card and says it went through", async () => {
    withCustomer({ status: "past_due" });
    card = { id: "pm_new", created: Date.parse(NOW) / 1000 - 60 };
    invoices = [{ id: "in_1", status: "open", billing_reason: "subscription_cycle" }];
    vi.stubGlobal("fetch", ((inner) => async (url: string, init: RequestInit) =>
      url.endsWith("/invoices/in_1/pay")
        ? new Response(JSON.stringify({ id: "in_1", status: "paid" }))
        : inner(url, init))(globalThis.fetch as (u: string, i: RequestInit) => Promise<Response>));
    expect(await applyMembershipCardAction()).toMatchObject({
      ok: true,
      message:
        "Your new payment method is saved and the payment went through. This page can take a few minutes to show it.",
    });
  });

  it("says it went through when the invoice was paid before the page asked", async () => {
    withCustomer({ status: "past_due" });
    card = { id: "pm_new", created: Date.parse(NOW) / 1000 - 60 };
    invoices = [{ id: "in_1", status: "paid", billing_reason: "subscription_cycle" }];
    expect(await applyMembershipCardAction()).toMatchObject({
      ok: true,
      message:
        "Your new payment method is saved and the payment went through. This page can take a few minutes to show it.",
    });
    expect(writes().filter((c) => c.path.endsWith("/pay"))).toHaveLength(0);
  });

  it("asks for no new card on a declined renewal that is off", async () => {
    seed({ status: "past_due", cancel_at_period_end: true, past_due_since: NOW });
    expect(await resumeMembershipRenewalAction()).toMatchObject({
      ok: false,
      message: "Your payment was declined. Your renewal is off.",
    });
  });

  it("says nothing was charged for a renewal that is off", async () => {
    withCustomer({ status: "past_due", cancel_at_period_end: true });
    card = { id: "pm_new", created: Date.parse(NOW) / 1000 - 60 };
    expect(await applyMembershipCardAction()).toMatchObject({
      message:
        "Your new payment method is saved. Your renewal is off, so we did not charge it now. This payment can still be tried again with it.",
    });
  });

  it("promises no try when a stop with no answer was asked after the card", async () => {
    withCustomer({ status: "past_due" });
    card = { id: "pm_new", created: Date.parse(NOW) / 1000 - 60 };
    invoices = [{ id: "in_1", status: "open", billing_reason: "subscription_cycle" }];
    h.db.tables.membership_events.push({
      id: "stop",
      kind: "subscription_cancel_failed",
      subscription_id: mine().id,
      created_at: NOW,
      data: { reason: "customer" },
    });
    expect(await applyMembershipCardAction()).toMatchObject({
      ok: true,
      message:
        "Your new payment method is saved. We will not try the payment, because the renewal was asked to stop.",
    });
    expect(writes().filter((c) => c.path.endsWith("/pay"))).toHaveLength(0);
  });

  it("leaves the renewal alone when no card was just added", async () => {
    withCustomer();
    card = { id: "pm_old", created: Date.parse(NOW) / 1000 - 200_000 };
    expect(await applyMembershipCardAction()).toMatchObject({ ok: true, changed: false });
    expect(writes()).toHaveLength(0);
  });
});

describe("while a payment dispute is open", () => {
  const HELD = {
    cancel_at_period_end: true,
    cancel_requested_at: NOW,
    renewal_held_at: NOW,
  };
  const disputed = (over: Record<string, unknown>, livemode = false) => {
    seed(over);
    h.db.tables.orders = [
      { id: "o", user_id: "u", livemode, dispute_status: "open", context: { kind: "membership" } },
    ];
  };

  it.each([
    ["resume", () => resumeMembershipRenewalAction()],
    ["change", () => changeMembershipPlanAction("monthly")],
    ["keep", () => keepMembershipPlanAction()],
  ])("%s is refused in plain words", async (_name, run) => {
    disputed(HELD);
    expect(await run()).toMatchObject({
      ok: false,
      message:
        "Renewal is stopped while a payment dispute with your bank is open. You can change your renewal once it is closed.",
    });
    expect(calls).toHaveLength(0);
    expect(mine()).toMatchObject(HELD);
  });

  it("one of the other Stripe mode does not count", async () => {
    disputed({ cancel_at_period_end: true }, true);
    expect(await resumeMembershipRenewalAction()).toMatchObject({ ok: true });
  });

  it.each([
    ["resume", { cancel_at_period_end: true }, () => resumeMembershipRenewalAction()],
    ["change", {}, () => changeMembershipPlanAction("monthly")],
    ["keep", {}, () => keepMembershipPlanAction()],
  ])("%s says it failed, and claims no dispute, when that cannot be read", async (_n, over, run) => {
    seed(over);
    h.db.failNext("orders", "select");
    const result = await run();
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("Try again") });
    expect(result.message).not.toContain("dispute");
    expect(calls).toHaveLength(0);
  });

  it("canceling a held monthly kept for a season ends it at once", async () => {
    disputed({
      ...HELD,
      plan: "monthly",
      metadata: { cancel_at: Date.parse("2028-08-01T04:00:00Z") / 1000 },
    });
    expect(await cancelMembershipRenewalAction()).toMatchObject({ ok: true, changed: true });
    expect(writes()[0]).toMatchObject({ method: "DELETE", path: "/subscriptions/sub_1" });
    expect(mine()).toMatchObject({ status: "canceled", cancel_reason: "customer" });
  });

  it("a new card is said to wait for the renewal", async () => {
    disputed(HELD);
    h.db.tables.stripe_customers = [
      { user_id: "u", livemode: false, stripe_customer_id: "cus_1" },
    ];
    card = { id: "pm_new", created: Date.parse(NOW) / 1000 - 60 };
    expect(await applyMembershipCardAction()).toMatchObject({
      ok: true,
      message: "Your new payment method is saved. It is used if your renewal turns back on.",
    });
  });

  it("canceling a held renewal keeps it off for good, with one email", async () => {
    disputed(HELD);
    expect(await cancelMembershipRenewalAction()).toMatchObject({ ok: true, changed: true });
    expect(mine()).toMatchObject({ cancel_at_period_end: true, renewal_held_at: null });
    await vi.waitFor(() => expect(h.send).toHaveBeenCalledTimes(1));
    expect(await cancelMembershipRenewalAction()).toMatchObject({ ok: true, changed: false });
    expect(writes()).toHaveLength(0);
  });
});

describe("after a lost payment dispute", () => {
  it.each([
    ["resume", { cancel_at_period_end: true }, () => resumeMembershipRenewalAction()],
    ["change", {}, () => changeMembershipPlanAction("monthly")],
    ["keep", {}, () => keepMembershipPlanAction()],
  ])("%s is refused, and nothing is sent to Stripe", async (_name, over, run) => {
    seed(over);
    h.db.tables.orders = [
      { id: "o", user_id: "u", livemode: false, dispute_status: "lost", context: { kind: "membership" } },
    ];
    expect(await run()).toMatchObject({
      ok: false,
      message: expect.stringContaining("Beacon Plus card and bank purchases and renewals are off on this account."),
    });
    expect(calls).toHaveLength(0);
  });
});
