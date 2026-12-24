import { beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "@/lib/membership/settings";
import { fakeDb } from "@/lib/membership/test-db";

const pay = vi.hoisted(() => ({ over: {} as Record<string, boolean> }));
vi.mock("@/lib/stripe/client", () => ({
  stripeConfigured: () => true,
  stripeMode: () => "same",
}));
vi.mock("@/lib/commerce/settings", async () => {
  const { DEFAULT_COMMERCE_SETTINGS: base } = await import("@/lib/commerce/default-settings");
  return {
    loadCommerceSettings: async () => ({ ...base, payments: { ...base.payments, ...pay.over } }),
  };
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

const db = (orders: Record<string, unknown>[] = [], salesOn = true) => store(orders, salesOn).client;

function store(orders: Record<string, unknown>[] = [], salesOn = true) {
  return fakeDb({
    membership_settings: [{ id: "global", settings: { sales: { enabled: salesOn } } }],
    products: [PLAN],
    orders,
    membership_periods: [],
    membership_subscriptions: [],
  });
}

const ask = (client: ReturnType<typeof db>, isAdmin = false) =>
  loadCheckout(client, { userId: "u", plan: "monthly", isAdmin, now: new Date("2027-03-10T17:00:00Z") });

beforeEach(() => {
  pay.over = {};
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
});

describe("loadCheckout", () => {
  it("quotes the plans on sale with the methods that are on", async () => {
    const state = await ask(db());
    expect(state).toMatchObject({
      ok: true,
      methods: ["stripe", "paypal", "venmo"],
      cardHeld: null,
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

  it("does not count a renewal still being recorded as an open order", async () => {
    const renewal = {
      id: "o1",
      user_id: "u",
      context: { kind: "membership", renewal: true },
      payment_status: "unpaid",
      stripe_invoice_id: "in_1",
      created_at: "2027-03-01T00:00:00Z",
    };
    expect(await ask(db([renewal]))).toMatchObject({ ok: true });
  });

  it("reads the account once for all the plans", async () => {
    const d = store();
    await ask(d.client);
    const reads = (table: string) => d.log.filter((entry) => entry.table === table).length;
    expect(reads("membership_periods")).toBe(1);
    expect(reads("membership_subscriptions")).toBe(1);
    // The plans, and the review prices.
    expect(reads("products")).toBe(2);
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

describe("loadCheckout while a payment dispute is open", () => {
  const disputed = {
    id: "o1",
    user_id: "u",
    context: { kind: "membership", plan: "monthly" },
    payment_status: "paid",
    dispute_status: "open",
    disputed_at: "2027-03-05T00:00:00Z",
    livemode: true,
  };

  it("leaves card out and says why, with the other ways to pay", async () => {
    const state = await ask(db([disputed]));
    expect(state).toMatchObject({ ok: true, methods: ["paypal", "venmo"] });
    expect(state.ok && state.cardHeld).toBe(
      "You cannot start a plan that renews by card or bank while a payment dispute with your bank is open. Card and bank payments open again once it is closed. You can pay with PayPal or Venmo now.",
    );
  });

  it("leaves card out after a lost one, in plain words", async () => {
    const state = await ask(db([{ ...disputed, dispute_status: "lost" }]));
    expect(state).toMatchObject({ ok: true, methods: ["paypal", "venmo"] });
    expect(state.ok && state.cardHeld).toBe(
      "Beacon Plus card and bank purchases and renewals are off on this account. To ask about it, reply to your order email or write to michael@ffbeacon.com. You can pay with PayPal or Venmo now.",
    );
  });

  it("offers nothing when card is the only method", async () => {
    pay.over = { paypal: false, venmo: false };
    const state = await ask(db([disputed]));
    expect(state).toMatchObject({ ok: true, methods: [] });
    expect(state.ok && state.cardHeld).toMatch(/once it is closed\.$/);
  });

  it("does not take a failed read for no dispute", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { client } = store();
    const from = client.from.bind(client);
    // Only the dispute read filters on this column.
    const failing = {
      from: (table: string) => {
        const builder = from(table as "orders") as unknown as Record<string, unknown>;
        const eq = builder.eq as (column: string, value: unknown) => unknown;
        builder.eq = (column: string, value: unknown) => {
          if (column === "dispute_status") throw new Error("down");
          return eq(column, value);
        };
        return builder;
      },
    } as unknown as typeof client;
    expect(await ask(failing)).toMatchObject({
      ok: false,
      message: "We could not check your membership. Try again in a moment.",
    });
  });
});

describe("loadCheckout for a monthly member", () => {
  it("shows the season pass before its season, with the choice about monthly", async () => {
    const client = fakeDb({
      membership_settings: [{ id: "global", settings: { sales: { enabled: true } } }],
      products: ["monthly", "season", "yearly"].map((plan) => ({
        ...PLAN,
        id: plan,
        slug: `beacon-plus-${plan}`,
        membership_plan: plan,
      })),
      orders: [],
      membership_periods: [
        {
          id: "m",
          user_id: "u",
          plan: "monthly",
          source: "order",
          starts_at: "2027-03-01T17:00:00Z",
          ends_at: "2027-04-01T16:00:00Z",
          revoked_at: null,
        },
      ],
      membership_subscriptions: [
        {
          id: "s",
          user_id: "u",
          plan: "monthly",
          status: "active",
          cancel_at_period_end: false,
          current_period_end: "2027-04-01T16:00:00Z",
          renewal_amount_cents: 799,
        },
      ],
    }).client;
    const state = await loadCheckout(client, {
      userId: "u",
      plan: "yearly",
      isAdmin: false,
      now: new Date("2027-03-10T17:00:00Z"),
    });
    expect(state.ok && Object.keys(state.quotes)).toEqual(["season", "yearly"]);
    expect(state).toMatchObject({
      quotes: {
        season: { monthlySwitch: { subscriptionId: "s" }, endsRenewalOf: null },
        yearly: { monthlySwitch: null, endsRenewalOf: "monthly" },
      },
    });
  });
});
