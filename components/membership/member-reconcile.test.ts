import { beforeEach, describe, expect, it, vi } from "vitest";
import { confirmNewestCardOrder } from "./member-reconcile";

const h = vi.hoisted(() => ({
  rows: [] as { id: string }[],
  filters: [] as string[],
  reconcile: vi.fn(),
  can: true,
}));

vi.mock("@/lib/commerce/orders", () => ({
  loadOrderForOwner: async (_: unknown, id: string) => ({ order: { id } }),
}));
vi.mock("@/lib/commerce/reconcile", () => ({
  canReconcile: () => h.can,
  reconcileStripeOrder: h.reconcile,
}));
vi.mock("@/lib/commerce/settings", () => ({ loadCommerceSettings: async () => ({}) }));

const query = {
  select: () => query,
  eq: (column: string, value: string) => {
    h.filters.push(`${column}=${value}`);
    return query;
  },
  order: () => query,
  limit: async () => ({ data: h.rows, error: null }),
};
const client = { from: () => query } as never;
const run = () => confirmNewestCardOrder(client, client, "u1");

beforeEach(() => {
  h.rows = [{ id: "o9" }];
  h.filters = [];
  h.can = true;
  h.reconcile.mockReset();
});

describe("confirmNewestCardOrder", () => {
  it("checks the account's own unpaid membership card order", async () => {
    await run();
    expect(h.filters).toEqual([
      "user_id=u1",
      "product_snapshot->>intake_form=membership",
      "payment_method=stripe",
      "payment_status=unpaid",
    ]);
    expect(h.reconcile.mock.calls[0][1]).toEqual({ id: "o9" });
  });

  it("asks nothing with no such order, or one too old to check", async () => {
    h.rows = [];
    await run();
    h.rows = [{ id: "o9" }];
    h.can = false;
    await run();
    expect(h.reconcile).not.toHaveBeenCalled();
  });

  it("never fails the page", async () => {
    h.reconcile.mockRejectedValue(new Error("down"));
    await expect(run()).resolves.toBeUndefined();
  });
});
