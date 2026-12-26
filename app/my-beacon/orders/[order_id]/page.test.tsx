import { Children, isValidElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadOrderForOwner = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ readerAccess: async () => ({ state: "active" }) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}), createClient: async () => ({}) }));
vi.mock("@/lib/commerce/orders", () => ({ loadOrderForOwner }));
vi.mock("@/lib/commerce/offer", () => ({
  loadOfferState: async () => ({ settings: {}, availability: { methods: [] } }),
}));
const reconcile = vi.hoisted(() => ({ can: false }));
vi.mock("@/lib/commerce/reconcile", () => ({
  canReconcile: () => reconcile.can,
  reconcileStripeOrder: async () => "paid",
}));
vi.mock("@/lib/membership/given-access", () => ({ withGivenAccess: async (_admin: unknown, order: unknown) => order }));
vi.mock("@/lib/membership/perk-codes", () => ({ listPerkCodes: async () => [] }));
vi.mock("@/lib/membership/settings", () => ({ loadMembershipSettings: async () => ({}) }));
vi.mock("@/components/commerce/order-paid-tracker", () => ({ OrderPaidTracker: () => null }));
vi.mock("@/components/commerce/order-sheet", () => ({ OrderSheet: () => null }));

const { SetBreadcrumbLabel } = await import("@/components/app-shell/breadcrumb-label");
const { default: OrderPage } = await import("./page");

const ID = "ce97f51a-9aa0-4711-879b-829db1a09739";
const open = () => OrderPage({ params: Promise.resolve({ order_id: ID }), searchParams: Promise.resolve({}) });

describe("order page breadcrumb", () => {
  beforeEach(() => loadOrderForOwner.mockReset());

  it("is named by the order number of the order the owner read returned", async () => {
    loadOrderForOwner.mockResolvedValue({
      order: { id: ID, order_number: "FFB-100001", payment_status: "cancelled", context: {} },
    });
    const page = await open();
    const label = Children.toArray((page.props as { children: ReactNode }).children).find(
      (child) => isValidElement(child) && child.type === SetBreadcrumbLabel,
    );
    expect(isValidElement<{ value: string }>(label) && label.props.value).toBe("FFB-100001");
  });

  it("names nothing when the reader cannot read the order", async () => {
    loadOrderForOwner.mockResolvedValue(null);
    await expect(open()).rejects.toThrow("not found");
  });
});

describe("order page after a payment is recorded", () => {
  it("still opens when the second read fails", async () => {
    reconcile.can = true;
    loadOrderForOwner.mockReset();
    loadOrderForOwner
      .mockResolvedValueOnce({
        order: { id: ID, order_number: "FFB-100001", payment_status: "unpaid", context: {} },
      })
      .mockRejectedValueOnce(new Error("down"));
    await expect(open()).resolves.toBeTruthy();
    reconcile.can = false;
  });
});
