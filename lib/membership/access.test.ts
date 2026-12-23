/** The access question, the reads under it, the event write and the reopen check. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Order } from "@/lib/commerce/types";
import { bustMemo } from "@/lib/memo-ttl";
import { getMembershipAccess, hasFeatureAccess } from "./access";
import { draftMembership, membershipContext } from "./checkout";
import { DEFAULT_MEMBERSHIP_SETTINGS as settings } from "./default-settings";
import { insertMembershipEvent } from "./events";
import { membershipReopenRefusal } from "./reopen";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "./settings";
import { loadPeriodPayments, loadPeriods, readBasicReviewPriceCents } from "./store";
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
    h.db.tables.orders = [{ id: "o", amount_cents: 799, refunded_cents: 100 }];
    const periods = await loadPeriods(h.db.client, "u");
    expect(await loadPeriodPayments(h.db.client, periods)).toEqual({ per: 699 });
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

describe("membershipReopenRefusal", () => {
  const product = {
    id: "p",
    family: "beacon-plus",
    membership_plan: "monthly",
    price_cents: 799,
    features: [],
    placements: [],
    is_active: true,
  };

  async function placed(amount: number) {
    h.db = fakeDb({ ...started, products: [product] });
    const drafted = await draftMembership(h.db.client, {
      userId: "u",
      plan: "monthly",
      includeReviewAddOn: false,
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
      payment_status: "unpaid",
      amount_cents: amount,
      product_id: "p",
      coupon_id: null,
      created_at: new Date().toISOString(),
    } as unknown as Order;
    return membershipReopenRefusal(h.db.client, order, context, "u");
  }

  it("allows the quoted price and refuses any other", async () => {
    expect(await placed(799)).toBeNull();
    expect(await placed(700)).toContain("Start again from the Beacon Plus page.");
  });
});
