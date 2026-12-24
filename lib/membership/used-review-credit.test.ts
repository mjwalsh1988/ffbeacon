/** A used included review comes off the credit toward yearly, from the rows to the order. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { membershipPriceLines } from "@/lib/commerce/describe";
import type { Order } from "@/lib/commerce/types";
import { bustMemo } from "@/lib/memo-ttl";
import { draftMembership, membershipContext, membershipPreview } from "./checkout";
import { upgradeCredit } from "./credit";
import { DEFAULT_MEMBERSHIP_SETTINGS as settings } from "./default-settings";
import { grantPeriodForOrder } from "./grants";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "./settings";
import { loadPeriodPayments, loadPeriods } from "./store";
import { fakeDb } from "./test-db";

vi.mock("server-only", () => ({}));

const PAID_AT = "2027-04-10T16:00:00.000Z";
// Before the season, so the whole price of the pass is unused.
const NOW = new Date("2027-04-11T16:00:00.000Z");

type Row = Record<string, unknown>;

function seed(input: { review?: Row | null; pass?: Row; context?: Row; basicCents?: number } = {}) {
  const plan = (id: string, cents: number) => ({
    id,
    slug: `beacon-plus-${id}`,
    family: "beacon-plus",
    membership_plan: id,
    price_cents: cents,
    is_active: true,
  });
  const review = input.review && {
    id: "review",
    user_id: "u",
    coupon_id: "code",
    list_price_cents: 700,
    discount_cents: 700,
    amount_cents: 0,
    refunded_cents: 0,
    payment_status: "paid",
    fulfillment_status: "queued",
    context: { teamName: "Night Owls" },
    ...input.review,
  };
  return fakeDb({
    products: [
      plan("season", 4499),
      plan("yearly", 8999),
      { id: "basic", slug: settings.perks.season, price_cents: input.basicCents ?? 650, is_active: true },
    ],
    orders: [
      {
        id: "pass-order",
        user_id: "u",
        amount_cents: 4499,
        refunded_cents: 0,
        paid_at: PAID_AT,
        payment_status: "paid",
        context: { kind: "membership", plan: "season", includedReview: "basic", ...input.context },
        ...input.pass,
      },
      ...(review ? [review] : []),
    ],
    coupons: [{ id: "code", code: "PLUSAAAAAAAAAA", source_order_id: "pass-order", is_active: true }],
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
    ],
    membership_events: [],
  });
}

async function yearly(db: ReturnType<typeof fakeDb>) {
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

const credit = async (input: Parameters<typeof seed>[0]) =>
  (await yearly(seed(input))).quote.creditCents;

beforeEach(() => bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY));

describe("the credit toward yearly", () => {
  it("is less the value recorded on the review order, whatever the price is now", async () => {
    expect(await credit({ review: {} })).toBe(4499 - 700);
    expect(await credit({ review: { fulfillment_status: "delivered" } })).toBe(4499 - 700);
  });

  it("uses the live product price when the order records no value", async () => {
    const review = { list_price_cents: 0, discount_cents: 0 };
    expect(await credit({ review })).toBe(4499 - 650);
    expect(await credit({ review, basicCents: 820 })).toBe(4499 - 820);
  });

  it("is whole while the code is unused", async () => {
    expect(await credit({ review: null })).toBe(4499);
  });

  it("is whole when the review order was canceled, expired or refunded", async () => {
    for (const review of [
      { payment_status: "cancelled", fulfillment_status: "cancelled" },
      { payment_status: "expired", fulfillment_status: "cancelled" },
      { payment_status: "refunded" },
      // The admin cancels the work on a free order; its payment stays paid.
      { fulfillment_status: "cancelled" },
    ]) {
      expect(await credit({ review })).toBe(4499);
    }
  });

  it.each(["unpaid", "awaiting_confirmation"])("counts a review order that is still %s", async (status) => {
    const review = { payment_status: status, fulfillment_status: "pending_payment" };
    expect(await credit({ review })).toBe(4499 - 700);
  });

  it("never goes below zero", async () => {
    const draft = await yearly(seed({ review: {}, pass: { amount_cents: 500 } }));
    expect(draft.purchase).toMatchObject({ creditCents: 0, usedReviewCents: 500 });
    expect(draft.quote.amountCents).toBe(8999);
  });

  it("takes nothing for a pass that was free by coupon", async () => {
    const free = { freeByCoupon: true, includedReview: null };
    const draft = await yearly(seed({ review: {}, pass: { amount_cents: 0 }, context: free }));
    expect(draft.purchase).toMatchObject({ creditCents: 0, usedReviewCents: 0 });
  });

  it("does not take a bought add-on off twice", async () => {
    const context = { listCents: 4499, seasonReductionCents: 1500, reviewAddOnCents: 700 };
    // 36.99 was paid, 7.00 of it for the review.
    expect(await credit({ review: {}, pass: { amount_cents: 3699 }, context })).toBe(2999);
  });

  it("throws when the code cannot be read, so no price is guessed", async () => {
    const db = seed({ review: {} });
    db.failNext("coupons", "select");
    await expect(yearly(db)).rejects.toThrow("boom");
  });
});

it("throws when the review orders cannot be read", async () => {
  const db = seed({ review: {} });
  const client = db.client as unknown as { from: (table: string) => unknown };
  const from = client.from;
  let couponsRead = false;
  client.from = (table) => {
    // The read of the orders that hold the code is the first after the codes.
    if (table === "orders" && couponsRead) db.failNext("orders", "select");
    couponsRead ||= table === "coupons";
    return from(table);
  };
  await expect(yearly(db)).rejects.toThrow("boom");
  expect(couponsRead).toBe(true);
});

describe("each period's own credit", () => {
  it("takes a review off only the period that included it", () => {
    const window = { startsAt: "2027-04-01T04:00:00Z", endsAt: "2027-05-01T04:00:00Z" };
    const items = [
      { ...window, netPaidCents: 300, usedReviewCents: 700 },
      { ...window, netPaidCents: 1000 },
    ];
    expect(upgradeCredit(items, new Date(window.startsAt))).toEqual({
      creditCents: 1000,
      usedReviewCents: 300,
    });
  });

  it("comes off after the unused time is worked out", () => {
    const item = {
      startsAt: "2027-04-01T04:00:00Z",
      endsAt: "2027-05-01T04:00:00Z",
      netPaidCents: 2000,
      usedReviewCents: 700,
    };
    expect(upgradeCredit([item], new Date("2027-04-16T04:00:00Z")).creditCents).toBe(300);
  });
});

describe("what the buyer and the order see", () => {
  const args = { plan: "yearly" as const, coupon: null, settings };

  it("says the review came off the credit, in the preview and on the order", async () => {
    const draft = await yearly(seed({ review: {} }));
    const context = membershipContext(draft, { ...args, autoRenew: true });
    expect(context).toMatchObject({ creditCents: 3799, usedReviewCents: 700 });
    const line = { label: "Included review was used", value: "$7.00 already taken off the credit" };
    const preview = membershipPreview(draft, args);
    expect(preview).toMatchObject({ creditCents: 3799, usedReviewCents: 700, amountCents: 5200 });
    expect(preview.lines).toContainEqual(line);
    expect(
      membershipPriceLines({ context, amount_cents: 5200, discount_cents: 3799, coupon_code: null }),
    ).toEqual(preview.lines);
  });

  it("says the review used up the credit when none is left", async () => {
    const draft = await yearly(seed({ review: {}, pass: { amount_cents: 500 } }));
    const { lines } = membershipPreview(draft, args);
    expect(lines).toContainEqual({
      label: "Included review was used",
      value: "It used up the credit for unused time",
    });
    expect(lines.map((l) => l.label)).not.toContain("Credit for unused time");
  });

  it("says nothing when no review was used", async () => {
    const draft = await yearly(seed({ review: null }));
    expect(membershipContext(draft, { ...args, autoRenew: true })).not.toHaveProperty("usedReviewCents");
    expect(membershipPreview(draft, args).lines.map((l) => l.label)).not.toContain(
      "Included review was used",
    );
  });

  it("is granted once, and the pass is worth nothing to another order", async () => {
    const db = seed({ review: {} });
    const context = membershipContext(await yearly(db), { ...args, autoRenew: true });
    const order = {
      id: "yearly-order",
      order_number: "FFB-100009",
      user_id: "u",
      payment_status: "paid",
      paid_at: NOW.toISOString(),
      amount_cents: 5200,
      refunded_cents: 0,
      subscription_id: null,
      context,
    };
    db.tables.orders.push(order);
    await grantPeriodForOrder(db.client, order as unknown as Order);
    expect(db.tables.membership_events.map((e) => e.kind)).toEqual(["period_granted"]);
    expect(db.tables.membership_periods[0]).toMatchObject({ replaced_by_order_id: "yearly-order" });

    // A second order credited for the same pass is refused, as before.
    const second = { ...order, id: "second", order_number: "FFB-100010" };
    db.tables.orders.push(second);
    await expect(grantPeriodForOrder(db.client, second as unknown as Order)).rejects.toThrow(
      "already ended by something else",
    );
    expect(db.tables.membership_events.at(-1)).toMatchObject({
      kind: "credit_conflict",
      data: { creditCents: 3799 },
    });
  });

  it("leaves a pass another order was credited for at zero", async () => {
    const db = seed({ review: {} });
    db.tables.orders.push({
      id: "other",
      payment_status: "paid",
      amount_cents: 5200,
      refunded_cents: 0,
      context: { kind: "membership", creditCents: 3799, replacesPeriodIds: ["pass"] },
    });
    db.tables.membership_periods.push({
      ...db.tables.membership_periods[0],
      id: "year",
      plan: "yearly",
      order_id: "other",
    });
    const payments = await loadPeriodPayments(db.client, await loadPeriods(db.client, "u"));
    expect(payments.pass).toEqual({ netPaidCents: 0, paidAt: PAID_AT });
  });
});

describe("a review used after yearly was priced", () => {
  const REVIEW = {
    id: "review",
    user_id: "u",
    coupon_id: "code",
    discount_cents: 700,
    payment_status: "paid",
    fulfillment_status: "queued",
  };

  /** Yearly priced on the rows as seeded, then paid after `between` changed them. */
  async function paid(
    input: Parameters<typeof seed>[0],
    between: (db: ReturnType<typeof fakeDb>) => void,
    over: { method: string; context?: Row } = { method: "stripe" },
  ) {
    const db = seed(input);
    const draft = await yearly(db);
    const context = {
      ...membershipContext(draft, { plan: "yearly", coupon: null, settings, autoRenew: over.method === "stripe" }),
      ...over.context,
    };
    const order = {
      id: "yearly-order",
      order_number: "FFB-100009",
      user_id: "u",
      payment_status: "paid",
      payment_method: over.method,
      paid_at: NOW.toISOString(),
      amount_cents: draft.quote.amountCents,
      refunded_cents: 0,
      subscription_id: null,
      context,
    };
    between(db);
    db.tables.orders.push(order);
    const grant = () => grantPeriodForOrder(db.client, order as unknown as Order);
    await grant();
    const late = () =>
      db.tables.membership_events.filter((e) => e.kind === "review_used_after_pricing");
    return { db, grant, late };
  }
  const useReview = (db: ReturnType<typeof fakeDb>) => db.tables.orders.push({ ...REVIEW });

  it.each([
    ["on a card page already open", { method: "stripe" }],
    ["by PayPal, confirmed by hand", { method: "paypal", context: { accessFrom: "2027-04-14T16:00:00.000Z" } }],
  ])("is noted once for the admin when paid %s, and access is given", async (_name, over) => {
    const { db, grant, late } = await paid({ review: null }, useReview, over);
    expect(db.tables.membership_periods).toHaveLength(2);
    expect(late()).toHaveLength(1);
    expect(late()[0]).toMatchObject({
      order_id: "yearly-order",
      note: "The order used $44.99 of credit. The review, worth $7.00, did not come off it. Nothing was charged or refunded for this.",
      data: { creditCents: 4499, countedCents: 0, usedCents: 700 },
    });
    await grant();
    expect(late()).toHaveLength(1);
  });

  it("is not noted when it was counted, was never used, or was bought", async () => {
    expect((await paid({ review: {} }, () => {})).late()).toEqual([]);
    expect((await paid({ review: null }, () => {})).late()).toEqual([]);
    const bought = { listCents: 4499, reviewAddOnCents: 700 };
    expect((await paid({ review: null, context: bought }, useReview)).late()).toEqual([]);
  });

  it("never stops the access when the check cannot be read", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { db, late } = await paid({ review: null }, (d) => {
      useReview(d);
      d.failNext("coupons", "select");
    });
    expect(db.tables.membership_periods).toHaveLength(2);
    expect(late()).toEqual([]);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
