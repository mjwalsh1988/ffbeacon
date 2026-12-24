/** The access question, the reads under it, the event write and the reopen check. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Order } from "@/lib/commerce/types";
import { bustMemo } from "@/lib/memo-ttl";
import { getMembershipAccess, hasFeatureAccess } from "./access";
import { loadAdReader } from "./ad-state";
import { draftMembership, membershipContext, membershipPreview } from "./checkout";
import { DEFAULT_MEMBERSHIP_SETTINGS as settings } from "./default-settings";
import { insertMembershipEvent } from "./events";
import { consentSentence } from "./consent";
import { checkMembershipReopen } from "./reopen";
import { loadMembershipSettingsStrict, MEMBERSHIP_SETTINGS_MEMO_KEY } from "./settings";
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
    h.db.failNext("membership_periods", "select");
    expect(await getMembershipAccess()).toMatchObject({ isMember: false, checkFailed: true });
    expect(await getMembershipAccess()).not.toHaveProperty("checkFailed");
    h.db = fakeDb(started);
    expect(await getMembershipAccess()).not.toHaveProperty("checkFailed");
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
    // One answer for every page: a member in the grace days is a member.
    expect(await getMembershipAccess()).toMatchObject({ isMember: true, activePeriod: null });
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
    // Once for the renewal still being charged, once for the grace days.
    h.db.failNext("membership_subscriptions", "select");
    h.db.failNext("membership_subscriptions", "select");
    expect(await hasFeatureAccess("game-plan")).toBe(false);
    h.db.failNext("membership_subscriptions", "select");
    h.db.failNext("membership_subscriptions", "select");
    expect(await getMembershipAccess()).toMatchObject({ isMember: false, checkFailed: true });
    // One failed read does not undo the other's yes.
    h.db.failNext("membership_subscriptions", "select");
    expect(await getMembershipAccess()).toMatchObject({ isMember: true });
  });

  it("keeps a member in between the renewal date and its payment", async () => {
    const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
    const sub = {
      id: "s",
      user_id: "u",
      plan: "monthly",
      status: "active",
      cancel_at_period_end: false,
      origin_order_id: "o",
      // Stripe has already moved this to the next period.
      current_period_end: ago(-700),
    };
    const seed = (hours: number, patch: object = {}, period: object = {}) =>
      fakeDb({
        ...started,
        membership_periods: [{ ...live, subscription_id: "s", ends_at: ago(hours), ...period }],
        membership_subscriptions: [{ ...sub, ...patch }],
      });

    h.db = seed(1);
    expect(await hasFeatureAccess("game-plan")).toBe(true);
    expect(await getMembershipAccess()).toMatchObject({ isMember: true, activePeriod: null });
    expect(await loadAdReader()).toBe("member");

    for (const ended of [
      seed(25),
      seed(1, { cancel_at_period_end: true }),
      seed(1, { status: "canceled" }),
      seed(1, { user_id: "someone-else" }),
      seed(1, {}, { revoked_at: ago(2) }),
      seed(1, {}, { subscription_id: null, order_id: "another" }),
    ]) {
      h.db = ended;
      expect(await hasFeatureAccess("game-plan")).toBe(false);
      expect(await loadAdReader()).toBe("sell");
    }

    h.db = seed(1);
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

  describe("a review bought as an add-on", () => {
    const net = async (order: Record<string, unknown>, context: Record<string, unknown>) => {
      h.db.tables.orders = [
        { id: "o", refunded_cents: 0, paid_at: null, ...order, context: { kind: "membership", ...context } },
      ];
      return (await loadPeriodPayments(h.db.client, await loadPeriods(h.db.client, "u"))).per.netPaidCents;
    };

    it("credits nothing of a membership that was free by coupon", async () => {
      const free = { freeByCoupon: true, listCents: 4499, reviewAddOnCents: 2700 };
      expect(await net({ amount_cents: 2700 }, free)).toBe(0);
      expect(await net({ amount_cents: 1700 }, { ...free, creditCents: 1000 })).toBe(0);
    });

    it("takes the added back Basic Review off a reduced pass", async () => {
      const pass = { listCents: 4499, seasonReductionCents: 1500, reviewAddOnCents: 995 };
      expect(await net({ amount_cents: 3994 }, pass)).toBe(2999);
      // Half off: half of each part was paid.
      expect(await net({ amount_cents: 1997 }, pass)).toBe(1499);
    });
  });

  it("counts a period once when an order was credited for it and left it running", async () => {
    h.db.tables.membership_periods = [
      { ...live, id: "month", order_id: "a" },
      { ...live, id: "pass", order_id: "b" },
    ];
    const order = (id: string, over: object) => ({
      id,
      amount_cents: 1000,
      refunded_cents: 0,
      paid_at: null,
      payment_status: "paid",
      context: { kind: "membership" },
      ...over,
    });
    const crediting = { context: { kind: "membership", creditCents: 200, replacesPeriodIds: ["month"] } };
    const read = async () => loadPeriodPayments(h.db.client, await loadPeriods(h.db.client, "u"));
    h.db.tables.orders = [order("a", {}), order("b", crediting)];
    expect(await read()).toMatchObject({ month: { netPaidCents: 0 }, pass: { netPaidCents: 1200 } });
    h.db.tables.orders = [order("a", {}), order("b", { ...crediting, payment_status: "refunded" })];
    expect(await read()).toMatchObject({ month: { netPaidCents: 1000 } });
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

  async function placed(
    amount: number,
    status = "unpaid",
    ageHours = 0,
    quotedHoursAgo?: number,
    agreed?: string,
  ) {
    h.db = fakeDb({ ...started, products: [product] });
    // The stored settings, which the check reads: they date the renewal.
    const settings = await loadMembershipSettingsStrict(h.db.client);
    const drafted = await draftMembership(h.db.client, {
      userId: "u",
      plan: "monthly",
      reviewAddOn: null,
      coupon: null,
      settings,
      now: new Date(),
    });
    if (!drafted.ok) throw new Error(drafted.message);
    const terms = { plan: "monthly" as const, coupon: null, settings };
    const sentence = consentSentence("monthly", membershipPreview(drafted.draft, terms))!;
    const context = membershipContext(drafted.draft, {
      ...terms,
      autoRenew: true,
      renewalConsent: { at: new Date().toISOString(), sentence: agreed ?? sentence },
    });
    const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
    if (quotedHoursAgo !== undefined) context.quotedAt = ago(quotedHoursAgo);
    const order = {
      payment_status: status,
      amount_cents: amount,
      product_id: "p",
      coupon_id: null,
      created_at: ago(ageHours),
      context,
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

  it("prices an open order again once it is a day old", async () => {
    expect(await placed(799, "unpaid", 23)).toEqual({ ok: true, rewrite: null });
    expect(await placed(799, "unpaid", 25)).toMatchObject({
      ok: true,
      rewrite: { context: { quotedAt: expect.any(String) } },
    });
    expect(await placed(700, "unpaid", 25)).toMatchObject({ ok: false });
    // The day runs from the last time it was priced.
    expect(await placed(799, "unpaid", 100, 2)).toEqual({ ok: true, rewrite: null });
  });

  it("refuses an expired order whose renewal terms are not the ones agreed to", async () => {
    const old = "I agree to an earlier date.";
    expect(await placed(799, "expired", 0, undefined, old)).toMatchObject({
      ok: false,
      message: expect.stringContaining("The renewal terms have changed"),
    });
    // One still inside its window is paid on the terms it was placed with.
    expect(await placed(799, "unpaid", 0, undefined, old)).toEqual({ ok: true, rewrite: null });
  });

  it("asks again about monthly when an expired season order never chose, or its dates moved", async () => {
    const day = 86_400_000;
    const at = (days: number) => new Date(Date.now() + days * day).toISOString();
    // The next season is always more than two weeks off with this opening date.
    const opens = at(400).slice(0, 10);
    const seasonal = { ...product, id: "ps", membership_plan: "season", price_cents: 4499 };
    h.db = fakeDb({
      membership_settings: [
        { id: "global", settings: { programStartsOn: opens, sales: { enabled: true } } },
      ],
      products: [seasonal],
      membership_subscriptions: [
        {
          id: "s",
          user_id: "u",
          plan: "monthly",
          status: "active",
          cancel_at_period_end: false,
          current_period_end: at(5),
          renewal_amount_cents: 799,
        },
      ],
    });
    const strict = await loadMembershipSettingsStrict(h.db.client);
    const drafted = await draftMembership(h.db.client, {
      userId: "u",
      plan: "season",
      reviewAddOn: null,
      coupon: null,
      settings: strict,
      now: new Date(),
    });
    if (!drafted.ok) throw new Error(drafted.message);
    const { draft } = drafted;
    const ask = (monthlyChoice: "until-season" | null, stopsAt?: string) => {
      const context = membershipContext(draft, {
        plan: "season",
        autoRenew: false,
        coupon: null,
        settings: strict,
        monthlyChoice,
      });
      if (stopsAt && context.monthlyEnding) context.monthlyEnding.stopsAt = stopsAt;
      const order = {
        payment_status: "expired",
        amount_cents: draft.quote.amountCents,
        product_id: "ps",
        coupon_id: null,
        created_at: at(-1),
        context,
      } as unknown as Order;
      return checkMembershipReopen(h.db.client, order, context, "u");
    };
    const refused = { ok: false, message: expect.stringContaining("Your monthly renewal has changed") };
    expect(await ask(null)).toMatchObject(refused);
    expect(await ask("until-season", at(1))).toMatchObject(refused);
    expect(await ask("until-season")).toMatchObject({
      ok: true,
      rewrite: { context: { monthlyEnding: { choice: "until-season" } } },
    });
  });

  it("still refuses an expired order whose price moved", async () => {
    expect(await placed(700, "expired")).toMatchObject({ ok: false });
  });
});
