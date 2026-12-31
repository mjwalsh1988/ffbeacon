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
  eligible: vi.fn(),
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
vi.mock("@/lib/stripe/client", () => ({
  stripeConfigured: () => true,
  stripeMode: () => "same",
}));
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
  readOrderStrict: async () => h.order,
  insertEvent: vi.fn(),
  emailCustomer: vi.fn(),
}));
vi.mock("@/lib/commerce/context", () => ({
  readLeagueRow: async () => ({}),
  teamReviewRefusal: h.eligible,
}));
vi.mock("@/lib/membership/reopen", () => ({ checkMembershipReopen: h.check }));

import {
  cancelOwnOrderAction,
  startStripeCheckoutAction,
  switchPaymentMethodAction,
} from "./commerce";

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

describe("a monthly plan set to end, on an order switched to PayPal or Venmo", () => {
  const monthly = {
    subscriptionId: "s",
    accessEndsAt: "2027-04-20T16:00:00Z",
    seasonStartsAt: "2027-08-01T04:00:00Z",
    charges: [{ at: "2027-04-20T16:00:00Z", amountCents: 799, partial: false }],
    stopsAt: "2027-08-01T04:00:00Z",
  };
  const byCard = {
    choice: "month-end",
    subscriptionId: "s",
    stopsAt: null,
    text: "Monthly is not charged again. You have access through April 19, 2027.",
  };
  const season = {
    kind: "membership",
    plan: "season",
    autoRenew: true,
    windowStartsAt: "2027-08-01T04:00:00Z",
    monthlyEnding: byCard,
  };
  const ending = () =>
    (h.db.tables.orders[0].context as { monthlyEnding: typeof byCard }).monthlyEnding;

  it.each([
    ["still open", "unpaid", null],
    ["expired", "expired", { context: season, listCents: 4499, discountCents: 0 }],
  ])("no longer says monthly is not charged again: %s", async (_name, status, rewrite) => {
    seed(status, { context: season });
    h.check.mockResolvedValue({ ok: true, rewrite, monthly });
    expect(await switchPaymentMethodAction(ORDER_ID, "paypal")).toEqual({ ok: true });
    expect(ending().text).toContain("Monthly stops when we confirm your payment.");
    expect(ending().text).toContain("the next is April 20, 2027");
    expect(ending().text).not.toContain("not charged again");
    expect(ending()).toMatchObject({ choice: "month-end", subscriptionId: "s" });
  });

  it("says it without a date when monthly has no charge left to name", async () => {
    seed("unpaid", { context: season });
    h.check.mockResolvedValue({ ok: true, rewrite: null });
    await switchPaymentMethodAction(ORDER_ID, "venmo");
    expect(ending().text).toBe(
      "Monthly stops when we confirm your payment. If a monthly charge is due before then, that charge still happens and adds a month of access. Your season pass starts August 1, 2027.",
    );
  });

  it("leaves monthly kept until the season as it was worded", async () => {
    const kept = { ...byCard, choice: "until-season", stopsAt: monthly.stopsAt, text: "Kept." };
    seed("unpaid", { context: { ...season, monthlyEnding: kept } });
    h.check.mockResolvedValue({ ok: true, rewrite: null, monthly });
    await switchPaymentMethodAction(ORDER_ID, "paypal");
    expect(ending()).toEqual(kept);
  });
});

describe("a card page opened in another tab while this one acts", () => {
  it.each([
    ["switch", () => switchPaymentMethodAction(ORDER_ID, "paypal"), "We could not switch that."],
    ["cancel", () => cancelOwnOrderAction(ORDER_ID), "We could not cancel that."],
  ])("refuses to %s and leaves the order payable by card", async (_name, run, words) => {
    seed("unpaid", { stripe_session_attempts: 1 });
    h.check.mockResolvedValue({ ok: true, rewrite: null });
    // The other tab claims its number after this one read the order.
    h.close.mockImplementation(async () => {
      h.db.tables.orders[0].stripe_session_attempts = 2;
      return "proceed";
    });
    expect(await run()).toMatchObject({ ok: false, message: expect.stringContaining(words) });
    expect(h.db.tables.orders[0]).toMatchObject({ payment_method: "stripe", payment_status: "unpaid" });
  });
});

it("does not cancel an order whose payment another tab has just reported", async () => {
  seed("awaiting_confirmation", { payment_method: "paypal", stripe_session_attempts: 0 });
  h.db.tables.orders[0].customer_reported_paid_at = "2026-12-30T12:00:00Z";
  expect(await cancelOwnOrderAction(ORDER_ID)).toEqual({
    ok: false,
    message: "We could not cancel that. Refresh and try again.",
  });
  expect(h.db.tables.orders[0].payment_status).toBe("awaiting_confirmation");
});

describe("a review order reopened while another for the same thing is open", () => {
  it.each([
    ["trade", { kind: "trade-review", shareId: "s" }, { kind: "trade-review", shareId: "other" }],
    ["team", { sleeperLeagueId: "9", rosterId: 2 }, { sleeperLeagueId: "9", rosterId: 3 }],
  ])("goes to the open %s order", async (_name, context, other) => {
    // Still "unpaid" to this tab, so only the database can refuse it.
    seed("unpaid", { product_id: "p", context });
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.stripe.mockImplementation(async () => {
      const open = { user_id: "u", product_id: "p", payment_status: "unpaid" };
      h.db.tables.orders[0].payment_status = "expired";
      h.db.tables.orders.push(
        { ...open, id: "not-this", context: other },
        { ...open, id: "open", context },
      );
      return { kind: "already-open" };
    });
    h.eligible.mockResolvedValue(null);
    expect(await startStripeCheckoutAction(ORDER_ID)).toEqual({
      ok: true,
      redirect: "/my-beacon/orders/open",
    });
  });
});

describe("a renewal order whose payment is still being recorded", () => {
  it.each([
    ["cancel", () => cancelOwnOrderAction(ORDER_ID)],
    ["pay by card", () => startStripeCheckoutAction(ORDER_ID)],
    ["switch", () => switchPaymentMethodAction(ORDER_ID, "paypal")],
  ])("refuses to %s", async (_name, run) => {
    seed("unpaid", { stripe_invoice_id: "in_1", context: { ...stored, renewal: true } });
    expect(await run()).toMatchObject({
      ok: false,
      message: expect.stringContaining("a renewal you have already paid for"),
    });
    expect(h.db.tables.orders[0].payment_status).toBe("unpaid");
    expect(h.stripe).not.toHaveBeenCalled();
    expect(h.close).not.toHaveBeenCalled();
  });

  it("still lets a first order be canceled", async () => {
    seed("unpaid");
    expect(await cancelOwnOrderAction(ORDER_ID)).toEqual({ ok: true });
    expect(h.db.tables.orders[0].payment_status).toBe("cancelled");
  });
});

describe("an order whose buyer agreed to a card charge, before bank payments", () => {
  const agreed = {
    ...stored,
    plan: "yearly",
    renewalConsent: { at: "2026-12-24T17:00:00Z", sentence: "I agree that $89.99 will be charged to my card." },
  };

  it.each(["unpaid", "expired"])("is closed and sent back to checkout: %s", async (status) => {
    seed(status, { context: agreed });
    expect(await startStripeCheckoutAction(ORDER_ID)).toEqual({
      ok: true,
      redirect: "/plus/checkout?plan=yearly",
    });
    // Out of the way, or checkout would send the buyer back to this order.
    expect(h.db.tables.orders[0]).toMatchObject({ payment_status: "expired", context: agreed });
    expect(h.stripe).not.toHaveBeenCalled();
  });

  it("is recorded instead when its page was already paid", async () => {
    seed("unpaid", { context: agreed });
    h.close.mockResolvedValue("pending");
    expect(await startStripeCheckoutAction(ORDER_ID)).toMatchObject({ ok: false });
    expect(h.db.tables.orders[0].payment_status).toBe("unpaid");
  });

  it("is paid as usual on the current words", async () => {
    const sentence = "I agree that $89.99 will be charged to my payment method.";
    seed("unpaid", { context: { ...agreed, renewalConsent: { at: "2026-12-24T17:00:00Z", sentence } } });
    h.check.mockResolvedValue({ ok: true, rewrite: null });
    expect(await startStripeCheckoutAction(ORDER_ID)).toMatchObject({
      redirect: "https://checkout.stripe.com/x",
    });
  });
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

it("does not open the card payment while a payment dispute is open", async () => {
  seed("unpaid");
  h.check.mockResolvedValue({ ok: true, rewrite: null });
  h.db.tables.orders.push({
    id: "old",
    user_id: "u",
    payment_status: "paid",
    dispute_status: "open",
    context: { kind: "membership" },
  });
  expect(await startStripeCheckoutAction(ORDER_ID)).toMatchObject({
    ok: false,
    message: expect.stringContaining("payment dispute with your bank is open"),
  });
  expect(h.stripe).not.toHaveBeenCalled();
});

it("does not open the card payment, and claims no dispute, when that cannot be read", async () => {
  seed("unpaid");
  h.check.mockResolvedValue({ ok: true, rewrite: null });
  h.db.failNext("orders", "select");
  expect(await startStripeCheckoutAction(ORDER_ID)).toEqual({
    ok: false,
    message: "We could not check your membership. Try again in a moment.",
  });
  expect(h.stripe).not.toHaveBeenCalled();
});

it("does not open the card payment after a lost payment dispute", async () => {
  seed("unpaid");
  h.check.mockResolvedValue({ ok: true, rewrite: null });
  h.db.tables.orders.push({
    id: "old",
    user_id: "u",
    payment_status: "paid",
    dispute_status: "lost",
    context: { kind: "membership" },
  });
  expect(await startStripeCheckoutAction(ORDER_ID)).toMatchObject({
    ok: false,
    message: expect.stringContaining("Beacon Plus card and bank purchases and renewals are off on this account."),
  });
  expect(h.stripe).not.toHaveBeenCalled();
});
