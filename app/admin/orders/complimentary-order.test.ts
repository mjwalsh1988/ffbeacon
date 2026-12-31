/** A free order the admin creates is marked real or test by the Stripe key in use. */

import { afterEach, expect, it, vi } from "vitest";

const markPaidIfWon = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin-1" }) }));
// The only direct read is the recent free order check.
const recent = vi.hoisted(() => ({
  data: null as { order_number: string } | null,
  error: null as null | { message: string },
}));
const filters = vi.hoisted(() => [] as unknown[][]);
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => {
    const chain: Record<string, unknown> = {};
    for (const name of ["from", "select", "eq", "neq", "gte", "limit"]) {
      chain[name] = (...args: unknown[]) => {
        filters.push([name, ...args]);
        return chain;
      };
    }
    chain.maybeSingle = async () => recent;
    return chain;
  },
}));
const createOrder = vi.hoisted(() => vi.fn(async () => ({ id: "new", order_number: "FFB-100001" })));
vi.mock("@/lib/commerce/orders", () => ({
  createOrder,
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
  createOrder.mockClear();
  recent.data = null;
  recent.error = null;
  filters.length = 0;
});

const INPUT = {
  userId: "11111111-1111-1111-1111-111111111111",
  productSlug: "review",
  sleeperLeagueId: "123",
  rosterId: 1,
  customerNote: "",
  internalNote: "",
};

it.each([
  ["a test key", "sk_test_abc123", false],
  ["a live key", "sk_live_abc123", true],
  ["no key", "", null],
])("records the mode of %s", async (_name, key, livemode) => {
  vi.stubEnv("STRIPE_SECRET_KEY", key);
  markPaidIfWon.mockResolvedValue({ won: true, followUp: async () => {} });
  const result = await createComplimentaryOrderAction(INPUT);
  expect(result).toEqual({ ok: true, orderId: "new" });
  expect(markPaidIfWon.mock.calls[0][3]).toMatchObject({ paidVia: "complimentary", livemode });
});

it("refuses a second free order made minutes after the first, unless confirmed", async () => {
  markPaidIfWon.mockResolvedValue({ won: true, followUp: async () => {} });
  recent.data = { order_number: "FFB-100000" };
  const refused = await createComplimentaryOrderAction(INPUT);
  expect(refused).toMatchObject({ ok: false, duplicate: true });
  expect(createOrder).not.toHaveBeenCalled();
  const confirmed = await createComplimentaryOrderAction({ ...INPUT, confirmDuplicate: true });
  expect(confirmed).toMatchObject({ ok: true });
});

it("looks for an earlier order for the same customer, product, league and team", async () => {
  markPaidIfWon.mockResolvedValue({ won: true, followUp: async () => {} });
  await createComplimentaryOrderAction(INPUT);
  expect(filters).toEqual(
    expect.arrayContaining([
      ["eq", "user_id", INPUT.userId],
      ["eq", "product_id", "p"],
      ["eq", "payment_method", "complimentary"],
      ["eq", "context->>sleeperLeagueId", "123"],
      ["eq", "context->>rosterId", "1"],
      ["neq", "payment_status", "cancelled"],
      ["gte", "created_at", expect.any(String)],
    ]),
  );
});

it("creates nothing when the earlier order check fails", async () => {
  recent.error = { message: "down" };
  expect(await createComplimentaryOrderAction(INPUT)).toMatchObject({ ok: false });
  expect(createOrder).not.toHaveBeenCalled();
});

it("saves the note to the customer with the order", async () => {
  markPaidIfWon.mockResolvedValue({ won: true, followUp: async () => {} });
  await createComplimentaryOrderAction({ ...INPUT, customerNote: "Enjoy" });
  expect((createOrder.mock.calls[0] as unknown[])[1]).toMatchObject({ createdNote: "Enjoy" });
});
