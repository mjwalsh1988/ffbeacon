import { beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "@/lib/membership/settings";
import { fakeDb } from "@/lib/membership/test-db";

vi.mock("@/lib/stripe/client", () => ({ stripeConfigured: () => true }));
vi.mock("@/lib/commerce/settings", async () => {
  const { DEFAULT_COMMERCE_SETTINGS } = await import("@/lib/commerce/default-settings");
  return { loadCommerceSettings: async () => DEFAULT_COMMERCE_SETTINGS };
});

const { loadCheckout } = await import("./load");

const PLAN = {
  id: "p-monthly",
  slug: "beacon-plus-monthly",
  family: "beacon-plus",
  name: "Beacon Plus Monthly",
  features: [],
  placements: [],
  price_cents: 799,
  intake_form: "membership",
  membership_plan: "monthly",
  is_active: true,
};

function db(orders: Record<string, unknown>[] = [], salesOn = true) {
  return fakeDb({
    membership_settings: [{ id: "global", settings: { sales: { enabled: salesOn } } }],
    products: [PLAN],
    orders,
    membership_periods: [],
    membership_subscriptions: [],
  }).client;
}

const ask = (client: ReturnType<typeof db>, isAdmin = false) =>
  loadCheckout(client, { userId: "u", plan: "monthly", isAdmin, now: new Date("2027-03-10T17:00:00Z") });

beforeEach(() => bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY));

describe("loadCheckout", () => {
  it("quotes the plans on sale with the methods that are on", async () => {
    const state = await ask(db());
    expect(state).toMatchObject({
      ok: true,
      methods: ["stripe", "paypal", "venmo"],
      quotes: { monthly: { amountCents: 799, startsNow: false } },
    });
    expect(state.ok && Object.keys(state.quotes)).toEqual(["monthly"]);
  });

  it("refuses with sales off, except for the admin", async () => {
    expect(await ask(db([], false))).toMatchObject({
      ok: false,
      message: "Beacon Plus is not on sale right now.",
    });
    bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
    expect(await ask(db([], false), true)).toMatchObject({ ok: true });
  });

  it("sends a reader with an open order to it", async () => {
    const open = {
      id: "o1",
      user_id: "u",
      context: { kind: "membership" },
      payment_status: "awaiting_confirmation",
      created_at: "2027-03-01T00:00:00Z",
    };
    expect(await ask(db([open]))).toMatchObject({
      ok: false,
      link: { href: "/my-beacon/orders/o1" },
    });
  });
});
