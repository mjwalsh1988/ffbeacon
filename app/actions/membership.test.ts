/**
 * The membership checkout: the refusals in order, the three endings, and the
 * store reads underneath. The database is in memory; Stripe, email and the paid
 * transition are stubs.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "@/lib/membership/settings";
import { fakeDb } from "@/lib/membership/test-db";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("@/lib/membership/test-db").fakeDb>,
  user: { id: "u", email: "u@example.com" } as { id: string; email: string } | null,
  suspended: null as string | null,
  isAdmin: false,
  settings: null as unknown,
  createOrder: vi.fn(),
  markPaid: vi.fn(),
  email: vi.fn(),
  notify: vi.fn(),
  stripe: vi.fn(),
  claim: vi.fn(),
}));

vi.mock("next/server", () => ({ after: (work: () => unknown) => void work() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.user } }) } }),
  createAdminClient: () => h.db.client,
}));
vi.mock("@/lib/admin-auth", () => ({ getIsAdmin: async () => h.isAdmin }));
vi.mock("@/lib/account-tracking/reader-access", () => ({
  suspendedRefusal: async () => h.suspended,
}));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: h.claim }));
vi.mock("@/lib/stripe/client", () => ({ stripeConfigured: () => true }));
vi.mock("@/lib/commerce/settings", () => ({ loadCommerceSettings: async () => h.settings }));
vi.mock("@/lib/commerce/stripe", () => ({ startStripeCheckout: h.stripe }));
vi.mock("@/lib/commerce/notify", () => ({ notifyOrderPlaced: h.notify }));
vi.mock("@/lib/commerce/orders", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/orders")>()),
  createOrderResult: h.createOrder,
  markPaidIfWon: h.markPaid,
  emailCustomer: h.email,
  insertEvent: vi.fn(),
}));

import { DEFAULT_COMMERCE_SETTINGS } from "@/lib/commerce/default-settings";
import { createMembershipOrderAction, previewMembershipQuoteAction } from "./membership";

const PLAN = {
  id: "p-monthly",
  slug: "beacon-plus-monthly",
  family: "beacon-plus",
  name: "Beacon Plus Monthly",
  features: [],
  placements: [],
  price_cents: 799,
  intake_form: "membership",
  membership_plan: "monthly",
  is_active: true,
};

const INPUT = {
  plan: "monthly",
  paymentMethod: "stripe",
  couponCode: "",
  reviewAddOn: null as "basic" | "premium" | null,
  expectedCents: 799,
};

const REVIEWS = [
  { id: "r1", slug: "team-review-basic", price_cents: 1000, is_active: true },
  { id: "r2", slug: "team-review-premium", price_cents: 3000, is_active: true },
];

const coupon = (over: Record<string, unknown> = {}) => ({
  id: "c",
  code: "HALF",
  kind: "percent",
  percent_off: 100,
  is_active: true,
  product_id: null,
  product_family: null,
  starts_at: null,
  expires_at: null,
  max_redemptions: null,
  max_redemptions_per_user: 1,
  locked_user_id: null,
  applies_to: "first",
  ...over,
});

function seed(extra: Record<string, Record<string, unknown>[]> = {}, salesOn = true) {
  h.db = fakeDb({
    membership_settings: [{ id: "global", settings: { sales: { enabled: salesOn } } }],
    products: [PLAN],
    orders: [],
    membership_periods: [],
    membership_subscriptions: [],
    coupons: [],
    ...extra,
  });
}

const run = (over: Partial<typeof INPUT> = {}) => createMembershipOrderAction({ ...INPUT, ...over });

beforeEach(() => {
  vi.clearAllMocks();
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.user = { id: "u", email: "u@example.com" };
  h.suspended = null;
  h.isAdmin = false;
  h.settings = structuredClone(DEFAULT_COMMERCE_SETTINGS);
  h.claim.mockResolvedValue(true);
  h.createOrder.mockImplementation(async (_admin, args) => ({
    ok: true,
    order: { id: "new", ...args },
  }));
  h.markPaid.mockResolvedValue({ won: true, followUp: async () => {} });
  h.stripe.mockResolvedValue({ kind: "redirect", url: "https://checkout.stripe.com/x" });
  seed();
});

describe("createMembershipOrderAction refusals", () => {
  it("asks a signed out reader to sign in", async () => {
    h.user = null;
    expect(await run()).toMatchObject({ code: "signin", next: "/login?next=%2Fplus" });
  });

  it("refuses a suspended account", async () => {
    h.suspended = "Suspended.";
    expect(await run()).toMatchObject({ code: "refused", message: "Suspended." });
  });

  it("refuses while sales are off, except for the admin", async () => {
    seed({}, false);
    expect(await run()).toMatchObject({ message: "Beacon Plus is not on sale yet." });
    h.isAdmin = true;
    expect(await run()).toMatchObject({ ok: true });
  });

  it("refuses a switched off method", async () => {
    (h.settings as typeof DEFAULT_COMMERCE_SETTINGS).payments.venmo = false;
    expect(await run({ paymentMethod: "venmo" })).toMatchObject({ code: "refused" });
    expect(h.createOrder).not.toHaveBeenCalled();
  });

  it("refuses a stale price before claiming a slot", async () => {
    expect(await run({ expectedCents: 1 })).toMatchObject({ code: "stale" });
    expect(h.claim).not.toHaveBeenCalled();
  });

  it("sends a second purchase to the open order", async () => {
    seed({
      orders: [
        { id: "open", user_id: "u", context: { kind: "membership" }, payment_status: "unpaid" },
      ],
    });
    expect(await run()).toEqual({ ok: true, redirect: "/my-beacon/orders/open" });
    expect(h.createOrder).not.toHaveBeenCalled();
  });

  it("refuses a code locked to another account, and allows the owner", async () => {
    seed({ coupons: [coupon({ locked_user_id: "someone-else" })] });
    const input = { couponCode: "HALF", paymentMethod: "none", expectedCents: 0 };
    expect(await run(input)).toMatchObject({ message: "That code is not valid." });
    seed({ coupons: [coupon({ locked_user_id: "u" })] });
    expect(await run(input)).toMatchObject({ ok: true });
  });

  it("shows the sentence the database refused with", async () => {
    h.createOrder.mockResolvedValue({ ok: false, reason: "coupon", message: "That code has been used up." });
    expect(await run()).toMatchObject({ message: "That code has been used up." });
  });

  it("is not stopped by review capacity or a closed review store", async () => {
    const settings = h.settings as typeof DEFAULT_COMMERCE_SETTINGS;
    settings.storefront = { ...settings.storefront, enabled: false, fullyBooked: true };
    expect(await run()).toMatchObject({ ok: true });
  });
});

describe("createMembershipOrderAction endings", () => {
  it("opens Stripe with a renewing context", async () => {
    expect(await run()).toEqual({ ok: true, redirect: "https://checkout.stripe.com/x" });
    const args = h.createOrder.mock.calls[0][1];
    expect(args.context).toMatchObject({ kind: "membership", autoRenew: true, renewalCents: 799 });
    expect(args.intake).toEqual({ kind: "membership", contact: "email" });
    expect(args.expiresAt).not.toBeNull();
  });

  it("waits for a manual payment, with no renewal", async () => {
    await run({ paymentMethod: "paypal" });
    const args = h.createOrder.mock.calls[0][1];
    expect(args).toMatchObject({ paymentStatus: "awaiting_confirmation" });
    expect(args.context).toMatchObject({ autoRenew: false, renewsAt: null });
    expect(h.email).toHaveBeenCalledWith(h.db.client, expect.anything(), "E2");
    expect(h.stripe).not.toHaveBeenCalled();
  });

  it("marks a zero total paid", async () => {
    seed({ coupons: [coupon()] });
    await run({ couponCode: "HALF", paymentMethod: "none", expectedCents: 0 });
    expect(h.markPaid.mock.calls[0][3]).toMatchObject({ paidVia: "coupon" });
    expect(h.createOrder.mock.calls[0][1]).toMatchObject({ paymentMethod: "complimentary" });
    expect(h.createOrder.mock.calls[0][1].context).toMatchObject({
      freeByCoupon: true,
      includedReview: null,
    });
  });

  it("charges a free membership's add-on at its discounted price", async () => {
    seed({ products: [PLAN, ...REVIEWS], coupons: [coupon()] });
    await run({ couponCode: "HALF", reviewAddOn: "premium", expectedCents: 2700 });
    const args = h.createOrder.mock.calls[0][1];
    expect(args).toMatchObject({ amountCents: 2700, listPriceCents: 3499, discountCents: 799 });
    expect(args.context).toMatchObject({
      includedReview: "premium",
      reviewAddOnKind: "premium",
      reviewAddOnCents: 2700,
    });
  });

  it.each([
    [{ data: null, won: false, error: "boom" }],
    [{ won: false }],
  ])("cancels a zero total it could not mark paid: %j", async (outcome) => {
    seed({ coupons: [coupon()] });
    h.createOrder.mockImplementation(async (_admin, args) => {
      h.db.tables.orders.push({ id: "new", payment_status: "unpaid" });
      return { ok: true, order: { id: "new", ...args } };
    });
    h.markPaid.mockResolvedValue({ ...outcome, followUp: async () => {} });
    const result = await run({ couponCode: "HALF", paymentMethod: "none", expectedCents: 0 });
    expect(result).toMatchObject({ ok: false, code: "refused" });
    expect(h.db.tables.orders[0]).toMatchObject({ payment_status: "cancelled" });
  });

  it("sends a request that lost the insert race to the order that won", async () => {
    h.createOrder.mockImplementation(async () => {
      h.db.tables.orders.push({
        id: "winner",
        user_id: "u",
        context: { kind: "membership" },
        payment_status: "unpaid",
      });
      return { ok: false, reason: "failed", message: "no" };
    });
    expect(await run()).toEqual({ ok: true, redirect: "/my-beacon/orders/winner" });
  });

  it("meters a typed code before looking it up", async () => {
    h.claim.mockResolvedValue(false);
    seed({ coupons: [coupon()] });
    expect(await run({ couponCode: "NOPE", expectedCents: 1 })).toMatchObject({
      message: "That is a lot of tries. Give it a minute.",
    });
    expect(h.claim).toHaveBeenCalledWith(expect.objectContaining({ bucket: "order-coupon-preview" }));
    expect(h.db.log.some((entry) => entry.table === "coupons")).toBe(false);
  });
});

describe("previewMembershipQuoteAction", () => {
  it("offers each review on sale when the membership is free", async () => {
    seed({ products: [PLAN, REVIEWS[0]], coupons: [coupon()] });
    const preview = await previewMembershipQuoteAction("monthly", "HALF", "basic");
    expect(preview).toMatchObject({
      ok: true,
      freeByCoupon: true,
      amountCents: 900,
      addOnOffers: [{ kind: "basic", listCents: 1000, priceCents: 900 }],
    });
    expect(preview.ok && preview.lines).toContainEqual({
      label: "Basic Review add-on",
      value: "$9.00",
    });
  });

  it("returns the lines, and meters a typed code apart from a plain quote", async () => {
    const preview = await previewMembershipQuoteAction("monthly", "", null);
    expect(preview).toMatchObject({ ok: true, kind: "purchase", amountCents: 799 });
    expect(h.claim.mock.calls).toEqual([
      [{ bucket: "membership-quote-preview", max: 60, windowSeconds: 60 }],
    ]);
    seed({ coupons: [coupon()] });
    await previewMembershipQuoteAction("monthly", "HALF", null);
    expect(h.claim).toHaveBeenCalledWith(expect.objectContaining({ bucket: "order-coupon-preview" }));
  });

  it("refuses a loop of quotes, and settings it could not read", async () => {
    h.claim.mockResolvedValue(false);
    expect(await previewMembershipQuoteAction("monthly", "", null)).toMatchObject({
      message: expect.stringContaining("a lot of changes"),
    });
    expect(h.db.log.some((entry) => entry.table === "membership_periods")).toBe(false);
    h.claim.mockResolvedValue(true);
    bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
    h.db.failNext("membership_settings", "select");
    expect(await previewMembershipQuoteAction("monthly", "", null)).toMatchObject({ ok: false });
  });

  it("says why a purchase is not possible", async () => {
    seed({
      membership_subscriptions: [{ id: "s", user_id: "u", plan: "monthly", status: "active" }],
    });
    expect(await previewMembershipQuoteAction("monthly", "", null)).toMatchObject({ ok: false });
  });
});
