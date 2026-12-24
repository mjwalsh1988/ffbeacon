/** Money with an open chargeback buys no upgrade credit, from the quote to the grant. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Order } from "@/lib/commerce/types";
import { bustMemo } from "@/lib/memo-ttl";
import { draftMembership, membershipContext } from "./checkout";
import { DEFAULT_MEMBERSHIP_SETTINGS as settings } from "./default-settings";
import { checkOrderCredit } from "./disputed-credit";
import { fulfillMembershipOrder } from "./fulfill";
import { CreditConflictError, CreditDisputedError, grantPeriodForOrder } from "./grants";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "./settings";
import { loadPeriodPayments, loadPeriods } from "./store";
import { fakeDb } from "./test-db";

vi.mock("server-only", () => ({}));
const notifyMembershipAdmin = vi.hoisted(() => vi.fn(async () => true));
vi.mock("./notify", async (original) => ({
  ...(await original<typeof import("./notify")>()),
  notifyMembershipAdmin,
}));

const PAID_AT = "2027-04-10T16:00:00.000Z";
const NOW = new Date("2027-04-11T16:00:00.000Z");
type Row = Record<string, unknown>;
type Db = ReturnType<typeof fakeDb>;

function seed(pass: Row = {}, more: { orders?: Row[]; periods?: Row[] } = {}): Db {
  const plan = (id: string, cents: number) => ({
    id,
    slug: `beacon-plus-${id}`,
    family: "beacon-plus",
    membership_plan: id,
    price_cents: cents,
    is_active: true,
  });
  return fakeDb({
    products: [
      plan("season", 4499),
      plan("yearly", 8999),
      { id: "basic", slug: settings.perks.season, price_cents: 650, is_active: true },
    ],
    orders: [
      {
        id: "pass-order",
        order_number: "FFB-100001",
        user_id: "u",
        amount_cents: 4499,
        refunded_cents: 0,
        paid_at: PAID_AT,
        payment_status: "paid",
        livemode: false,
        dispute_status: null,
        context: { kind: "membership", plan: "season" },
        ...pass,
      },
      ...(more.orders ?? []),
    ],
    coupons: [],
    membership_periods: [
      {
        id: "pass",
        user_id: "u",
        plan: "season",
        season_year: 2027,
        starts_at: "2027-08-01T04:00:00.000Z",
        ends_at: "2028-02-01T05:00:00.000Z",
        order_id: "pass-order",
        source: "order",
        revoked_at: null,
      },
      ...(more.periods ?? []),
    ],
    membership_events: [],
    membership_subscriptions: [],
  });
}

async function yearly(db: Db) {
  const drafted = await draftMembership(db.client, {
    userId: "u",
    plan: "yearly",
    reviewAddOn: null,
    coupon: null,
    settings,
    now: NOW,
  });
  if (!drafted.ok) throw new Error(drafted.message);
  return drafted.draft;
}

const dispute = (db: Db, dispute_status: string) =>
  Object.assign(db.tables.orders.find((o) => o.id === "pass-order")!, { dispute_status });

beforeEach(() => {
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
  notifyMembershipAdmin.mockClear();
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_abc123");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the price of an upgrade", () => {
  it("has no credit for a payment with an open chargeback", async () => {
    const { quote } = await yearly(seed({ dispute_status: "open" }));
    expect(quote).toMatchObject({ creditCents: 0, amountCents: 8999 });
  });

  it.each([
    ["none", {}],
    ["one that was won", { dispute_status: "won" }],
    ["one closed as a warning", { dispute_status: "warning_closed" }],
    ["one of the other Stripe mode", { dispute_status: "open", livemode: true }],
  ])("keeps the credit with %s", async (_name, pass) => {
    expect((await yearly(seed(pass))).quote.creditCents).toBe(4499);
  });

  it("leaves out credit that an earlier upgrade carried over from it", async () => {
    // A disputed month was credited to the pass, which paid the rest itself.
    const db = seed(
      {
        amount_cents: 3999,
        context: { kind: "membership", creditCents: 500, replacesPeriodIds: ["month"] },
      },
      {
        orders: [
          {
            id: "month-order",
            order_number: "FFB-100000",
            user_id: "u",
            amount_cents: 799,
            refunded_cents: 0,
            paid_at: PAID_AT,
            payment_status: "paid",
            livemode: false,
            dispute_status: "open",
            context: { kind: "membership", plan: "monthly" },
          },
        ],
        periods: [
          {
            id: "month",
            user_id: "u",
            plan: "monthly",
            starts_at: "2027-04-01T04:00:00.000Z",
            ends_at: "2027-05-01T04:00:00.000Z",
            order_id: "month-order",
            source: "order",
            revoked_at: PAID_AT,
            revoked_reason: "upgrade",
          },
        ],
      },
    );
    const net = async () =>
      (await loadPeriodPayments(db.client, await loadPeriods(db.client, "u"))).pass.netPaidCents;
    expect(await net()).toBe(3999);
    db.tables.orders.find((o) => o.id === "month-order")!.dispute_status = "won";
    expect(await net()).toBe(4499);
  });
});

describe("an upgrade priced before the chargeback opened", () => {
  async function priced(method = "paypal") {
    const db = seed();
    const draft = await yearly(db);
    const order = {
      id: "yearly-order",
      order_number: "FFB-100009",
      user_id: "u",
      payment_status: "paid",
      payment_method: method,
      paid_at: NOW.toISOString(),
      amount_cents: draft.quote.amountCents,
      refunded_cents: 0,
      livemode: false,
      dispute_status: null,
      subscription_id: null,
      context: membershipContext(draft, {
        plan: "yearly",
        coupon: null,
        settings,
        autoRenew: method === "stripe",
      }),
    };
    db.tables.orders.push(order);
    return { db, order: order as unknown as Order };
  }
  const kinds = (db: Db) => db.tables.membership_events.map((e) => e.kind);
  const standing = (db: Db) =>
    db.tables.membership_periods.filter((p) => !p.revoked_at).map((p) => p.plan);

  it("gives no access while it is open, ends nothing and tells the admin once", async () => {
    const { db, order } = await priced();
    dispute(db, "open");
    await expect(grantPeriodForOrder(db.client, order)).rejects.toThrow(CreditDisputedError);
    await expect(grantPeriodForOrder(db.client, order)).rejects.toThrow("open chargeback");
    expect(standing(db)).toEqual(["season"]);
    expect(kinds(db)).toEqual(["credit_disputed"]);
    expect(db.tables.membership_events[0]).toMatchObject({
      order_id: "yearly-order",
      data: { orderIds: ["pass-order"], creditCents: 4499 },
    });
    expect(notifyMembershipAdmin).toHaveBeenCalledTimes(1);
  });

  it("stops the review code and the renewal too", async () => {
    const { db } = await priced("stripe");
    dispute(db, "open");
    expect(await fulfillMembershipOrder(db.client, "yearly-order")).toMatchObject({
      periodId: null,
      perkCode: null,
      renewal: null,
      failed: ["grant"],
    });
    expect(db.tables.coupons).toEqual([]);
  });

  it("is granted by a later run once the chargeback is won", async () => {
    const { db, order } = await priced();
    dispute(db, "open");
    await expect(grantPeriodForOrder(db.client, order)).rejects.toThrow();
    dispute(db, "won");
    expect(await grantPeriodForOrder(db.client, order)).toMatchObject({ plan: "yearly" });
    expect(standing(db)).toEqual(["yearly"]);
  });

  it("is a credit conflict once the chargeback is lost and its time is gone", async () => {
    const { db, order } = await priced();
    dispute(db, "lost");
    Object.assign(db.tables.membership_periods[0], { revoked_at: PAID_AT, revoked_reason: "refund" });
    const failure = await grantPeriodForOrder(db.client, order).catch((err) => err);
    expect(failure).toBeInstanceOf(CreditConflictError);
    expect(failure).not.toBeInstanceOf(CreditDisputedError);
    expect(kinds(db)).toEqual(["credit_conflict"]);
  });

  it("is a credit conflict after a loss in part, which leaves the time standing", async () => {
    const { db, order } = await priced();
    dispute(db, "open");
    expect(await fulfillMembershipOrder(db.client, "yearly-order")).toMatchObject({ failed: ["grant"] });
    dispute(db, "lost");
    db.tables.orders[0].refunded_cents = 1000;
    expect(await fulfillMembershipOrder(db.client, "yearly-order")).toMatchObject({ failed: ["grant"] });
    expect(standing(db)).toEqual(["season"]);
    // Waiting writes one event of its own, and no failure every hour.
    expect(kinds(db)).toEqual(["credit_disputed", "credit_conflict", "fulfillment_failed"]);
    expect(db.tables.membership_events[1]).toMatchObject({
      title: "Not granted: this order was credited for a payment that lost a chargeback",
      data: { lostOrderIds: ["pass-order"] },
    });
    expect(await checkOrderCredit(db.client, order)).toEqual({
      open: [],
      lost: ["FFB-100001"],
      ended: false,
    });
  });

  it("starts when the wait ends, and a retry starts at the same moment", async () => {
    const { db } = await priced();
    const context = () => db.tables.orders.find((o) => o.id === "yearly-order")!.context as Row;
    dispute(db, "open");
    await fulfillMembershipOrder(db.client, "yearly-order");
    expect(context()).toMatchObject({ accessWaiting: true });
    expect(context()).not.toHaveProperty("waitedUntil");
    dispute(db, "won");
    vi.useFakeTimers({ now: new Date("2027-05-26T16:00:00.000Z"), toFake: ["Date"] });
    try {
      db.failNext("grant_membership_period", "rpc");
      await fulfillMembershipOrder(db.client, "yearly-order");
      const waitedUntil = context().waitedUntil;
      expect(waitedUntil).toBe("2027-05-26T16:00:00.000Z");
      vi.setSystemTime(new Date("2027-05-26T18:00:00.000Z"));
      await fulfillMembershipOrder(db.client, "yearly-order");
      const given = db.tables.membership_periods.find((p) => p.order_id === "yearly-order");
      expect(given).toMatchObject({ starts_at: waitedUntil });
      expect(context()).toMatchObject({ accessWaiting: false, windowStartsAt: waitedUntil });
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves access already given alone when one opens later", async () => {
    const { db, order } = await priced();
    await grantPeriodForOrder(db.client, order);
    dispute(db, "open");
    expect(await grantPeriodForOrder(db.client, order)).toMatchObject({ plan: "yearly" });
    expect(standing(db)).toEqual(["yearly"]);
  });

  it("is named for the admin before a PayPal or Venmo payment is confirmed", async () => {
    const { db, order } = await priced();
    const fine = { open: [], lost: [], ended: false };
    expect(await checkOrderCredit(db.client, order)).toEqual(fine);
    dispute(db, "open");
    expect(await checkOrderCredit(db.client, order)).toEqual({ ...fine, open: ["FFB-100001"] });
    const without = { ...order, context: { ...order.context, creditCents: 0 } } as Order;
    expect(await checkOrderCredit(db.client, without)).toEqual(fine);
    db.failNext("orders", "select");
    await expect(checkOrderCredit(db.client, order)).rejects.toThrow("boom");
  });

  it("is refused by the same check after a full loss, or once its time has ended", async () => {
    const { db, order } = await priced();
    Object.assign(db.tables.membership_periods[0], { revoked_at: PAID_AT, revoked_reason: "refund" });
    expect(await checkOrderCredit(db.client, order)).toMatchObject({ lost: [], ended: true });
    dispute(db, "lost");
    expect(await checkOrderCredit(db.client, order)).toMatchObject({ lost: ["FFB-100001"] });
  });
});

describe("a plan the account already has, with its renewal off", () => {
  it.each([
    ["is pointed at its renewal", null, "Turn its renewal back on"],
    ["is not, once card payments are off", "lost", "You already have this plan, and its renewal is off."],
    [
      "is not, while a dispute is open",
      "open",
      "You already have this plan. Renewal is stopped while a payment dispute with your bank is open. You can change your renewal once it is closed.",
    ],
  ])("%s", async (_what, dispute_status, words) => {
    const db = seed({ dispute_status, dispute_id: "dp_1" });
    db.tables.membership_subscriptions.push({
      id: "s",
      user_id: "u",
      plan: "yearly",
      status: "active",
      cancel_at_period_end: true,
      current_period_end: "2028-04-01T04:00:00.000Z",
      renewal_amount_cents: 8999,
    });
    await expect(yearly(db)).rejects.toThrow(words);
  });
});

describe("an upgrade priced around a chargeback", () => {
  /** A month with a chargeback, credited to the pass, which is then upgraded to yearly. */
  async function chain(monthDispute: string, refunded = 0) {
    const db = seed(
      {
        amount_cents: 3999,
        context: { kind: "membership", plan: "season", creditCents: 500, replacesPeriodIds: ["month"] },
      },
      {
        orders: [
          {
            id: "month-order",
            order_number: "FFB-100000",
            user_id: "u",
            amount_cents: 799,
            refunded_cents: refunded,
            paid_at: PAID_AT,
            payment_status: "paid",
            livemode: false,
            dispute_status: monthDispute,
            context: { kind: "membership", plan: "monthly" },
          },
        ],
        periods: [
          {
            id: "month",
            user_id: "u",
            plan: "monthly",
            starts_at: "2027-04-01T04:00:00.000Z",
            ends_at: "2027-05-01T04:00:00.000Z",
            order_id: "month-order",
            source: "order",
            revoked_at: PAID_AT,
            revoked_reason: "upgrade",
          },
        ],
      },
    );
    const draft = await yearly(db);
    const order = {
      id: "yearly-order",
      order_number: "FFB-100009",
      user_id: "u",
      payment_status: "paid",
      payment_method: "paypal",
      paid_at: NOW.toISOString(),
      amount_cents: draft.quote.amountCents,
      refunded_cents: 0,
      livemode: null,
      dispute_status: null,
      subscription_id: null,
      context: membershipContext(draft, { plan: "yearly", coupon: null, settings, autoRenew: false }),
    };
    db.tables.orders.push(order);
    const month = db.tables.orders.find((o) => o.id === "month-order")!;
    return { db, month, order: order as unknown as Order };
  }
  const fine = { open: [], lost: [], ended: false };

  it.each([["open"], ["lost"]])("is confirmed and granted while it is %s", async (state) => {
    const { db, order } = await chain(state);
    expect(order.context).toMatchObject({
      creditCents: 3999,
      creditDisputes: [{ orderId: "month-order", lostCents: null }],
    });
    expect(await checkOrderCredit(db.client, order)).toEqual(fine);
    expect(await grantPeriodForOrder(db.client, order)).toMatchObject({ plan: "yearly" });
  });

  it("is still held for one that opens on the payment it does count", async () => {
    const { db, month, order } = await chain("open");
    dispute(db, "open");
    expect(await checkOrderCredit(db.client, order)).toEqual({ ...fine, open: ["FFB-100001"] });
    await expect(grantPeriodForOrder(db.client, order)).rejects.toThrow(CreditDisputedError);
    // Closing the one left out changes nothing.
    month.dispute_status = "lost";
    dispute(db, "won");
    expect(await checkOrderCredit(db.client, order)).toEqual(fine);
  });

  it("is held when the carried credit was good at the quote and is lost since", async () => {
    const { db, month, order } = await chain("won");
    expect(order.context).toMatchObject({ creditCents: 4499 });
    expect(order.context).not.toHaveProperty("creditDisputes");
    Object.assign(month, { dispute_status: "lost", payment_status: "refunded", refunded_cents: 799 });
    expect(await checkOrderCredit(db.client, order)).toMatchObject({ lost: ["FFB-100000"] });
    const failure = await grantPeriodForOrder(db.client, order).catch((err) => err);
    expect(failure).toBeInstanceOf(CreditConflictError);
    expect(failure).not.toBeInstanceOf(CreditDisputedError);
  });

  it("counts what is left of a payment lost in part, until more of it is taken", async () => {
    const db = seed({ dispute_status: "lost", refunded_cents: 1000 });
    const draft = await yearly(db);
    const order = {
      id: "yearly-order",
      user_id: "u",
      context: membershipContext(draft, { plan: "yearly", coupon: null, settings, autoRenew: false }),
    } as unknown as Order;
    expect(order.context).toMatchObject({
      creditCents: 3499,
      creditDisputes: [{ orderId: "pass-order", lostCents: 1000 }],
    });
    expect(await checkOrderCredit(db.client, order)).toEqual(fine);
    db.tables.orders[0].refunded_cents = 2000;
    expect(await checkOrderCredit(db.client, order)).toMatchObject({ lost: ["FFB-100001"] });
  });
});
