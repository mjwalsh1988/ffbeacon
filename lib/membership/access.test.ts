/** The access question, the reads under it, the event write and the reopen check. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Order } from "@/lib/commerce/types";
import { bustMemo } from "@/lib/memo-ttl";
import { getMembershipAccess, hasFeatureAccess } from "./access";
import { draftMembership, membershipContext } from "./checkout";
import { DEFAULT_MEMBERSHIP_SETTINGS as settings } from "./default-settings";
import { insertMembershipEvent } from "./events";
import { checkMembershipReopen } from "./reopen";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "./settings";
import {
  loadPeriodBasis,
  loadPeriodPayments,
  loadPeriods,
  readBasicReviewPriceCents,
} from "./store";
import { fakeDb } from "./test-db";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("./test-db").fakeDb>,
  user: { id: "u" } as { id: string } | null,
  isAdmin: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: h.user } }) },
    from: (table: string) => h.db.client.from(table as "orders"),
  }),
  createAdminClient: () => h.db.client,
}));
vi.mock("@/lib/admin-auth", () => ({ getIsAdmin: async () => h.isAdmin }));

const live = {
  id: "per",
  user_id: "u",
  plan: "monthly",
  starts_at: "2020-01-01T00:00:00Z",
  ends_at: "2099-01-01T00:00:00Z",
  order_id: "o",
  revoked_at: null,
};

const started = {
  membership_settings: [
    { id: "global", settings: { programStartsOn: "2020-01-01", sales: { enabled: true } } },
  ],
};

beforeEach(() => {
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.user = { id: "u" };
  h.isAdmin = false;
  h.db = fakeDb({ ...started, membership_periods: [live] });
});

describe("access", () => {
  it("lets a member and an admin in, and nobody else", async () => {
    expect(await hasFeatureAccess("game-plan")).toBe(true);
    h.db = fakeDb(started);
    expect(await hasFeatureAccess("game-plan")).toBe(false);
    h.isAdmin = true;
    expect(await hasFeatureAccess("game-plan")).toBe(true);
    h.user = null;
    expect(await getMembershipAccess()).toMatchObject({ signedIn: false, isMember: false });
  });

  it("denies this request when the periods cannot be read", async () => {
    h.db.failNext("membership_periods", "select");
    expect(await hasFeatureAccess("game-plan")).toBe(false);
    expect(await hasFeatureAccess("game-plan")).toBe(true);
  });

  it("keeps a declined renewal in for the grace days, and no longer", async () => {
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const lapsed = { ...live, subscription_id: "s", ends_at: ago(3) };
    const sub = { id: "s", user_id: "u", status: "past_due", origin_order_id: "o", past_due_since: ago(3) };
    const seed = (subscription: object, period: object = lapsed) =>
      fakeDb({
        ...started,
        membership_periods: [{ ...period }],
        membership_subscriptions: [{ ...subscription }],
      });

    h.db = seed(sub);
    expect(await hasFeatureAccess("game-plan")).toBe(true);
    h.db = seed({ ...sub, past_due_since: ago(8) }, { ...lapsed, ends_at: ago(8) });
    expect(await hasFeatureAccess("game-plan")).toBe(false);
    // A season pass is charged long after its season ended.
    h.db = seed(sub, { ...lapsed, ends_at: ago(180) });
    expect(await hasFeatureAccess("game-plan")).toBe(true);
    h.db = seed({ ...sub, status: "canceled" });
    expect(await hasFeatureAccess("game-plan")).toBe(false);
    h.db = seed({ ...sub, user_id: "someone-else" });
    expect(await hasFeatureAccess("game-plan")).toBe(false);
    h.db = seed(sub, { ...lapsed, revoked_at: ago(4) });
    expect(await hasFeatureAccess("game-plan")).toBe(false);
    h.db = seed(sub);
    h.db.failNext("membership_subscriptions", "select");
    expect(await hasFeatureAccess("game-plan")).toBe(false);
  });

  it("is open to all before the program starts", async () => {
    h.db = fakeDb({
      membership_settings: [{ id: "global", settings: { programStartsOn: "2099-01-01" } }],
    });
    expect(await hasFeatureAccess("game-plan")).toBe(true);
  });
});

describe("store", () => {
  it("throws rather than answering empty, and nets refunds off a payment", async () => {
    h.db.failNext("membership_periods", "select");
    await expect(loadPeriods(h.db.client, "u")).rejects.toThrow();
    h.db.tables.orders = [{ id: "o", amount_cents: 799, refunded_cents: 100, paid_at: "2027-04-01" }];
    const periods = await loadPeriods(h.db.client, "u");
    expect(await loadPeriodPayments(h.db.client, periods)).toEqual({
      per: { netPaidCents: 699, paidAt: "2027-04-01" },
    });
  });

  it("counts the credit an order used as paid", async () => {
    h.db.tables.orders = [
      {
        id: "o",
        amount_cents: 3700,
        refunded_cents: 0,
        paid_at: null,
        context: { kind: "membership", creditCents: 799 },
      },
    ];
    const periods = await loadPeriods(h.db.client, "u");
    expect((await loadPeriodPayments(h.db.client, periods)).per.netPaidCents).toBe(4499);
  });

  it("names the latest change without losing its microseconds", async () => {
    const at = (updated_at: string, id: string) => ({ ...live, id, order_id: id, updated_at });
    h.db.tables.membership_periods = [
      at("2027-04-01T00:00:00.12345+00:00", "a"),
      at("2027-04-01T00:00:00.123456+00:00", "b"),
      at("2027-04-01T00:00:00+00:00", "c"),
    ];
    expect(await loadPeriodBasis(h.db.client, "u")).toMatchObject({
      count: 3,
      updatedAt: "2027-04-01T00:00:00.123456+00:00",
    });
    expect(await loadPeriodBasis(h.db.client, "nobody")).toMatchObject({ count: 0, updatedAt: null });
  });

  it("has no review price when the product is off", async () => {
    h.db.tables.products = [{ slug: "team-review-basic", price_cents: 995, is_active: false }];
    expect(await readBasicReviewPriceCents(h.db.client, settings)).toBeNull();
  });
});

describe("events", () => {
  it("never stops the caller when the write fails", async () => {
    h.db.failNext("membership_events", "insert");
    await expect(
      insertMembershipEvent(h.db.client, { userId: "u", kind: "note", title: "x" }),
    ).resolves.toBeUndefined();
  });
});

describe("checkMembershipReopen", () => {
  const product = {
    id: "p",
    family: "beacon-plus",
    membership_plan: "monthly",
    price_cents: 799,
    features: [],
    placements: [],
    is_active: true,
  };

  async function placed(amount: number, status = "unpaid") {
    h.db = fakeDb({ ...started, products: [product] });
    const drafted = await draftMembership(h.db.client, {
      userId: "u",
      plan: "monthly",
      reviewAddOn: null,
      coupon: null,
      settings,
      now: new Date(),
    });
    if (!drafted.ok) throw new Error(drafted.message);
    const context = membershipContext(drafted.draft, {
      plan: "monthly",
      autoRenew: true,
      coupon: null,
      settings,
    });
    const order = {
      payment_status: status,
      amount_cents: amount,
      product_id: "p",
      coupon_id: null,
      created_at: new Date().toISOString(),
    } as unknown as Order;
    return checkMembershipReopen(h.db.client, order, context, "u");
  }

  it("allows the quoted price and refuses any other", async () => {
    expect(await placed(799)).toEqual({ ok: true, rewrite: null });
    expect(await placed(700)).toMatchObject({
      ok: false,
      message: expect.stringContaining("Start again from the Beacon Plus page."),
    });
  });

  it("hands back the new quote for an expired order", async () => {
    expect(await placed(799, "expired")).toMatchObject({
      ok: true,
      rewrite: {
        listCents: 799,
        discountCents: 0,
        context: { kind: "membership", plan: "monthly", autoRenew: true },
      },
    });
  });

  it("still refuses an expired order whose price moved", async () => {
    expect(await placed(700, "expired")).toMatchObject({ ok: false });
  });
});
