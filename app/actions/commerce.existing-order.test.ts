/** A second try at an order goes to the open one, marked when something sent is not on it. */

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  order: {} as Record<string, unknown> | null,
  resolve: vi.fn(),
  create: vi.fn(),
  duplicate: "open" as string | null,
  unpaid: 0,
  reported: 0,
  unread: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u", email: null } } }) },
  }),
  createAdminClient: () => ({}),
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => null }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: async () => true }));
vi.mock("@/lib/stripe/client", () => ({ stripeConfigured: () => true, stripeMode: () => "same" }));
vi.mock("@/lib/commerce/coupons", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/coupons")>()),
  normalizeCode: (code: string) => code,
  resolveCoupon: h.resolve,
}));
vi.mock("@/lib/commerce/context", () => ({
  buildTradeReviewContext: async () => ({ kind: "trade-review" }),
}));
vi.mock("@/lib/commerce/order-snapshot", () => ({
  saveOrderBlueprintView: vi.fn(),
  saveOrderChoices: vi.fn(),
}));
vi.mock("@/lib/commerce/orders", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/orders")>()),
  countOpenOrders: async () => 0,
  findOpenDuplicate: async () => h.duplicate,
  countUnpaidReviews: async () => ({ total: h.unpaid, reported: h.reported }),
  readOrder: async () => h.order,
  readOrderStrict: async () => {
    if (h.unread) throw new Error("down");
    return h.order;
  },
  createOrderResult: h.create,
}));
vi.mock("@/lib/commerce/reconcile", () => ({
  expireStripeOrder: async () => true,
  reconcileStripeOrder: vi.fn(),
}));
vi.mock("@/lib/commerce/products", () => ({
  loadActiveProducts: async () => [{ id: "p", slug: "review", intake_form: "trade-review", price_cents: 1000 }],
  snapshotProduct: vi.fn(),
}));
vi.mock("@/lib/commerce/settings", async () => {
  const { DEFAULT_COMMERCE_SETTINGS } = await import("@/lib/commerce/default-settings");
  const settings = structuredClone(DEFAULT_COMMERCE_SETTINGS);
  settings.storefront.enabled = true;
  settings.coupons.enabled = true;
  settings.payments.paypal = true;
  settings.payments.venmo = true;
  return { loadCommerceSettings: async () => settings };
});
vi.mock("@/lib/commerce/intake", () => ({
  createOrderInputSchema: { safeParse: (raw: unknown) => ({ success: true, data: raw }) },
  intakeSchema: { safeParse: vi.fn() },
}));

import { cancelOwnOrderAction, createOrderAction, startStripeCheckoutAction } from "./commerce";

const form = {
  kind: "trade-review",
  shareId: "s",
  productSlug: "review",
  paymentMethod: "paypal",
  couponCode: "",
  expectedCents: 1000,
  intake: { notes: "hi" },
};
const PLAIN = { ok: true, redirect: "/my-beacon/orders/open" };
const MARKED = { ok: true, redirect: "/my-beacon/orders/open?existing=1" };

beforeEach(() => {
  h.order = {
    id: "open",
    payment_method: "paypal",
    coupon_code: null,
    amount_cents: 1000,
    intake: { kind: "trade-review", notes: "hi", contact: "email" },
  };
  h.resolve.mockReset();
  h.create.mockReset();
  h.duplicate = "open";
  h.unpaid = 0;
  h.reported = 0;
  h.unread = false;
});

const ID = "ce97f51a-9aa0-4711-879b-829db1a09739";
const TOO_MANY =
  "You have 3 review orders waiting for payment. Pay for one or cancel one under My Beacon, Orders before you start another.";

describe("unpaid orders on one account", () => {
  it("refuses a new order at three, before anything is written", async () => {
    h.duplicate = null;
    h.unpaid = 3;
    expect(await createOrderAction(form)).toEqual({ ok: false, code: "refused", message: TOO_MANY });
    expect(h.create).not.toHaveBeenCalled();
  });

  it.each([
    [3, "You have 3 review orders with a payment we are still confirming. You can order another once one is confirmed."],
    [2, TOO_MANY],
  ])("with %i of 3 reported paid, says what can be done", async (reported, message) => {
    h.duplicate = null;
    h.unpaid = 3;
    h.reported = reported;
    expect(await createOrderAction(form)).toEqual({ ok: false, code: "refused", message });
    expect(h.create).not.toHaveBeenCalled();
  });

  it("allows the third", async () => {
    h.duplicate = null;
    h.unpaid = 2;
    h.create.mockResolvedValue({ ok: false, reason: "failed", message: "stop here" });
    await createOrderAction({ ...form, kind: "trade-review" });
    expect(h.create).toHaveBeenCalled();
  });

  it("still sends a repeat to the open order", async () => {
    h.unpaid = 3;
    expect(await createOrderAction(form)).toEqual(PLAIN);
  });

  it.each([
    ["an expired order", { payment_status: "expired", expires_at: null }],
    ["an unpaid one past its time", { payment_status: "unpaid", expires_at: "2020-01-01T00:00:00Z" }],
  ])("refuses to reopen %s at three", async (_name, over) => {
    h.unpaid = 3;
    h.order = { id: ID, user_id: "u", payment_method: "stripe", context: { kind: "trade-review" }, ...over };
    expect(await startStripeCheckoutAction(ID)).toEqual({ ok: false, message: TOO_MANY });
  });
});

describe("an order that cannot be read", () => {
  it("is said to be unread, not missing", async () => {
    h.unread = true;
    expect(await cancelOwnOrderAction(ID)).toEqual({
      ok: false,
      message: "We could not load that order. Try again in a moment.",
    });
  });
});

describe("an order another tab placed between the check and the insert", () => {
  it("sends the reader to it", async () => {
    h.duplicate = null;
    h.create.mockImplementation(async () => {
      h.duplicate = "open";
      return { ok: false, reason: "failed", message: "We could not place the order." };
    });
    expect(await createOrderAction(form)).toEqual(PLAIN);
  });

  it("keeps the refusal when no order is open", async () => {
    h.duplicate = null;
    h.create.mockResolvedValue({ ok: false, reason: "failed", message: "We could not place the order." });
    expect(await createOrderAction(form)).toEqual({
      ok: false,
      code: "refused",
      message: "We could not place the order.",
    });
  });
});

describe("an order placed while one is open", () => {
  it("goes to it plainly when nothing differs", async () => {
    expect(await createOrderAction(form)).toEqual(PLAIN);
    expect(h.create).not.toHaveBeenCalled();
  });

  it.each([
    ["answers", { intake: { notes: "another question" } }],
    ["method", { paymentMethod: "venmo" }],
  ])("is marked when the %s differ", async (_name, over) => {
    expect(await createOrderAction({ ...form, ...over })).toEqual(MARKED);
    expect(h.create).not.toHaveBeenCalled();
  });

  it("is marked when the open order cannot be read", async () => {
    h.order = null;
    expect(await createOrderAction(form)).toEqual(MARKED);
    expect(h.create).not.toHaveBeenCalled();
  });

  it("goes to the order that holds a used up code", async () => {
    h.resolve.mockResolvedValue({ ok: false, message: "You have used that code." });
    h.order = { ...h.order!, coupon_code: "ONCE", amount_cents: 500 };
    const again = { ...form, couponCode: "ONCE", expectedCents: 500 };
    expect(await createOrderAction(again)).toEqual(PLAIN);
  });

  it("keeps the refusal for a code the open order does not hold", async () => {
    h.resolve.mockResolvedValue({ ok: false, message: "You have used that code." });
    expect(await createOrderAction({ ...form, couponCode: "ONCE" })).toEqual({
      ok: false,
      code: "refused",
      message: "You have used that code.",
    });
  });
});
