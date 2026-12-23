/** What the store does differently for a membership. */

import { describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";
import { couponTriggerMessage, createOrderResult, recordRefund } from "./orders";
import { loadMembershipProducts, saveProduct, type ProductInput } from "./products";
import type { Order } from "./types";

const revoke = vi.hoisted(() => vi.fn());
vi.mock("@/lib/membership/grants", () => ({ revokePeriodForOrder: revoke }));
vi.mock("@/lib/membership/fulfill", () => ({ fulfillMembershipOrder: vi.fn() }));

const input = {
  slug: "beacon-plus-monthly",
  family: "team-review",
  tierRank: 1,
  name: "Monthly",
  tagline: "",
  description: "",
  badge: "",
  features: [],
  priceCents: 899,
  turnaroundDays: 3,
  placements: [],
  isActive: true,
  displayOrder: 1,
} as ProductInput;

const planRow = {
  id: "p",
  slug: "beacon-plus-monthly",
  family: "beacon-plus",
  intake_form: "membership",
  membership_plan: "monthly",
  features: [],
  placements: [],
  is_active: true,
};

describe("membership products", () => {
  it("edits a plan without touching its form, plan or family", async () => {
    const d = fakeDb({ products: [planRow] });
    expect(await saveProduct(d.client, input)).toEqual({ ok: true });
    expect(d.tables.products[0]).toMatchObject({
      price_cents: 899,
      intake_form: "membership",
      membership_plan: "monthly",
      family: "beacon-plus",
    });
  });

  it("refuses a new product in the family", async () => {
    const d = fakeDb({ products: [] });
    const result = await saveProduct(d.client, { ...input, slug: "x", family: "beacon-plus" });
    expect(result.ok).toBe(false);
    expect(d.tables.products).toHaveLength(0);
  });

  it("keys the active plans by plan", async () => {
    const d = fakeDb({ products: [planRow] });
    expect(Object.keys(await loadMembershipProducts(d.client))).toEqual(["monthly"]);
  });
});

describe("the coupon trigger", () => {
  it.each([
    ["coupon_locked", "That code is not valid."],
    ["coupon_used_up", "That code has been used up."],
    ["coupon_user_limit", "You have already used that code."],
  ])("maps %s", (raised, sentence) => {
    expect(couponTriggerMessage(raised)).toBe(sentence);
  });

  it("tells a coupon refusal from a failed insert", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const d = fakeDb({ orders: [] });
    const args = { product: { id: "p" } } as Parameters<typeof createOrderResult>[1];
    d.failNext("orders", "insert", { message: "coupon_used_up" });
    expect(await createOrderResult(d.client, args)).toMatchObject({ reason: "coupon" });
    d.failNext("orders", "insert", { message: "timeout" });
    expect(await createOrderResult(d.client, args)).toMatchObject({ reason: "failed" });
  });
});

describe("refunding a membership", () => {
  const order = {
    id: "o",
    amount_cents: 799,
    refunded_cents: 0,
    payment_status: "paid",
    fulfillment_status: "delivered",
    context: { kind: "membership" },
  } as unknown as Order;
  const args = {
    deltaCents: 799,
    note: null,
    refundedAtIso: "2027-04-01T00:00:00Z",
    actor: "admin" as const,
    visibleToCustomer: true,
  };
  const db = () => fakeDb({ orders: [{ ...order }] as unknown as Record<string, unknown>[] });

  it("revokes on a full refund and on a lost chargeback", async () => {
    await recordRefund(db().client, order, args);
    expect(revoke).toHaveBeenLastCalledWith(expect.anything(), "o", "refund", args.refundedAtIso);
    await recordRefund(db().client, order, { ...args, note: "Chargeback lost" });
    expect(revoke).toHaveBeenLastCalledWith(expect.anything(), "o", "dispute", args.refundedAtIso);
  });

  it("leaves access on a partial refund", async () => {
    revoke.mockClear();
    await recordRefund(db().client, order, { ...args, deltaCents: 100 });
    expect(revoke).not.toHaveBeenCalled();
  });
});
