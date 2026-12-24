import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdmin = vi.fn();
const searchCustomers = vi.fn();
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/commerce/customers", () => ({ searchCustomers }));

const { findOrdersAction } = await import("./search-action");
const { customerIdsFrom, findOrder, loadCustomerOrders } = await import("./customer-orders");

/** A client whose every read answers this, and the filters it was asked for. */
function client(answer: { data?: unknown; count?: number; error?: { message: string } | null }) {
  const filters: unknown[][] = [];
  const query: Record<string, unknown> = {
    then: (resolve: (v: unknown) => unknown) =>
      resolve({ data: null, count: null, error: null, ...answer }),
  };
  for (const name of ["select", "in", "order", "range", "limit"]) query[name] = () => query;
  query.eq = (...args: unknown[]) => {
    filters.push(args);
    return query;
  };
  return { filters, admin: { from: () => query } as unknown as Parameters<typeof findOrder>[0] };
}

beforeEach(() => {
  vi.clearAllMocks();
  requireAdmin.mockResolvedValue({ userId: "admin-1" });
  searchCustomers.mockResolvedValue([]);
});

describe("findOrdersAction", () => {
  it("does nothing for anyone but an admin", async () => {
    requireAdmin.mockRejectedValue(new Error("not found"));
    await expect(findOrdersAction("buyer@example.com")).rejects.toThrow("not found");
    expect(searchCustomers).not.toHaveBeenCalled();
  });

  it("turns an email into account ids, so the address holds no email", async () => {
    searchCustomers.mockResolvedValue([{ userId: A, email: "buyer@example.com" }, { userId: B, email: "b2" }]);
    const result = await findOrdersAction(" buyer@example.com ");
    expect(result).toEqual({ href: `/admin/orders?customer=${A},${B}` });
    expect(JSON.stringify(result)).not.toContain("example.com");
  });

  it("says so when no customer matches, or nothing was typed", async () => {
    expect(await findOrdersAction("nobody@example.com")).toEqual({
      error: "No customer has an email address containing that.",
    });
    expect(await findOrdersAction("")).toHaveProperty("error");
    expect(await findOrdersAction({ a: 1 })).toHaveProperty("error");
  });

  it("does not call a failed search no customer", async () => {
    searchCustomers.mockRejectedValue(new Error("down"));
    expect(await findOrdersAction("buyer@example.com")).toEqual({
      error: "The search could not be completed. Try again.",
    });
  });

  it("puts an order number or id in the address as it is", async () => {
    expect(await findOrdersAction(A)).toEqual({ href: `/admin/orders?q=${A}` });
    expect(await findOrdersAction(" FFB-100001 ")).toEqual({ href: "/admin/orders?q=FFB-100001" });
    expect(searchCustomers).not.toHaveBeenCalled();
  });
});

describe("the orders a search leads to", () => {
  const down = { error: { message: "down" } };

  it("are null when the read failed, and empty when there are none", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await loadCustomerOrders(client(down).admin, [A], 1)).toBeNull();
    expect(await findOrder(client(down).admin, A)).toBeNull();
    const none = client({ data: [], count: 0 }).admin;
    expect(await loadCustomerOrders(none, [A], 1)).toMatchObject({ rows: [], total: 0 });
    expect(await findOrder(none, A)).toMatchObject({ rows: [], total: 0 });
  });

  it("looks one order up by its number or its id", async () => {
    const number = client({ data: [{ id: A }] });
    expect(await findOrder(number.admin, "ffb-100001")).toMatchObject({ total: 1 });
    expect(number.filters).toEqual([["order_number", "FFB-100001"]]);
    const id = client({ data: [] });
    await findOrder(id.admin, A.toUpperCase());
    expect(id.filters).toEqual([["id", A]]);
  });
});

describe("customerIdsFrom", () => {
  it("keeps account ids and drops anything else", () => {
    expect(customerIdsFrom(`${A},buyer@example.com,${A},${B}`)).toEqual([A, B]);
    expect(customerIdsFrom(undefined)).toEqual([]);
  });
});
