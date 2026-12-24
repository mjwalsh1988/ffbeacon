/**
 * Paying a membership order again: an expired one takes its new quote in the
 * update that reopens it, and the one-open-order index sends a second reopen to
 * the order already open.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("@/lib/membership/test-db").fakeDb>,
  order: null as unknown,
  check: vi.fn(),
  close: vi.fn(),
  stripe: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u", email: null } } }) },
  }),
  createAdminClient: () => h.db.client,
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => null }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: async () => true }));
vi.mock("@/lib/stripe/client", () => ({ stripeConfigured: () => true }));
vi.mock("@/lib/commerce/settings", () => ({
  loadCommerceSettings: async () => ({
    payments: { stripe: true, paypal: true, venmo: true, stripeUnpaidExpiryHours: 24, manualExpiryDays: 7 },
  }),
}));
vi.mock("@/lib/commerce/stripe", () => ({
  startStripeCheckout: h.stripe,
  closeOpenSession: h.close,
}));
vi.mock("@/lib/commerce/orders", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/orders")>()),
  readOrder: async () => h.order,
  insertEvent: vi.fn(),
  emailCustomer: vi.fn(),
}));
vi.mock("@/lib/membership/reopen", () => ({ checkMembershipReopen: h.check }));

import { startStripeCheckoutAction, switchPaymentMethodAction } from "./commerce";

const ORDER_ID = "11111111-1111-1111-1111-111111111111";
const stored = { kind: "membership", seasonYear: 2027, autoRenew: true, renewalCents: 4499 };
const fresh = { kind: "membership", seasonYear: 2028, autoRenew: true, renewalCents: 4499 };

function seed(status: string, over: Record<string, unknown> = {}) {
  const order = {
    id: ORDER_ID,
    user_id: "u",
    payment_method: "stripe",
    payment_status: status,
    created_at: new Date().toISOString(),
    context: stored,
    ...over,
  };
  h.order = { ...order };
  h.db = fakeDb({ orders: [order] });
}

beforeEach(() => {
  vi.clearAllMocks();
  seed("expired");
  h.check.mockResolvedValue({
    ok: true,
    rewrite: { context: fresh, listCents: 4499, discountCents: 0 },
  });
  h.close.mockResolvedValue("proceed");
  h.stripe.mockResolvedValue({ kind: "redirect", url: "https://checkout.stripe.com/x" });
});

describe("reopening an expired membership order", () => {
  it("writes the new quote before opening the card page", async () => {
    expect(await startStripeCheckoutAction(ORDER_ID)).toMatchObject({ ok: true });
    expect(h.db.tables.orders[0]).toMatchObject({
      payment_status: "unpaid",
      list_price_cents: 4499,
      context: fresh,
    });
    expect(h.stripe.mock.calls[0][1]).toMatchObject({ context: fresh });
  });

  it("writes it in the switch to PayPal too", async () => {
    expect(await switchPaymentMethodAction(ORDER_ID, "paypal")).toEqual({ ok: true });
    expect(h.db.tables.orders[0]).toMatchObject({
      payment_status: "awaiting_confirmation",
      list_price_cents: 4499,
      context: { seasonYear: 2028, autoRenew: false, renewalCents: null },
    });
  });

  it.each([
    ["card", () => startStripeCheckoutAction(ORDER_ID)],
    ["PayPal", () => switchPaymentMethodAction(ORDER_ID, "paypal")],
  ])("goes to the open order when the index refuses a %s reopen", async (_name, run) => {
    h.db.tables.orders.push({
      id: "open",
      user_id: "u",
      context: { kind: "membership" },
      payment_status: "unpaid",
      stripe_invoice_id: null,
    });
    h.db.failNext("orders", "update", { code: "23505", message: "duplicate" });
    expect(await run()).toEqual({ ok: true, redirect: "/my-beacon/orders/open" });
    expect(h.stripe).not.toHaveBeenCalled();
  });

  describe("one still open after its day", () => {
    const old = { created_at: new Date(Date.now() - 25 * 3_600_000).toISOString() };

    it("is closed first, then takes its new quote", async () => {
      seed("unpaid", old);
      expect(await startStripeCheckoutAction(ORDER_ID)).toMatchObject({ ok: true });
      expect(h.check.mock.calls[0][1]).toMatchObject({ payment_status: "expired" });
      expect(h.db.tables.orders[0]).toMatchObject({ payment_status: "unpaid", context: fresh });
    });

    it("stays closed when its price has moved, so a new one can be started", async () => {
      seed("unpaid", old);
      h.check.mockResolvedValue({ ok: false, message: "The price of this order has changed." });
      expect(await startStripeCheckoutAction(ORDER_ID)).toMatchObject({ ok: false });
      expect(h.db.tables.orders[0].payment_status).toBe("expired");
      expect(h.stripe).not.toHaveBeenCalled();
    });

    it("is left alone while its card page may still be paid", async () => {
      seed("unpaid", old);
      h.close.mockResolvedValue("pending");
      expect(await switchPaymentMethodAction(ORDER_ID, "venmo")).toMatchObject({ ok: false });
      expect(h.db.tables.orders[0].payment_status).toBe("unpaid");
      expect(h.check).not.toHaveBeenCalled();
    });
  });

  it("counts the PayPal window from the price, not from the switch", async () => {
    const created = Date.now() - 20 * 3_600_000;
    seed("unpaid", { created_at: new Date(created).toISOString() });
    h.check.mockResolvedValue({ ok: true, rewrite: null });
    await switchPaymentMethodAction(ORDER_ID, "paypal");
    expect(h.db.tables.orders[0].expires_at).toBe(new Date(created + 7 * 86_400_000).toISOString());
  });

  it("leaves an order inside its payment window as it was", async () => {
    seed("unpaid");
    h.check.mockResolvedValue({ ok: true, rewrite: null });
    await startStripeCheckoutAction(ORDER_ID);
    expect(h.db.tables.orders[0].context).toEqual(stored);
  });
});
