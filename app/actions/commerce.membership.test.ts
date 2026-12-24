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

function seed(status: string) {
  const order = {
    id: ORDER_ID,
    user_id: "u",
    payment_method: "stripe",
    payment_status: status,
    context: stored,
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

  it("leaves an order inside its payment window as it was", async () => {
    seed("unpaid");
    h.check.mockResolvedValue({ ok: true, rewrite: null });
    await startStripeCheckoutAction(ORDER_ID);
    expect(h.db.tables.orders[0].context).toEqual(stored);
  });
});
