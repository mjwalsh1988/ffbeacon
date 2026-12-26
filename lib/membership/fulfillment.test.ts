/** Grants, included review codes, revocation and the fulfillment steps. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Order } from "@/lib/commerce/types";
import { bustMemo } from "@/lib/memo-ttl";
import { DEFAULT_MEMBERSHIP_SETTINGS as settings } from "./default-settings";
import { planPurchase } from "./eligibility";
import { fulfillMembershipOrder } from "./fulfill";
import { grantPeriodForOrder, revokePeriodForOrder, type RenewalContext } from "./grants";
import { issuePerkCodeForOrder, listPerkCodes } from "./perk-codes";
import { startRenewalForOrder } from "./renewal-start";
import {
  loadMembershipSettings,
  loadMembershipSettingsStrict,
  MEMBERSHIP_SETTINGS_MEMO_KEY,
  saveMembershipSettings,
} from "./settings";
import { loadPeriodPayments, loadPeriods } from "./store";
import { fakeDb } from "./test-db";
import type { MembershipContext } from "./types";

const sendEmail = vi.hoisted(() => vi.fn());
vi.mock("@/lib/email/send", () => ({ sendEmail }));

const PAID_AT = "2027-04-10T16:00:00.000Z";

function context(over: Partial<MembershipContext> = {}): MembershipContext {
  return {
    kind: "membership",
    plan: "yearly",
    renewal: false,
    autoRenew: true,
    seasonYear: null,
    windowStartsAt: PAID_AT,
    windowEndsAt: "2028-04-10T16:00:00.000Z",
    listCents: 8999,
    seasonReductionCents: 0,
    reviewAddOnCents: 0,
    couponDiscountCents: 0,
    creditCents: 0,
    includedReview: "premium",
    upgradeFromPlan: null,
    replacesPeriodIds: [],
    renewsAt: "2028-04-10T16:00:00.000Z",
    renewalCents: 8999,
    summary: "Beacon Plus Yearly",
    ...over,
  };
}

function order(over: Partial<MembershipContext> = {}): Order {
  return {
    id: "order-1",
    order_number: "FFB-100001",
    user_id: "u",
    payment_status: "paid",
    payment_method: "stripe",
    paid_at: PAID_AT,
    amount_cents: 8999,
    subscription_id: null,
    context: context(over),
  } as unknown as Order;
}

const PREMIUM = { id: "p-premium", slug: "team-review-premium", name: "Premium Review", is_active: true };
const oldPeriod = {
  id: "old",
  user_id: "u",
  plan: "monthly",
  starts_at: "2027-04-01T04:00:00.000Z",
  ends_at: "2027-05-01T04:00:00.000Z",
  order_id: "order-0",
  revoked_at: null,
};

function db(o: Order = order(), more: Record<string, Record<string, unknown>[]> = {}) {
  return fakeDb({
    orders: [o as unknown as Record<string, unknown>],
    products: [PREMIUM],
    membership_periods: [],
    membership_events: [],
    coupons: [],
    ...more,
  });
}

type Db = ReturnType<typeof fakeDb>;
const kinds = (d: Db) => d.tables.membership_events.map((e) => e.kind);
const stored = (d: Db) => d.tables.orders[0] as unknown as Order;
const contextOf = (d: Db) => d.tables.orders[0].context as MembershipContext;
const grantCalls = (d: Db) => d.log.filter((l) => l.op === "rpc").length;

/** Run `change` between the grant's read and its write, the first `times` times. */
function beforeGrant(d: Db, times: number, change: () => unknown) {
  const client = d.client as unknown as { rpc: (name: string, args: unknown) => unknown };
  const rpc = client.rpc;
  let left = times;
  client.rpc = (name, args) => {
    if (left > 0) change();
    left -= 1;
    return rpc(name, args);
  };
}

beforeEach(() => {
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
  sendEmail.mockReset().mockResolvedValue({ ok: true, id: "re_1" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("settings", () => {
  it("reads a missing row as the defaults and saves one row", async () => {
    const d = db();
    expect(await loadMembershipSettings(d.client)).toEqual(settings);
    expect(await saveMembershipSettings(d.client, settings, "admin", null)).toMatchObject({
      ok: true,
    });
    expect(d.tables.membership_settings).toHaveLength(1);
  });

  it("strict: throws on a failed read, and does not remember it", async () => {
    const d = db();
    d.failNext("membership_settings", "select");
    await expect(loadMembershipSettingsStrict(d.client)).rejects.toThrow("boom");
    expect(await loadMembershipSettingsStrict(d.client)).toEqual(settings);
  });

  it("strict: throws on a document that does not parse, where display keeps the last good one", async () => {
    const d = db(order(), {
      membership_settings: [{ id: "global", settings: { programStartsOn: "2026-11-01" } }],
    });
    await loadMembershipSettings(d.client);
    bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
    d.tables.membership_settings[0].settings = { programStartsOn: "soon" };
    await expect(loadMembershipSettingsStrict(d.client)).rejects.toThrow("not valid");
    expect((await loadMembershipSettings(d.client)).programStartsOn).toBe("2026-11-01");
  });
});

describe("grantPeriodForOrder", () => {
  it("writes one period however often it runs", async () => {
    const d = db();
    const first = await grantPeriodForOrder(d.client, order());
    const second = await grantPeriodForOrder(d.client, order());
    expect(second.id).toBe(first.id);
    expect(d.tables.membership_periods).toHaveLength(1);
    expect(kinds(d)).toEqual(["period_granted"]);
  });

  it("returns the other run's period when it loses a race", async () => {
    const d = db();
    const row = { ...oldPeriod, id: "won", order_id: "order-1", plan: "yearly" };
    beforeGrant(d, 1, () => d.tables.membership_periods.push(row));
    expect((await grantPeriodForOrder(d.client, order())).id).toBe("won");
    expect(kinds(d)).toEqual([]);
  });

  it("reads again when the periods changed, and stacks after the new one", async () => {
    const d = db(order({ plan: "monthly", includedReview: null }));
    beforeGrant(d, 1, () => d.tables.membership_periods.push({ ...oldPeriod }));
    const period = await grantPeriodForOrder(d.client, stored(d));
    expect(period.startsAt).toBe("2027-05-01T04:00:00.000Z");
    expect(grantCalls(d)).toBe(2);
  });

  it("gives up after three retries, with nothing written", async () => {
    const d = db();
    let n = 0;
    beforeGrant(d, Infinity, () =>
      d.tables.membership_periods.push({ ...oldPeriod, id: `x${(n += 1)}`, order_id: `x${n}` }),
    );
    await expect(grantPeriodForOrder(d.client, order())).rejects.toThrow("kept changing");
    expect(grantCalls(d)).toBe(4);
    expect(d.tables.membership_periods.some((p) => p.order_id === "order-1")).toBe(false);
  });

  it("records a credit conflict, and grants, issues and renews nothing", async () => {
    const o = order({ replacesPeriodIds: ["old"], upgradeFromPlan: "monthly", creditCents: 500 });
    const ended = { ...oldPeriod, revoked_at: PAID_AT, revoked_reason: "upgrade", replaced_by_order_id: "other" };
    const d = db(o, { membership_periods: [ended] });
    const result = await fulfillMembershipOrder(d.client, "order-1");
    expect(result).toEqual({ periodId: null, perkCode: null, renewal: null, failed: ["grant"] });
    expect(d.tables.membership_periods).toHaveLength(1);
    expect(d.tables.coupons).toHaveLength(0);
    const event = d.tables.membership_events.find((e) => e.kind === "credit_conflict");
    expect(event).toMatchObject({
      order_id: "order-1",
      data: { periodIds: ["old"], creditCents: 500 },
    });
    // The admin is told once, however often the hourly run tries again.
    await fulfillMembershipOrder(d.client, "order-1");
    expect(kinds(d).filter((k) => k === "credit_conflict")).toHaveLength(1);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][0].text).toContain("FFB-100001");
  });

  it("grants a conflicted order once the time it was credited for is back", async () => {
    const o = order({ replacesPeriodIds: ["old"], upgradeFromPlan: "monthly", creditCents: 500 });
    const ended = { ...oldPeriod, revoked_at: PAID_AT, revoked_reason: "upgrade", replaced_by_order_id: "other" };
    const d = db(o, { membership_periods: [ended] });
    sendEmail.mockRejectedValueOnce(new Error("down"));
    expect((await fulfillMembershipOrder(d.client, "order-1"))?.failed).toEqual(["grant"]);
    Object.assign(d.tables.membership_periods[0], { revoked_at: null, replaced_by_order_id: null });
    const again = await fulfillMembershipOrder(d.client, "order-1");
    expect(again?.failed).toEqual([]);
    expect(again?.periodId).not.toBeNull();
  });

  it("gives nothing, and records no failure, when the order was refunded meanwhile", async () => {
    const d = db();
    const client = d.client as unknown as { rpc: unknown };
    client.rpc = async () => ({ data: { status: "not_paid" }, error: null });
    expect(await fulfillMembershipOrder(d.client, "order-1")).toBeNull();
    expect(d.tables.membership_periods).toHaveLength(0);
    expect(d.tables.coupons).toHaveLength(0);
    expect(kinds(d)).toEqual([]);
  });

  it("leaves the old access alone when the write fails", async () => {
    const o = order({ replacesPeriodIds: ["old"], upgradeFromPlan: "monthly" });
    const d = db(o, { membership_periods: [{ ...oldPeriod }] });
    d.failNext("grant_membership_period", "rpc");
    await expect(grantPeriodForOrder(d.client, o)).rejects.toThrow("boom");
    expect(d.tables.membership_periods[0].revoked_at).toBeNull();
    expect((await grantPeriodForOrder(d.client, o)).startsAt).toBe(PAID_AT);
  });

  it("grants nothing on settings it could not read", async () => {
    const d = db();
    d.failNext("membership_settings", "select");
    await expect(grantPeriodForOrder(d.client, order())).rejects.toThrow("settings");
    expect(d.tables.membership_periods).toHaveLength(0);
  });

  it("finishes the order's dates on the next run when that write failed", async () => {
    const d = db(order({ windowEndsAt: "2028-01-01T00:00:00.000Z" }));
    d.failNext("orders", "update");
    await expect(grantPeriodForOrder(d.client, stored(d))).rejects.toThrow("not saved");
    await grantPeriodForOrder(d.client, stored(d));
    expect(contextOf(d).windowEndsAt).toBe("2028-04-10T16:00:00.000Z");
    expect(d.tables.membership_periods).toHaveLength(1);
  });

  describe("a season pass paid after its season", () => {
    const late = (over: Partial<MembershipContext> = {}) =>
      ({
        ...order({ plan: "season", seasonYear: 2027, includedReview: "basic", ...over }),
        paid_at: "2028-02-03T12:00:00.000Z",
      }) as Order;

    it("moves to the next season and says so", async () => {
      const d = db(late());
      const period = await grantPeriodForOrder(d.client, late());
      expect(period).toMatchObject({ seasonYear: 2028, startsAt: "2028-08-01T04:00:00.000Z" });
      expect(contextOf(d)).toMatchObject({
        seasonYear: 2028,
        movedFromSeasonYear: 2027,
        movedReason: "ended",
        windowStartsAt: "2028-08-01T04:00:00.000Z",
        windowEndsAt: "2029-02-01T05:00:00.000Z",
        renewsAt: "2029-08-01T04:00:00.000Z",
      });
      expect(kinds(d)).toEqual(["period_granted", "payment_applied_late"]);
    });

    it("skips a season already held", async () => {
      const held = {
        ...oldPeriod,
        plan: "season",
        season_year: 2028,
        starts_at: "2028-08-01T04:00:00.000Z",
        ends_at: "2029-02-01T05:00:00.000Z",
      };
      const d = db(late(), { membership_periods: [held] });
      expect((await grantPeriodForOrder(d.client, late())).seasonYear).toBe(2029);
    });

    it("hands the renewal step the moved date", async () => {
      const renewal = await import("./renewal-start");
      const start = vi.spyOn(renewal, "startRenewalForOrder").mockResolvedValueOnce("created");
      const d = db(late());
      await fulfillMembershipOrder(d.client, "order-1");
      expect(start.mock.lastCall?.[1].context).toMatchObject({
        renewsAt: "2029-08-01T04:00:00.000Z",
      });
    });
  });

  it("gives the next season when the one ordered is already held", async () => {
    const held = {
      ...oldPeriod,
      plan: "season",
      season_year: 2027,
      starts_at: "2027-08-01T04:00:00.000Z",
      ends_at: "2028-02-01T05:00:00.000Z",
    };
    const o = {
      ...order({ plan: "season", seasonYear: 2027 }),
      paid_at: "2027-10-01T12:00:00.000Z",
    } as Order;
    const d = db(o, { membership_periods: [held] });
    expect((await grantPeriodForOrder(d.client, o)).seasonYear).toBe(2028);
    expect(contextOf(d)).toMatchObject({ movedFromSeasonYear: 2027, movedReason: "held" });
    expect(d.tables.membership_events[1]).toMatchObject({
      kind: "payment_applied_late",
      title: "The 2027 season was already held, applied to 2028",
    });
  });

  describe("a payment confirmed by hand", () => {
    it("runs from the confirmation, and a retry does not move it", async () => {
      const accessFrom = "2027-04-12T16:00:00.000Z";
      const d = db(order({ plan: "monthly", includedReview: null, accessFrom }));
      d.failNext("orders", "update");
      await expect(grantPeriodForOrder(d.client, stored(d))).rejects.toThrow("not saved");
      const period = await grantPeriodForOrder(d.client, stored(d));
      expect(period.startsAt).toBe(accessFrom);
      expect(contextOf(d).windowStartsAt).toBe(accessFrom);
      expect(d.tables.orders[0].paid_at).toBe(PAID_AT);
    });

    it("gives the next season when confirmed after the one that was paid in time", async () => {
      const o = {
        ...order({ plan: "season", seasonYear: 2027, accessFrom: "2028-02-03T15:00:00.000Z" }),
        paid_at: "2028-01-30T15:00:00.000Z",
      } as Order;
      const d = db(o);
      expect((await grantPeriodForOrder(d.client, o)).seasonYear).toBe(2028);
      expect(contextOf(d).movedReason).toBe("ended");
    });
  });

  describe("an upgrade bought before the paywall date", () => {
    const EARLY = "2027-01-10T16:00:00.000Z";
    const month = {
      ...oldPeriod,
      starts_at: "2027-02-01T05:00:00.000Z",
      ends_at: "2027-03-01T05:00:00.000Z",
    };
    const early = () =>
      ({
        ...order({ replacesPeriodIds: ["old"], upgradeFromPlan: "monthly", creditCents: 799 }),
        paid_at: EARLY,
      }) as Order;

    it("ends the period it was credited for", async () => {
      const d = db(early(), { membership_periods: [month] });
      const period = await grantPeriodForOrder(d.client, early());
      expect(period.startsAt).toBe("2027-02-01T05:00:00.000Z");
      expect(d.tables.membership_periods[0]).toMatchObject({
        revoked_reason: "upgrade",
        replaced_by_order_id: "order-1",
      });
    });

    it("refuses a second order credited for the same month", async () => {
      const d = db(early(), { membership_periods: [month] });
      await grantPeriodForOrder(d.client, early());
      const second = { ...early(), id: "order-2" } as Order;
      await expect(grantPeriodForOrder(d.client, second)).rejects.toThrow("already ended");
      expect(d.tables.membership_periods).toHaveLength(2);
    });
  });

  describe("credited time that has to keep running", () => {
    const LATE = "2028-02-03T12:00:00.000Z";
    const month = {
      ...oldPeriod,
      starts_at: "2028-01-20T05:00:00.000Z",
      ends_at: "2028-02-20T05:00:00.000Z",
    };
    const late = () =>
      ({
        ...order({
          plan: "season",
          seasonYear: 2027,
          replacesPeriodIds: ["old"],
          upgradeFromPlan: "monthly",
          creditCents: 300,
        }),
        paid_at: LATE,
      }) as Order;

    it("stays on, and is noted on the order that bought it", async () => {
      const d = db(late(), { membership_periods: [month] });
      expect((await grantPeriodForOrder(d.client, late())).seasonYear).toBe(2028);
      expect(d.tables.membership_periods[0].revoked_at).toBeNull();
      expect(d.tables.membership_events.find((e) => e.kind === "credit_for_kept_access")).toMatchObject({
        order_id: "order-0",
        period_id: "old",
        data: { creditedOrderId: "order-1", creditCents: 300 },
      });
    });

    it("is noted by the next run when the first one died after the grant", async () => {
      const d = db(late(), { membership_periods: [month] });
      await grantPeriodForOrder(d.client, late());
      const written = kinds(d);
      expect(written).toEqual(["period_granted", "credit_for_kept_access", "payment_applied_late"]);
      // As the process left it: the period, and nothing after it.
      d.tables.membership_events.length = 0;
      d.tables.orders[0].context = late().context;
      await grantPeriodForOrder(d.client, stored(d));
      expect(kinds(d)).toEqual(written);
      await grantPeriodForOrder(d.client, stored(d));
      expect(kinds(d)).toEqual(written);
    });

    it("is not credited to a second order", async () => {
      const d = db(late(), { membership_periods: [month] });
      await grantPeriodForOrder(d.client, late());
      const yearly = {
        ...order({ replacesPeriodIds: ["old"], upgradeFromPlan: "monthly", creditCents: 300 }),
        id: "order-2",
        paid_at: LATE,
      } as Order;
      await expect(grantPeriodForOrder(d.client, yearly)).rejects.toThrow("already ended");
      expect(kinds(d)).toContain("credit_conflict");
    });
  });

  it("ends the replaced periods, so the new one starts now", async () => {
    const o = order({ replacesPeriodIds: ["old"], upgradeFromPlan: "monthly" });
    const d = db(o, { membership_periods: [oldPeriod] });
    const period = await grantPeriodForOrder(d.client, o);
    expect(d.tables.membership_periods[0]).toMatchObject({
      revoked_at: PAID_AT,
      revoked_reason: "upgrade",
      replaced_by_order_id: "order-1",
    });
    expect(period.startsAt).toBe(PAID_AT);
  });

  it("records the granted window on the order", async () => {
    const d = db();
    await grantPeriodForOrder(d.client, order());
    const stored = d.tables.orders[0].context as MembershipContext;
    expect(stored.windowStartsAt).toBe(PAID_AT);
    expect(stored.summary).toContain("Beacon Plus Yearly, ");
  });

  it("refuses an unpaid order", async () => {
    const unpaid = { ...order(), payment_status: "unpaid" } as Order;
    await expect(grantPeriodForOrder(db().client, unpaid)).rejects.toThrow();
  });
});

describe("revokePeriodForOrder", () => {
  it.each(["refund", "dispute"] as const)("ends access and the unused code on a %s", async (reason) => {
    const d = db(order(), {
      membership_periods: [{ ...oldPeriod, order_id: "order-1" }],
      coupons: [{ id: "c", code: "PLUSX", source_order_id: "order-1", is_active: true }],
    });
    await revokePeriodForOrder(d.client, "order-1", reason, PAID_AT);
    // The customer can read the period, so only the event names a chargeback.
    expect(d.tables.membership_periods[0].revoked_reason).toBe("refund");
    expect(d.tables.coupons[0].is_active).toBe(false);
    expect(kinds(d)).toEqual(["period_revoked"]);
    expect(d.tables.membership_events[0].data).toEqual({ reason });
  });

  it("switches off a code an order already holds", async () => {
    const d = db(order(), {
      coupons: [{ id: "c", code: "PLUSX", source_order_id: "order-1", is_active: true }],
    });
    d.tables.orders.push({ id: "review", coupon_id: "c", payment_status: "paid" });
    await revokePeriodForOrder(d.client, "order-1", "refund", PAID_AT);
    expect(d.tables.coupons[0].is_active).toBe(false);
  });

  it("records a failure for the admin and still stops the code", async () => {
    const d = db(order(), {
      membership_periods: [{ ...oldPeriod, order_id: "order-1" }],
      coupons: [{ id: "c", code: "PLUSX", source_order_id: "order-1", is_active: true }],
    });
    d.failNext("membership_periods", "update");
    await revokePeriodForOrder(d.client, "order-1", "refund", PAID_AT);
    expect(kinds(d)).toEqual(["revoke_failed"]);
    expect(d.tables.coupons[0].is_active).toBe(false);
    // Enough for the hourly run to find the order and finish the work.
    expect(d.tables.membership_events[0]).toMatchObject({
      user_id: "u",
      order_id: "order-1",
      data: { step: "access", reason: "refund", atIso: PAID_AT },
    });
    expect(await revokePeriodForOrder(d.client, "order-1", "refund", PAID_AT)).toBe(true);
    expect(d.tables.membership_periods[0].revoked_at).toBe(PAID_AT);
  });

  describe("around upgrades", () => {
    const REFUNDED_AT = "2027-04-20T16:00:00.000Z";
    const ended = (id: string, orderId: string, by: string, over = {}) => ({
      ...oldPeriod,
      id,
      order_id: orderId,
      revoked_at: PAID_AT,
      revoked_reason: "upgrade",
      replaced_by_order_id: by,
      ...over,
    });
    const paidOrder = (id: string, status = "paid", creditCents = 0) => ({
      id,
      order_number: id,
      payment_status: status,
      context: { kind: "membership", creditCents },
    });
    /** Monthly (a) became a season pass (b), which became this yearly order. */
    const chain = (statusOfB: string) => {
      const d = db(order(), {
        membership_periods: [
          ended("pa", "a", "b"),
          ended("pb", "b", "order-1"),
          { ...oldPeriod, id: "pc", order_id: "order-1", plan: "yearly" },
        ],
        coupons: [{ id: "cb", code: "B", source_order_id: "b", is_active: false }],
      });
      d.tables.orders.push(paidOrder("a"), paidOrder("b", statusOfB, 799));
      return d;
    };
    const liveIds = (d: ReturnType<typeof fakeDb>) =>
      d.tables.membership_periods.filter((p) => !p.revoked_at).map((p) => p.id);

    it("gives back the replaced period and its unused code", async () => {
      const d = chain("paid");
      await revokePeriodForOrder(d.client, "order-1", "refund", REFUNDED_AT);
      expect(liveIds(d)).toEqual(["pb"]);
      expect(d.tables.membership_periods[1]).toMatchObject({
        revoked_reason: null,
        replaced_by_order_id: null,
      });
      expect(d.tables.coupons[0].is_active).toBe(true);
      expect(kinds(d)).toEqual(["period_revoked", "period_restored"]);
    });

    it("finishes on the next run when the code could not be given back", async () => {
      const d = chain("paid");
      // The first read of the codes is the one that turns the old code back on.
      d.failNext("coupons", "select");
      expect(await revokePeriodForOrder(d.client, "order-1", "refund", REFUNDED_AT)).toBe(false);
      expect(await revokePeriodForOrder(d.client, "order-1", "refund", REFUNDED_AT)).toBe(true);
      expect(liveIds(d)).toEqual(["pb"]);
      expect(d.tables.coupons[0].is_active).toBe(true);
    });

    it("leaves a replaced period that has ended", async () => {
      const d = chain("paid");
      await revokePeriodForOrder(d.client, "order-1", "refund", "2027-06-01T00:00:00.000Z");
      expect(liveIds(d)).toEqual([]);
      expect(d.tables.coupons[0].is_active).toBe(false);
    });

    it("never brings back a period that was itself refunded", async () => {
      const d = chain("refunded");
      await revokePeriodForOrder(d.client, "order-1", "refund", REFUNDED_AT);
      expect(liveIds(d)).toEqual(["pa"]);
      expect(d.tables.coupons[0].is_active).toBe(false);
    });

    it("states the credit when the replaced order is refunded, and restores nothing", async () => {
      const d = chain("refunded");
      d.tables.orders[0].context = context({ creditCents: 4300 });
      await revokePeriodForOrder(d.client, "b", "refund", REFUNDED_AT);
      expect(liveIds(d)).toEqual(["pc"]);
      await revokePeriodForOrder(d.client, "b", "refund", REFUNDED_AT);
      expect(kinds(d)).toEqual(["refund_after_upgrade"]);
      expect(d.tables.membership_events[0]).toMatchObject({
        order_id: "b",
        data: { creditCents: 4300, upgradeOrderId: "order-1" },
      });
    });
  });
});

describe("a chain of two upgrades", () => {
  it("credits everything paid so far", async () => {
    const season = order({ plan: "season", seasonYear: 2027, creditCents: 799 });
    const d = db({ ...season, amount_cents: 3700, refunded_cents: 0 } as Order);
    await grantPeriodForOrder(d.client, stored(d));
    const periods = await loadPeriods(d.client, "u");
    const result = planPurchase({
      plan: "yearly",
      periods,
      periodPayments: await loadPeriodPayments(d.client, periods),
      liveSubscription: null,
      now: new Date("2027-04-11T16:00:00.000Z"),
      settings,
    });
    expect(result).toMatchObject({ kind: "upgrade", creditCents: 4499 });
  });
});

describe("issuePerkCodeForOrder", () => {
  it("issues one locked, single use code", async () => {
    const d = db();
    // Made on the day of the payment, so the expiry is a year from it.
    const made = new Date("2027-04-10T16:00:00.000Z");
    const first = await issuePerkCodeForOrder(d.client, order(), settings, made);
    const second = await issuePerkCodeForOrder(d.client, order(), settings);
    expect(first?.code).toMatch(/^PLUS[A-Z2-9]{10}$/);
    expect(second?.code).toBe(first?.code);
    expect(d.tables.coupons).toHaveLength(1);
    expect(d.tables.coupons[0]).toMatchObject({
      percent_off: 100,
      product_id: "p-premium",
      max_redemptions: 1,
      locked_user_id: "u",
      applies_to: "first",
      source_order_id: "order-1",
      // The end of April 10, 2028 in Eastern time.
      expires_at: "2028-04-11T03:59:59.999Z",
    });
  });

  it("tries again when the code collides", async () => {
    const d = db();
    d.failNext("coupons", "insert", { code: "23505", message: "duplicate" });
    expect(await issuePerkCodeForOrder(d.client, order(), settings)).not.toBeNull();
    expect(d.log.filter((l) => l.table === "coupons" && l.op === "insert")).toHaveLength(2);
  });

  it("records, and does not throw, when the review is not on sale", async () => {
    const d = db(order(), { products: [{ ...PREMIUM, is_active: false }] });
    expect(await issuePerkCodeForOrder(d.client, order(), settings)).toBeNull();
    expect(kinds(d)).toEqual(["code_not_issued"]);
  });

  it("does nothing for a plan with no review", async () => {
    const d = db();
    expect(await issuePerkCodeForOrder(d.client, order({ includedReview: null }), settings)).toBeNull();
    expect(d.tables.coupons).toHaveLength(0);
  });

  it("switches off the replaced season code on an upgrade, unless it was used", async () => {
    const codes = [
      { id: "unused", code: "A", source_order_id: "order-0", is_active: true },
      { id: "used", code: "B", source_order_id: "order-00", is_active: true },
    ];
    const o = order({ replacesPeriodIds: ["old", "older"] });
    const d = db(o, {
      coupons: codes,
      membership_periods: [oldPeriod, { ...oldPeriod, id: "older", order_id: "order-00" }],
    });
    d.tables.orders.push({ id: "review", coupon_id: "used", payment_status: "paid" });
    await issuePerkCodeForOrder(d.client, o, settings);
    expect(d.tables.coupons.map((c) => c.is_active)).toEqual([false, true, true]);
    expect(kinds(d)).toContain("codes_replaced");
  });

  it("leaves the code of a review that was bought as an add-on", async () => {
    const o = order({ replacesPeriodIds: ["old"], upgradeFromPlan: "season" });
    const d = db(o, {
      coupons: [{ id: "bought", code: "A", source_order_id: "order-0", is_active: true }],
      membership_periods: [oldPeriod],
    });
    d.tables.orders.push({ id: "order-0", context: { kind: "membership", reviewAddOnCents: 995 } });
    await issuePerkCodeForOrder(d.client, o, settings);
    expect(d.tables.coupons[0].is_active).toBe(true);
  });

  it("finishes a failed code swap on the next run, keeping the code", async () => {
    const o = order({ replacesPeriodIds: ["old"], upgradeFromPlan: "monthly" });
    const d = db(o, {
      coupons: [{ id: "basic", code: "A", source_order_id: "order-0", is_active: true }],
      membership_periods: [{ ...oldPeriod }],
    });
    d.failNext("coupons", "update");
    const first = await fulfillMembershipOrder(d.client, "order-1");
    expect(first?.failed).toEqual(["code"]);
    expect(first?.perkCode?.code).toMatch(/^PLUS/);
    expect(d.tables.coupons[0].is_active).toBe(true);

    const second = await fulfillMembershipOrder(d.client, "order-1");
    expect(second?.failed).toEqual([]);
    expect(second?.perkCode?.code).toBe(first?.perkCode?.code);
    expect(d.tables.coupons.map((c) => c.is_active)).toEqual([false, true]);
  });

  it("lists each code with its state", async () => {
    const base = { locked_user_id: "u", product_id: "p-premium", is_active: true };
    const d = db(order(), {
      coupons: [
        { ...base, id: "a", code: "A", source_order_id: "1", expires_at: "2030-01-01T00:00:00Z" },
        { ...base, id: "b", code: "B", source_order_id: "2", expires_at: "2020-01-01T00:00:00Z" },
        { ...base, id: "c", code: "C", source_order_id: "3", expires_at: null, is_active: false },
        { ...base, id: "d", code: "D", source_order_id: "4", expires_at: null },
      ],
    });
    d.tables.orders.push({ id: "r", coupon_id: "d", order_number: "FFB-9", payment_status: "paid" });
    const list = await listPerkCodes(d.client, "u");
    expect(list.map((c) => c.state)).toEqual(["available", "expired", "replaced", "used"]);
    expect(list[3].usedOnOrderNumber).toBe("FFB-9");
    expect(list[0].productName).toBe("Premium Review");
  });
});

describe("fulfillMembershipOrder", () => {
  it("grants, issues the code and reports the renewal", async () => {
    const result = await fulfillMembershipOrder(db().client, "order-1");
    expect(result).toMatchObject({ renewal: "no-card", failed: [] });
    expect(result?.perkCode).not.toBeNull();
    expect(result?.periodId).not.toBeNull();
  });

  it("still issues the code when the grant fails", async () => {
    const d = db();
    d.failNext("membership_periods", "insert");
    const result = await fulfillMembershipOrder(d.client, "order-1");
    // The renewal date comes from the period, so it waits for the retry.
    expect(result?.failed).toEqual(["grant", "renewal"]);
    expect(result?.perkCode).not.toBeNull();
    expect(kinds(d)).toContain("fulfillment_failed");
  });

  it("still grants when the code fails", async () => {
    const d = db();
    d.failNext("coupons", "insert");
    const result = await fulfillMembershipOrder(d.client, "order-1");
    expect(result?.failed).toEqual(["code"]);
    expect(result?.periodId).not.toBeNull();
    expect(result?.renewal).toBe("no-card");
  });

  it("keeps the other steps when the renewal fails", async () => {
    const renewal = await import("./renewal-start");
    vi.spyOn(renewal, "startRenewalForOrder").mockRejectedValueOnce(new Error("stripe"));
    const result = await fulfillMembershipOrder(db().client, "order-1");
    expect(result?.failed).toEqual(["renewal"]);
    expect(result?.periodId).not.toBeNull();
  });

  it("ignores an order that is not a paid membership", async () => {
    const d = db({ ...order(), payment_status: "unpaid" } as Order);
    expect(await fulfillMembershipOrder(d.client, "order-1")).toBeNull();
  });

  it("needs no renewal for PayPal", async () => {
    const paypal = { ...order(), payment_method: "paypal" } as Order;
    expect(await startRenewalForOrder(db(paypal).client, paypal)).toBe("not-needed");
  });
});

describe("a monthly renewal billed from the end of the month", () => {
  // Stripe's documented dates: back to the anchor day after a short month.
  it.each([
    [
      "January 31 at noon Eastern",
      ["2028-01-31T17:00:00.000Z", "2028-02-29T17:00:00.000Z", "2028-03-31T17:00:00.000Z", "2028-04-30T17:00:00.000Z", "2028-05-31T17:00:00.000Z"],
    ],
    [
      "the evening of January 31 Eastern, February 1 in UTC",
      ["2028-03-01T03:00:00.000Z", "2028-04-01T03:00:00.000Z", "2028-05-01T03:00:00.000Z", "2028-06-01T03:00:00.000Z"],
    ],
    [
      "January 31 in a year with 28 days in February",
      ["2029-01-31T17:00:00.000Z", "2029-02-28T17:00:00.000Z", "2029-03-31T17:00:00.000Z", "2029-04-30T17:00:00.000Z"],
    ],
  ])("reaches every next charge, from %s", async (_name, charges) => {
    const d = db(order(), {
      membership_periods: [
        { ...oldPeriod, starts_at: "2027-12-31T17:00:00.000Z", ends_at: charges[0] },
      ],
    });
    for (let n = 0; n + 1 < charges.length; n += 1) {
      // Paid about an hour after the date, as Stripe does it.
      const paidAt = new Date(Date.parse(charges[n]) + 3_600_000);
      const renewal: RenewalContext = {
        ...context({ plan: "monthly", renewal: true, includedReview: null }),
        paidThrough: charges[n + 1],
      };
      const o = {
        ...order(),
        id: `renewal-${n}`,
        paid_at: paidAt.toISOString(),
        context: renewal,
      } as Order;
      d.tables.orders.push(o as unknown as Record<string, unknown>);
      const period = await grantPeriodForOrder(d.client, o);
      expect(Date.parse(period.startsAt)).toBeLessThanOrEqual(paidAt.getTime());
      expect(Date.parse(period.endsAt)).toBeGreaterThanOrEqual(Date.parse(charges[n + 1]));
    }
  });

  it("still gives a full month for a late payment, and stops at a season pass", async () => {
    const at = (over: Partial<RenewalContext>) => {
      const o = order({ plan: "monthly", renewal: true });
      return { ...o, context: { ...o.context, ...over } } as Order;
    };
    const late = at({ paidThrough: "2027-05-01T16:00:00.000Z" });
    expect((await grantPeriodForOrder(db(late).client, late)).endsAt).toBe("2027-05-10T16:00:00.000Z");
    const last = at({
      paidThrough: "2027-05-12T16:00:00.000Z",
      accessUntil: "2027-05-11T04:00:00.000Z",
    });
    expect((await grantPeriodForOrder(db(last).client, last)).endsAt).toBe("2027-05-11T04:00:00.000Z");
  });
});

describe("the last month before a season pass", () => {
  it("ends where the pass starts, with no gap or overlap", async () => {
    const o = order({ plan: "monthly", autoRenew: false, accessUntil: "2027-05-01T04:00:00.000Z" });
    const granted = await grantPeriodForOrder(db(o).client, o);
    expect(granted).toMatchObject({ startsAt: PAID_AT, endsAt: "2027-05-01T04:00:00.000Z" });
  });

  it("leaves an earlier full month whole", async () => {
    const o = order({ plan: "monthly", autoRenew: false, accessUntil: "2027-08-01T04:00:00.000Z" });
    const granted = await grantPeriodForOrder(db(o).client, o);
    expect(granted.endsAt).toBe("2027-05-10T16:00:00.000Z");
  });
});

describe("monthly and a held season pass", () => {
  const STARTS = "2027-08-01T04:00:00.000Z";
  const pass = {
    ...oldPeriod,
    id: "pass",
    plan: "season",
    season_year: 2027,
    starts_at: STARTS,
    ends_at: "2028-02-01T05:00:00.000Z",
  };
  const month = (paidAt: string, over: Partial<MembershipContext> = {}) =>
    ({
      ...order({ plan: "monthly", includedReview: null, renewalCents: 799, ...over }),
      amount_cents: 799,
      paid_at: paidAt,
    }) as Order;
  const renewal = (paidAt: string, over: Partial<MembershipContext> = {}) =>
    month(paidAt, { renewal: true, ...over });
  const stop = { seasonStartsAt: STARTS, stopsAt: STARTS, charges: [] };

  it("works the charges out again from the granted dates", async () => {
    const o = month("2027-04-11T10:00:00.000Z", { seasonStop: stop });
    const d = db(o, { membership_periods: [{ ...pass }] });
    await grantPeriodForOrder(d.client, o);
    const { seasonStop, autoRenew } = contextOf(d);
    expect(autoRenew).toBe(true);
    expect(seasonStop?.charges.map((c) => c.at)).toEqual([
      "2027-05-11T10:00:00.000Z",
      "2027-06-11T10:00:00.000Z",
      "2027-07-11T10:00:00.000Z",
    ]);
  });

  it("stops renewing when it was paid late enough to run past the season start", async () => {
    const o = month("2027-07-01T10:00:00.000Z", { seasonStop: stop });
    const d = db(o, { membership_periods: [{ ...pass }] });
    const period = await grantPeriodForOrder(d.client, o);
    // The first month is paid in full and kept whole.
    expect(period.endsAt).toBe("2027-08-01T10:00:00.000Z");
    expect(contextOf(d)).toMatchObject({ autoRenew: false, renewsAt: null, renewalCents: null });
    expect(kinds(d)).toEqual(["period_granted"]);
  });

  it("gives nothing for a renewal billed inside the season, and tells the admin once", async () => {
    const o = renewal("2027-09-10T16:00:00.000Z");
    const d = db(o, { membership_periods: [{ ...pass }] });
    for (let n = 0; n < 2; n += 1) {
      expect(await fulfillMembershipOrder(d.client, "order-1")).toMatchObject({
        periodId: null,
        renewal: null,
        failed: ["grant"],
      });
    }
    expect(d.tables.membership_periods).toHaveLength(1);
    expect(kinds(d).filter((k) => k === "monthly_inside_season")).toHaveLength(1);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(stored(d).payment_status).toBe("paid");
    // It has its own event, not a failed step, and the receipt reads the flag.
    expect(kinds(d)).toEqual(["monthly_inside_season"]);
    expect(contextOf(d).insideSeasonPass).toBe(true);
  });

  it("sends that email on the next run when it did not go out", async () => {
    const d = db(renewal("2027-09-10T16:00:00.000Z"), { membership_periods: [{ ...pass }] });
    sendEmail.mockResolvedValueOnce({ ok: false, error: "down" });
    for (const sent of [1, 2, 2]) {
      await fulfillMembershipOrder(d.client, "order-1");
      expect(sendEmail).toHaveBeenCalledTimes(sent);
    }
    expect(d.tables.membership_events).toHaveLength(1);
    expect(d.tables.membership_events[0].data).toMatchObject({ adminEmailed: true, amountCents: 799 });
  });

  it("grants that month once the pass is gone, and drops the note", async () => {
    const d = db(renewal("2027-09-10T16:00:00.000Z"), { membership_periods: [{ ...pass }] });
    await fulfillMembershipOrder(d.client, "order-1");
    d.tables.membership_periods[0].revoked_at = "2027-09-11T00:00:00.000Z";
    expect((await fulfillMembershipOrder(d.client, "order-1"))?.periodId).toBeTruthy();
    expect(contextOf(d).insideSeasonPass).toBe(false);
  });

  it("is a month on its own, after the pass, when paid by hand once the season began", async () => {
    const o = month("2027-08-05T16:00:00.000Z", { autoRenew: false, renewsAt: null, renewalCents: null, seasonStop: stop });
    const d = db(o, { membership_periods: [{ ...pass }] });
    expect((await grantPeriodForOrder(d.client, o)).startsAt).toBe(pass.ends_at);
    expect(contextOf(d)).toMatchObject({ seasonStop: null, autoRenew: false, renewsAt: null });
  });

  it("writes a missing overlap event when a run died after the grant", async () => {
    const o = renewal("2027-07-20T16:00:00.000Z", { windowStartsAt: null, windowEndsAt: null });
    const d = db(o, { membership_periods: [{ ...pass }] });
    await grantPeriodForOrder(d.client, o);
    d.tables.membership_events.length = 0;
    d.tables.orders[0].context = o.context;
    await grantPeriodForOrder(d.client, o);
    await grantPeriodForOrder(d.client, o);
    expect(kinds(d)).toEqual(["period_granted", "monthly_overlaps_season"]);
    expect(contextOf(d).windowEndsAt).toBe(STARTS);
  });

  it.each(["accessUntil", "paidThrough"] as const)("adds none for a month billed to there by %s", async (key) => {
    const o = renewal("2027-07-20T16:00:00.000Z", { [key]: STARTS });
    const made = { ...oldPeriod, id: "made", order_id: "order-1", ends_at: STARTS };
    const d = db(o, { membership_periods: [{ ...pass }, made] });
    await grantPeriodForOrder(d.client, o);
    expect(kinds(d)).toEqual(["period_granted"]);
  });

  it("gives nothing for a charge before the season when access already runs into it", async () => {
    const o = renewal("2027-07-31T10:00:00.000Z");
    const paid = { ...oldPeriod, starts_at: "2027-07-01T04:00:00.000Z", ends_at: STARTS };
    const d = db(o, { membership_periods: [{ ...pass }, paid] });
    await expect(grantPeriodForOrder(d.client, o)).rejects.toThrow("season pass already covers");
  });

  it("ends a full month billed across the season start where the pass starts, and flags it", async () => {
    const o = renewal("2027-07-20T16:00:00.000Z");
    const d = db(o, { membership_periods: [{ ...pass }] });
    expect((await grantPeriodForOrder(d.client, o)).endsAt).toBe(STARTS);
    expect(kinds(d)).toEqual(["period_granted", "monthly_overlaps_season"]);
  });

  it("flags nothing for the planned last part month", async () => {
    const o = renewal("2027-07-20T16:00:00.000Z", { accessUntil: STARTS });
    const d = db(o, { membership_periods: [{ ...pass }] });
    expect((await grantPeriodForOrder(d.client, o)).endsAt).toBe(STARTS);
    expect(kinds(d)).toEqual(["period_granted"]);
  });

  it.each([
    ["no pass", []],
    ["a refunded pass", [{ ...pass, revoked_at: PAID_AT }]],
    ["a pass that has ended", [{ ...pass, starts_at: "2026-08-01T04:00:00.000Z", ends_at: "2027-02-01T05:00:00.000Z" }]],
  ])("grants a renewal whole with %s", async (_name, membership_periods) => {
    const o = renewal("2027-07-20T16:00:00.000Z");
    const d = db(o, { membership_periods });
    expect((await grantPeriodForOrder(d.client, o)).endsAt).toBe("2027-08-20T16:00:00.000Z");
    expect(kinds(d)).toEqual(["period_granted"]);
  });
});
