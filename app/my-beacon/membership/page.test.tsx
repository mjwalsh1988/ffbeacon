/** The plans a member can move to are priced from one read of their rows. */

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("@/lib/membership/test-db").fakeDb>,
  mockDraft: false as boolean | "fails",
}));
vi.mock("@/lib/mock-draft/settings-store", () => ({
  isMockDraftEnabled: async () => {
    if (h.mockDraft === "fails") throw new Error("down");
    return h.mockDraft;
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    ...h.db.client,
    auth: { getUser: async () => ({ data: { user: { id: "u" } } }) },
  }),
  createAdminClient: () => h.db.client,
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ readerAccess: async () => ({ state: "ok" }) }));
vi.mock("@/lib/admin-auth", () => ({ getIsAdmin: async () => false }));
vi.mock("@/lib/membership/settings", async () => {
  const { DEFAULT_MEMBERSHIP_SETTINGS } = await import("@/lib/membership/default-settings");
  const settings = structuredClone(DEFAULT_MEMBERSHIP_SETTINGS);
  settings.sales.enabled = true;
  return { loadMembershipSettings: async () => settings };
});
vi.mock("@/components/membership/member-reconcile", () => ({ confirmNewestCardOrder: vi.fn() }));
vi.mock("@/components/membership/member-announcer", () => ({ MemberAnnouncer: () => null }));
vi.mock("@/components/membership/member-state", async (original) => {
  const real = await original<typeof import("@/components/membership/member-state")>();
  return {
    ...real,
    memberChanges: (input: Parameters<typeof real.memberChanges>[0]) => {
      offers = input.offers;
      return real.memberChanges(input);
    },
  };
});

let offers: Record<string, unknown> = {};
const { default: Page } = await import("./page");

const product = (plan: string, price_cents: number) => ({
  id: plan,
  slug: `beacon-plus-${plan}`,
  family: "beacon-plus",
  name: plan,
  features: [],
  placements: [],
  price_cents,
  intake_form: "membership",
  membership_plan: plan,
  is_active: true,
});

beforeEach(() => {
  offers = {};
  h.mockDraft = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-04-10T16:00:00Z"));
  h.db = fakeDb({
    products: [product("monthly", 799), product("season", 4499), product("yearly", 7999)],
    orders: [],
    coupons: [],
    membership_subscriptions: [],
    membership_periods: [
      {
        id: "p1",
        user_id: "u",
        plan: "monthly",
        starts_at: "2027-04-01T16:00:00Z",
        ends_at: "2027-05-01T16:00:00Z",
        season_year: null,
        source: "admin",
        order_id: null,
        subscription_id: null,
        revoked_at: null,
        revoked_reason: null,
      },
    ],
  });
});

const show = async () => renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
const reads = (table: string) => h.db.log.filter((l) => l.table === table && l.op === "select").length;

it("offers every plan on sale from one read of the account's rows", async () => {
  await show();
  expect(offers).toMatchObject({
    monthly: { amountCents: 799, startsAt: "2027-05-01T16:00:00.000Z", asksMonthly: false },
    season: { amountCents: expect.any(Number) },
    yearly: { amountCents: 7999 },
  });
  // Once for the page and once for the offers, where it used to be once a plan.
  expect(reads("membership_periods")).toBe(2);
});

it("still shows the page, with no offers, when they cannot be read", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  // The page's own read of the subscription comes first; the offers' read fails.
  const from = h.db.client.from.bind(h.db.client);
  let seen = 0;
  h.db.client.from = ((table: string) => {
    if (table === "membership_periods" && (seen += 1) === 2) throw new Error("down");
    return from(table as "orders");
  }) as typeof h.db.client.from;
  await show();
  expect(offers).toEqual({});
  expect(log).toHaveBeenCalledWith("[membership] offers failed", "down");
  log.mockRestore();
});

it.each([
  [{ paypal: true, venmo: false }, true],
  [{ paypal: false, venmo: false }, false],
])("while a dispute is open, plans are offered only with %j", async (payments, offered) => {
  const { DEFAULT_COMMERCE_SETTINGS } = await import("@/lib/commerce/default-settings");
  h.db.tables.membership_periods = [];
  h.db.tables.orders = [
    { id: "o", user_id: "u", dispute_status: "open", livemode: null, context: { kind: "membership" } },
  ];
  h.db.tables.commerce_settings = [
    {
      id: "global",
      settings: { payments: { ...DEFAULT_COMMERCE_SETTINGS.payments, ...payments } },
    },
  ];
  const { MemberStatusPanel } = await import("@/components/membership/member-status-panel");
  const tree = await Page({ searchParams: Promise.resolve({}) });
  const panel = find(tree, MemberStatusPanel);
  expect(panel?.canSell).toBe(offered);
  expect(panel?.state.dispute?.includes("You can pay with PayPal now.")).toBe(offered);
});

it.each([
  [{ paypal: true, venmo: false }, true],
  [{ paypal: false, venmo: false }, false],
])("after a lost dispute, plans are offered only with %j", async (payments, offered) => {
  const { DEFAULT_COMMERCE_SETTINGS } = await import("@/lib/commerce/default-settings");
  h.db.tables.membership_periods = [];
  h.db.tables.orders = [
    { id: "o", user_id: "u", dispute_status: "lost", livemode: null, context: { kind: "membership" } },
  ];
  h.db.tables.commerce_settings = [
    {
      id: "global",
      settings: { payments: { ...DEFAULT_COMMERCE_SETTINGS.payments, ...payments } },
    },
  ];
  const { MemberStatusPanel } = await import("@/components/membership/member-status-panel");
  const panel = find(await Page({ searchParams: Promise.resolve({}) }), MemberStatusPanel);
  expect(panel?.canSell).toBe(offered);
  expect(panel?.state.dispute).toContain("Beacon Plus card and bank purchases and renewals are off on this account.");
});

it.each([
  ["lost", true, false],
  ["lost", false, true],
  [null, true, true],
])("with a dispute %s and the renewal off %s, a new payment method is offered: %s", async (dispute_status, off, offered) => {
  h.db.tables.orders = [
    { id: "o", user_id: "u", dispute_status, livemode: null, context: { kind: "membership" } },
  ];
  h.db.tables.membership_subscriptions = [
    {
      id: "s",
      user_id: "u",
      plan: "monthly",
      status: "active",
      stripe_subscription_id: "sub_1",
      livemode: null,
      cancel_at_period_end: off,
      current_period_end: "2027-05-01T16:00:00Z",
      renewal_amount_cents: 799,
    },
  ];
  const { MemberStatusPanel } = await import("@/components/membership/member-status-panel");
  const panel = find(await Page({ searchParams: Promise.resolve({}) }), MemberStatusPanel);
  expect(panel?.hasCardRenewal).toBe(offered);
});

it.each([
  [false, null],
  ["fails", null],
  [true, { from: null }],
] as const)("with the mock draft switch %s, the panel is given %j", async (on, expected) => {
  h.mockDraft = on;
  const { MemberStatusPanel } = await import("@/components/membership/member-status-panel");
  const panel = find(await Page({ searchParams: Promise.resolve({}) }), MemberStatusPanel);
  expect(panel?.mockBoards).toEqual(expected);
});

type Panel = { mockBoards?: unknown; canSell: boolean; hasCardRenewal?: boolean; state: { dispute?: string | null } };
/** The props a component is given in a page that was built and not drawn. */
function find(node: unknown, type: unknown): Panel | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, type);
      if (hit) return hit;
    }
    return null;
  }
  if (!node || typeof node !== "object" || !("props" in node)) return null;
  const element = node as { type: unknown; props: { children?: unknown } };
  if (element.type === type) return element.props as unknown as Panel;
  return find(element.props.children, type);
}
