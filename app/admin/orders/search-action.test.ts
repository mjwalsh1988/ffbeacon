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
const { customerIdsFrom } = await import("./customer-orders");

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

  it("puts an order id in the address as it is", async () => {
    expect(await findOrdersAction(A)).toEqual({ href: `/admin/orders?q=${A}` });
  });
});

describe("customerIdsFrom", () => {
  it("keeps account ids and drops anything else", () => {
    expect(customerIdsFrom(`${A},buyer@example.com,${A},${B}`)).toEqual([A, B]);
    expect(customerIdsFrom(undefined)).toEqual([]);
  });
});
