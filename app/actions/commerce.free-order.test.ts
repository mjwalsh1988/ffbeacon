/** A review a code makes free: paid at once, and marked real or test by the key in use. */

import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ mode: "unknown", markPaid: vi.fn() }));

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
vi.mock("@/lib/stripe/client", () => ({ stripeConfigured: () => true, stripeMode: () => h.mode }));
vi.mock("@/lib/commerce/coupons", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/coupons")>()),
  normalizeCode: (code: string) => code,
  resolveCoupon: async () => ({ ok: true, coupon: { id: "c", code: "FREE" }, discountCents: 1000 }),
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
  countUnpaidReviews: async () => ({ total: 99, reported: 0 }),
  findOpenDuplicate: async () => null,
  createOrderResult: async () => ({ ok: true, order: { id: "new" } }),
  markPaidIfWon: h.markPaid,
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
  return { loadCommerceSettings: async () => settings };
});
vi.mock("@/lib/commerce/intake", () => ({
  createOrderInputSchema: { safeParse: (raw: unknown) => ({ success: true, data: raw }) },
  intakeSchema: { safeParse: vi.fn() },
}));

import { createOrderAction } from "./commerce";

beforeEach(() => {
  h.markPaid.mockReset().mockResolvedValue({ won: true, followUp: async () => {} });
});

it.each([
  ["a live key", "same", true],
  ["a test key", "other", false],
  ["no key", "unknown", null],
])("records %s", async (_key, mode, livemode) => {
  h.mode = mode;
  const result = await createOrderAction({
    kind: "trade-review",
    shareId: "s",
    productSlug: "review",
    paymentMethod: "none",
    couponCode: "FREE",
    expectedCents: 0,
    intake: { notes: "" },
  });
  expect(result).toEqual({ ok: true, redirect: "/my-beacon/orders/new" });
  expect(h.markPaid.mock.calls[0][3]).toMatchObject({ paidVia: "coupon", livemode });
});
