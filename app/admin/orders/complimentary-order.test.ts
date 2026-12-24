/** A free order the admin creates is marked real or test by the Stripe key in use. */

import { afterEach, expect, it, vi } from "vitest";

const markPaidIfWon = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin-1" }) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/commerce/orders", () => ({
  createOrder: async () => ({ id: "new", order_number: "FFB-100001" }),
  markPaidIfWon,
  insertEvent: vi.fn(),
  sendReceipt: vi.fn(),
}));
vi.mock("@/lib/commerce/customers", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/customers")>()),
  lookupCustomersStrict: async (_admin: unknown, [id]: string[]) =>
    new Map([[id, { email: "buyer@example.com" }]]),
}));
vi.mock("@/lib/commerce/products", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/products")>()),
  loadActiveProducts: async () => [{ id: "p", slug: "review", intake_form: "team-review", price_cents: 1000 }],
  snapshotProduct: () => ({}),
}));
vi.mock("@/lib/commerce/context", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/context")>()),
  readLeagueRow: async () => ({ id: "L" }),
  buildTeamReviewContext: async () => ({ context: {}, blueprintView: null }),
}));
vi.mock("@/lib/commerce/order-snapshot", () => ({
  saveOrderBlueprintView: vi.fn(),
  saveOrderChoicesForCustomer: vi.fn(),
}));
vi.mock("@/lib/commerce/settings", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/settings")>()),
  loadCommerceSettings: async () => ({}),
}));

const { createComplimentaryOrderAction } = await import("./actions");

afterEach(() => {
  vi.unstubAllEnvs();
  markPaidIfWon.mockReset();
});

it.each([
  ["a test key", "sk_test_abc123", false],
  ["a live key", "sk_live_abc123", true],
  ["no key", "", null],
])("records the mode of %s", async (_name, key, livemode) => {
  vi.stubEnv("STRIPE_SECRET_KEY", key);
  markPaidIfWon.mockResolvedValue({ won: true, followUp: async () => {} });
  const result = await createComplimentaryOrderAction({
    userId: "11111111-1111-1111-1111-111111111111",
    productSlug: "review",
    sleeperLeagueId: "123",
    rosterId: 1,
    customerNote: "",
    internalNote: "",
  });
  expect(result).toEqual({ ok: true, orderId: "new" });
  expect(markPaidIfWon.mock.calls[0][3]).toMatchObject({ paidVia: "complimentary", livemode });
});
