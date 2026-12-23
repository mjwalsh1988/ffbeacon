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
  includeReviewAddOn: false,
  expectedCents: 799,
};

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
  });
});

describe("previewMembershipQuoteAction", () => {
  it("returns the lines and meters only a typed code", async () => {
    const preview = await previewMembershipQuoteAction("monthly", "", false);
    expect(preview).toMatchObject({ ok: true, kind: "purchase", amountCents: 799 });
    expect(h.claim).not.toHaveBeenCalled();
    seed({ coupons: [coupon()] });
    await previewMembershipQuoteAction("monthly", "HALF", false);
    expect(h.claim).toHaveBeenCalledWith(expect.objectContaining({ bucket: "order-coupon-preview" }));
  });

  it("says why a purchase is not possible", async () => {
    seed({
      membership_subscriptions: [{ id: "s", user_id: "u", plan: "monthly", status: "active" }],
    });
    expect(await previewMembershipQuoteAction("monthly", "", false)).toMatchObject({ ok: false });
  });
});
