/** Grants, included review codes, revocation and the fulfillment steps. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Order } from "@/lib/commerce/types";
import { bustMemo } from "@/lib/memo-ttl";
import { DEFAULT_MEMBERSHIP_SETTINGS as settings } from "./default-settings";
import { fulfillMembershipOrder } from "./fulfill";
import { grantPeriodForOrder, revokePeriodForOrder } from "./grants";
import { issuePerkCodeForOrder, listPerkCodes } from "./perk-codes";
import { startRenewalForOrder } from "./renewal-start";
import {
  loadMembershipSettings,
  MEMBERSHIP_SETTINGS_MEMO_KEY,
  saveMembershipSettings,
} from "./settings";
import { fakeDb } from "./test-db";
import type { MembershipContext } from "./types";

vi.mock("@/lib/email/send", () => ({ sendEmail: vi.fn() }));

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

const kinds = (d: ReturnType<typeof fakeDb>) => d.tables.membership_events.map((e) => e.kind);

beforeEach(() => {
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("settings", () => {
  it("reads a missing row as the defaults and saves one row", async () => {
    const d = db();
    expect(await loadMembershipSettings(d.client)).toEqual(settings);
    expect(await saveMembershipSettings(d.client, settings, "admin")).toEqual({ ok: true });
    expect(d.tables.membership_settings).toHaveLength(1);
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

  it("returns the existing row when the insert loses a race", async () => {
    const d = db();
    const row = { ...oldPeriod, id: "won", order_id: "order-1", plan: "yearly" };
    d.failNext("membership_periods", "insert", { code: "23505", message: "duplicate" });
    const from = d.client.from.bind(d.client);
    vi.spyOn(d.client, "from").mockImplementation((table) => {
      // The other run's row appears after this one looked and found nothing.
      if ((table as string) === "membership_settings") d.tables.membership_periods.push(row);
      return from(table);
    });
    expect((await grantPeriodForOrder(d.client, order())).id).toBe("won");
  });

  it("revokes the replaced periods first, so the new one starts now", async () => {
    const o = order({ replacesPeriodIds: ["old"], upgradeFromPlan: "monthly" });
    const d = db(o, { membership_periods: [oldPeriod] });
    const period = await grantPeriodForOrder(d.client, o);
    expect(d.tables.membership_periods[0]).toMatchObject({
      revoked_at: PAID_AT,
      revoked_reason: "upgrade",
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
    expect(d.tables.membership_periods[0].revoked_reason).toBe(reason);
    expect(d.tables.coupons[0].is_active).toBe(false);
    expect(kinds(d)).toEqual(["period_revoked"]);
  });
});

describe("issuePerkCodeForOrder", () => {
  it("issues one locked, single use code", async () => {
    const d = db();
    const first = await issuePerkCodeForOrder(d.client, order(), settings);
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
      expires_at: "2028-04-10T16:00:00.000Z",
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
