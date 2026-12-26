/** A second try at an order goes to the open one, marked when something sent is not on it. */

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  order: {} as Record<string, unknown> | null,
  resolve: vi.fn(),
  create: vi.fn(),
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
  findOpenDuplicate: async () => "open",
  readOrder: async () => h.order,
  createOrderResult: h.create,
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

import { createOrderAction } from "./commerce";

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
