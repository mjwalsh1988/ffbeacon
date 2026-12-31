/** The admin order page says when part of the history did not load. */

import { isValidElement, type ReactNode } from "react";
import { expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  unread: false,
  delivered: false,
  events: [] as Array<{ kind: string; data: null }>,
  email: "",
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: vi.fn(), useRouter: () => ({}), unstable_rethrow: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "a" }) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}), createClient: async () => ({}) }));
vi.mock("@/lib/commerce/orders", () => ({
  loadCustomerHistory: async () => null,
  loadOrderForAdmin: async () => ({
    order: {
      id: "o1",
      order_number: "FFB-100001",
      user_id: h.email ? "u1" : null,
      amount_cents: 1000,
      refunded_cents: 0,
      payment_status: "paid",
      fulfillment_status: h.delivered ? "delivered" : "queued",
      delivered_at: h.delivered ? "2026-12-02T00:00:00Z" : null,
      payment_method: "stripe",
      created_at: "2026-12-01T00:00:00Z",
      product_snapshot: { name: "Review", tier_rank: 1 },
      context: { kind: "trade-review", trade: {}, links: {} },
      intake: { kind: "trade-review", notes: "" },
    },
    events: h.events,
    messages: [],
    deliverables: [],
    unread: { events: h.unread, messages: false },
  }),
}));
vi.mock("@/lib/commerce/customers", () => ({
  lookupCustomersStrict: async () =>
    new Map(h.email ? [["u1", { email: h.email, displayName: "Buyer" }]] : []),
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({ loadSleeperHandleForUser: async () => null }));
vi.mock("@/lib/membership/given-access", () => ({ withGivenAccess: async (_a: unknown, o: unknown) => o }));

const { DeliverableEditor } = await import("@/components/admin/deliverable-editor");
const { default: AdminOrderPage } = await import("./[order_id]/page");

/** The page's own text, without rendering the panels it places. */
function text(node: ReactNode): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(text).join("");
  return isValidElement<{ children?: ReactNode }>(node) ? text(node.props.children) : "";
}

const draw = async () =>
  text(await AdminOrderPage({ params: Promise.resolve({ order_id: "ce97f51a-9aa0-4711-879b-829db1a09739" }) }));

it("says so only when something did not load", async () => {
  expect(await draw()).not.toContain("could not be loaded just now");
  h.unread = true;
  expect(await draw()).toContain("Part of this order's history could not be loaded just now");
});

/** The props the page gives the deliverable editor. */
function editorProps(node: ReactNode): Record<string, unknown> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = editorProps(child);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<{ children?: ReactNode }>(node)) return null;
  if (node.type === DeliverableEditor) return node.props as Record<string, unknown>;
  return editorProps(node.props.children);
}

it.each<[string, boolean, string[], boolean, boolean]>([
  ["a half-finished delivery", false, [], true, false],
  ["a recorded delivery", false, ["delivered"], false, true],
  ["a history that did not load", true, [], false, true],
])("tells the editor about %s", async (_name, unread, kinds, unfinished, delivered) => {
  h.unread = unread;
  h.delivered = true;
  h.events = kinds.map((kind) => ({ kind, data: null }));
  const page = await AdminOrderPage({
    params: Promise.resolve({ order_id: "ce97f51a-9aa0-4711-879b-829db1a09739" }),
  });
  expect(editorProps(page)).toMatchObject({ unfinished, delivered, everDelivered: delivered });
});

/** The first mailto link the page places. */
function mailHref(node: ReactNode): string | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = mailHref(child);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<{ children?: ReactNode; href?: unknown }>(node)) return null;
  const { href } = node.props;
  if (typeof href === "string" && href.startsWith("mailto:")) return href;
  return mailHref(node.props.children);
}

it("encodes the customer address in its mail link", async () => {
  h.email = "a?bcc=x@example.com";
  const page = await AdminOrderPage({
    params: Promise.resolve({ order_id: "ce97f51a-9aa0-4711-879b-829db1a09739" }),
  });
  expect(mailHref(page)).toBe("mailto:a%3Fbcc%3Dx@example.com");
});
