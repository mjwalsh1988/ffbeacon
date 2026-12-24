import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";

const events = vi.hoisted(() =>
  [
    { id: "e1", kind: "plan_change_asked", title: "Asked: yearly to season", data: { from: "yearly", to: "season" } },
    { id: "e2", kind: "period_granted", title: "Access granted", data: {} },
  ].map((event) => ({
    ...event,
    note: null,
    user_id: null,
    order_id: null,
    subscription_id: null,
    actor: "system",
    created_at: "2027-05-01T12:00:00Z",
  })),
);

vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => fakeDb({ membership_events: events }).client,
}));
vi.mock("@/lib/commerce/customers", () => ({ lookupCustomers: async () => new Map() }));
vi.mock("@/lib/membership/settings", async () => {
  const { DEFAULT_MEMBERSHIP_SETTINGS } = await import("@/lib/membership/default-settings");
  return { loadMembershipSettings: async () => DEFAULT_MEMBERSHIP_SETTINGS };
});
vi.mock("@/lib/membership/analytics-load", async (original) => ({
  ...(await original<typeof import("@/lib/membership/analytics-load")>()),
  loadAnalyticsData: async () => ({ orders: [], subscriptions: [], periods: [], events: [], codes: [] }),
}));

const { loadRecentEvents } = await import("@/lib/membership/analytics-load");
const { default: Page } = await import("./page");

it("words the recent activity as the member's page does, and keeps other titles", async () => {
  const html = renderToStaticMarkup(await Page());
  expect(html).toContain("Plan change requested: Yearly to Season pass");
  expect(html).not.toContain("Asked: yearly to season");
  expect(html).toContain("Access granted");
});

it("asks for the columns the words are made from", async () => {
  // The in-memory database ignores a column list, so the list itself is checked.
  let columns: string[] = [];
  const query = {
    select: (list: string) => {
      columns = list.split(", ");
      return query;
    },
    order: () => query,
    limit: async () => ({ data: [], error: null }),
  };
  await loadRecentEvents({ from: () => query } as unknown as Parameters<typeof loadRecentEvents>[0]);
  expect(columns).toEqual(expect.arrayContaining(["kind", "title", "note", "data"]));
});
