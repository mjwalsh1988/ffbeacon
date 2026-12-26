/**
 * The membership checkout: the refusals in order, the three endings, and the
 * store reads underneath. The database is in memory; Stripe, email and the paid
 * transition are stubs.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { MEMBERSHIP_SETTINGS_MEMO_KEY } from "@/lib/membership/settings";
import { fakeDb } from "@/lib/membership/test-db";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("@/lib/membership/test-db").fakeDb>,
  user: { id: "u", email: "u@example.com" } as { id: string; email: string } | null,
  suspended: null as string | null,
  isAdmin: false,
  settings: null as unknown,
  createOrder: vi.fn(),
  markPaid: vi.fn(),
  email: vi.fn(),
  notify: vi.fn(),
  stripe: vi.fn(),
  claim: vi.fn(),
  mode: "unknown",
}));

vi.mock("next/server", () => ({ after: (work: () => unknown) => void work() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.user } }) } }),
  createAdminClient: () => h.db.client,
}));
vi.mock("@/lib/admin-auth", () => ({ getIsAdmin: async () => h.isAdmin }));
vi.mock("@/lib/account-tracking/reader-access", () => ({
  suspendedRefusal: async () => h.suspended,
}));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: h.claim }));
vi.mock("@/lib/stripe/client", () => ({ stripeConfigured: () => true, stripeMode: () => h.mode }));
vi.mock("@/lib/commerce/settings", () => ({ loadCommerceSettings: async () => h.settings }));
vi.mock("@/lib/commerce/stripe", () => ({ startStripeCheckout: h.stripe }));
vi.mock("@/lib/commerce/notify", () => ({ notifyOrderPlaced: h.notify }));
vi.mock("@/lib/commerce/orders", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/orders")>()),
  createOrderResult: h.createOrder,
  markPaidIfWon: h.markPaid,
  emailCustomer: h.email,
  insertEvent: vi.fn(),
}));

import { DEFAULT_COMMERCE_SETTINGS } from "@/lib/commerce/default-settings";
import { createMembershipOrderAction, previewMembershipQuoteAction } from "./membership";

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

const INPUT = {
  plan: "monthly",
  paymentMethod: "stripe",
  couponCode: "",
  reviewAddOn: null as "basic" | "premium" | null,
  expectedCents: 799,
  monthlyChoice: null as "month-end" | "until-season" | null,
  renewalConsent: null as string | null,
};

const REVIEWS = [
  { id: "r1", slug: "team-review-basic", price_cents: 1000, is_active: true },
  { id: "r2", slug: "team-review-premium", price_cents: 3000, is_active: true },
];

const coupon = (over: Record<string, unknown> = {}) => ({
  id: "c",
  code: "HALF",
  kind: "percent",
  percent_off: 100,
  is_active: true,
  product_id: null,
  product_family: null,
  starts_at: null,
  expires_at: null,
  max_redemptions: null,
  max_redemptions_per_user: 1,
  locked_user_id: null,
  applies_to: "first",
  ...over,
});

function seed(extra: Record<string, Record<string, unknown>[]> = {}, salesOn = true) {
  h.db = fakeDb({
    membership_settings: [{ id: "global", settings: { sales: { enabled: salesOn } } }],
    products: [PLAN],
    orders: [],
    membership_periods: [],
    membership_subscriptions: [],
    coupons: [],
    ...extra,
  });
}

/** The sentence the page shows for the default purchase, dated from the fixed clock. */
const AGREED =
  "I agree that $7.99 will be charged to my payment method on May 10, 2027 and every month after that until I cancel.";

const run = (over: Partial<typeof INPUT> = {}) =>
  createMembershipOrderAction({ ...INPUT, renewalConsent: AGREED, ...over });

afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-04-10T16:00:00Z"));
  bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.user = { id: "u", email: "u@example.com" };
  h.suspended = null;
  h.isAdmin = false;
  h.settings = structuredClone(DEFAULT_COMMERCE_SETTINGS);
  h.claim.mockResolvedValue(true);
  h.createOrder.mockImplementation(async (_admin, args) => ({
    ok: true,
    order: { id: "new", ...args },
  }));
  h.markPaid.mockResolvedValue({ won: true, followUp: async () => {} });
  h.stripe.mockResolvedValue({ kind: "redirect", url: "https://checkout.stripe.com/x" });
  seed();
});

describe("createMembershipOrderAction refusals", () => {
  it("asks a signed out reader to sign in", async () => {
    h.user = null;
    expect(await run()).toMatchObject({ code: "signin", next: "/login?next=%2Fplus" });
  });

  it("refuses a suspended account", async () => {
    h.suspended = "Suspended.";
    expect(await run()).toMatchObject({ code: "refused", message: "Suspended." });
  });

  it("refuses while sales are off, except for the admin", async () => {
    seed({}, false);
    expect(await run()).toMatchObject({ message: "Beacon Plus is not on sale yet." });
    h.isAdmin = true;
    expect(await run()).toMatchObject({ ok: true });
  });

  it("refuses a switched off method", async () => {
    (h.settings as typeof DEFAULT_COMMERCE_SETTINGS).payments.venmo = false;
    expect(await run({ paymentMethod: "venmo" })).toMatchObject({ code: "refused" });
    expect(h.createOrder).not.toHaveBeenCalled();
  });

  it("refuses a stale price", async () => {
    expect(await run({ expectedCents: 1 })).toMatchObject({ code: "stale" });
    expect(h.createOrder).not.toHaveBeenCalled();
  });

  it("claims a slot before anything is read to price the order, and after the free checks", async () => {
    h.claim.mockResolvedValue(false);
    expect(await run()).toMatchObject({ message: expect.stringContaining("a lot of orders") });
    const read = new Set(h.db.log.map((entry) => entry.table));
    for (const table of ["products", "orders", "membership_periods"]) {
      expect(read.has(table)).toBe(false);
    }
    h.claim.mockClear();
    await createMembershipOrderAction({ plan: "gold" });
    h.suspended = "Suspended.";
    await run();
    expect(h.claim).not.toHaveBeenCalled();
  });

  const openOrder = {
    id: "open",
    user_id: "u",
    context: { kind: "membership", plan: "monthly" },
    payment_status: "unpaid",
    payment_method: "stripe",
    coupon_code: null,
    amount_cents: 799,
  };

  it("sends a second purchase to the open order", async () => {
    seed({ orders: [openOrder] });
    expect(await run()).toEqual({ ok: true, redirect: "/my-beacon/orders/open" });
    expect(h.createOrder).not.toHaveBeenCalled();
  });

  it.each([
    ["method", { paymentMethod: "paypal" }],
    ["code", { couponCode: "HALF" }],
    ["total", { expectedCents: 400 }],
  ])("marks the open order when the %s is not on it", async (_name, over) => {
    seed({ orders: [openOrder] });
    expect(await run(over)).toEqual({ ok: true, redirect: "/my-beacon/orders/open?existing=1" });
    expect(h.createOrder).not.toHaveBeenCalled();
  });

  it("marks the open order when it is for another plan", async () => {
    seed({ orders: [{ ...openOrder, context: { kind: "membership", plan: "yearly" } }] });
    expect(await run()).toEqual({ ok: true, redirect: "/my-beacon/orders/open?existing=1" });
  });

  it("does not take a renewal still being recorded for an open order", async () => {
    seed({
      orders: [
        {
          id: "renewal",
          user_id: "u",
          context: { kind: "membership", renewal: true },
          payment_status: "unpaid",
          stripe_invoice_id: "in_1",
        },
      ],
    });
    expect(await run()).toEqual({ ok: true, redirect: "https://checkout.stripe.com/x" });
  });

  it("refuses a code locked to another account, and allows the owner", async () => {
    seed({ coupons: [coupon({ locked_user_id: "someone-else" })] });
    const input = { couponCode: "HALF", paymentMethod: "none", expectedCents: 0 };
    expect(await run(input)).toMatchObject({ message: "That code is not valid." });
    seed({ coupons: [coupon({ locked_user_id: "u" })] });
    expect(await run(input)).toMatchObject({ ok: true });
  });

  it("shows the sentence the database refused with", async () => {
    h.createOrder.mockResolvedValue({ ok: false, reason: "coupon", message: "That code has been used up." });
    expect(await run()).toMatchObject({ message: "That code has been used up." });
  });

  it("is not stopped by review capacity or a closed review store", async () => {
    const settings = h.settings as typeof DEFAULT_COMMERCE_SETTINGS;
    settings.storefront = { ...settings.storefront, enabled: false, fullyBooked: true };
    expect(await run()).toMatchObject({ ok: true });
  });
});

describe("createMembershipOrderAction endings", () => {
  it("opens Stripe with a renewing context", async () => {
    expect(await run()).toEqual({ ok: true, redirect: "https://checkout.stripe.com/x" });
    const args = h.createOrder.mock.calls[0][1];
    expect(args.context).toMatchObject({ kind: "membership", autoRenew: true, renewalCents: 799 });
    expect(args.intake).toEqual({ kind: "membership", contact: "email" });
    expect(args.expiresAt).not.toBeNull();
  });

  it("waits for a manual payment, with no renewal", async () => {
    await run({ paymentMethod: "paypal" });
    const args = h.createOrder.mock.calls[0][1];
    expect(args).toMatchObject({ paymentStatus: "awaiting_confirmation" });
    expect(args.context).toMatchObject({ autoRenew: false, renewsAt: null });
    expect(h.email).toHaveBeenCalledWith(h.db.client, expect.anything(), "E2");
    expect(h.stripe).not.toHaveBeenCalled();
  });

  it("marks a zero total paid", async () => {
    seed({ coupons: [coupon()] });
    await run({ couponCode: "HALF", paymentMethod: "none", expectedCents: 0 });
    expect(h.markPaid.mock.calls[0][3]).toMatchObject({ paidVia: "coupon" });
    expect(h.createOrder.mock.calls[0][1]).toMatchObject({ paymentMethod: "complimentary" });
    expect(h.createOrder.mock.calls[0][1].context).toMatchObject({
      freeByCoupon: true,
      includedReview: null,
    });
  });

  it.each([
    ["a live key", "same", true],
    ["a test key", "other", false],
    ["no key", "unknown", null],
  ])("marks a free membership real or test by the key in use: %s", async (_key, mode, livemode) => {
    h.mode = mode;
    seed({ coupons: [coupon()] });
    await run({ couponCode: "HALF", paymentMethod: "none", expectedCents: 0 });
    expect(h.markPaid.mock.calls[0][3]).toMatchObject({ livemode });
  });

  it("charges a free membership's add-on at its discounted price", async () => {
    seed({ products: [PLAN, ...REVIEWS], coupons: [coupon()] });
    await run({ couponCode: "HALF", reviewAddOn: "premium", expectedCents: 2700 });
    const args = h.createOrder.mock.calls[0][1];
    expect(args).toMatchObject({ amountCents: 2700, listPriceCents: 3499, discountCents: 799 });
    expect(args.context).toMatchObject({
      includedReview: "premium",
      reviewAddOnKind: "premium",
      reviewAddOnCents: 2700,
    });
  });

  it.each([
    [{ data: null, won: false, error: "boom" }],
    [{ won: false }],
  ])("cancels a zero total it could not mark paid: %j", async (outcome) => {
    seed({ coupons: [coupon()] });
    h.createOrder.mockImplementation(async (_admin, args) => {
      h.db.tables.orders.push({ id: "new", payment_status: "unpaid" });
      return { ok: true, order: { id: "new", ...args } };
    });
    h.markPaid.mockResolvedValue({ ...outcome, followUp: async () => {} });
    const result = await run({ couponCode: "HALF", paymentMethod: "none", expectedCents: 0 });
    expect(result).toMatchObject({ ok: false, code: "refused" });
    expect(h.db.tables.orders[0]).toMatchObject({ payment_status: "cancelled" });
  });

  it("sends a request that lost the insert race to the order that won", async () => {
    h.createOrder.mockImplementation(async () => {
      h.db.tables.orders.push({
        id: "winner",
        user_id: "u",
        context: { kind: "membership" },
        payment_status: "unpaid",
      });
      return { ok: false, reason: "failed", message: "no" };
    });
    expect(await run()).toEqual({ ok: true, redirect: "/my-beacon/orders/winner" });
  });

  it("meters a typed code before looking it up", async () => {
    h.claim.mockImplementation(async ({ bucket }) => bucket !== "order-coupon-preview");
    seed({ coupons: [coupon()] });
    expect(await run({ couponCode: "NOPE", expectedCents: 1 })).toMatchObject({
      message: "That is a lot of tries. Give it a minute.",
    });
    expect(h.claim).toHaveBeenCalledWith(expect.objectContaining({ bucket: "order-coupon-preview" }));
    expect(h.db.log.some((entry) => entry.table === "coupons")).toBe(false);
  });
});

describe("previewMembershipQuoteAction", () => {
  it("offers each review on sale when the membership is free", async () => {
    seed({ products: [PLAN, REVIEWS[0]], coupons: [coupon()] });
    const preview = await previewMembershipQuoteAction("monthly", "HALF", "basic");
    expect(preview).toMatchObject({
      ok: true,
      freeByCoupon: true,
      amountCents: 900,
      addOnOffers: [{ kind: "basic", listCents: 1000, priceCents: 900 }],
    });
    expect(preview.ok && preview.lines).toContainEqual({
      label: "Basic Review code",
      value: "$9.00",
    });
  });

  it("returns the lines, and meters a typed code apart from a plain quote", async () => {
    const preview = await previewMembershipQuoteAction("monthly", "", null);
    expect(preview).toMatchObject({ ok: true, kind: "purchase", amountCents: 799 });
    expect(h.claim.mock.calls).toEqual([
      [{ bucket: "membership-quote-preview", max: 60, windowSeconds: 60 }],
    ]);
    seed({ coupons: [coupon()] });
    await previewMembershipQuoteAction("monthly", "HALF", null);
    expect(h.claim).toHaveBeenCalledWith(expect.objectContaining({ bucket: "order-coupon-preview" }));
  });

  it("refuses a loop of quotes, and settings it could not read", async () => {
    h.claim.mockResolvedValue(false);
    expect(await previewMembershipQuoteAction("monthly", "", null)).toMatchObject({
      message: expect.stringContaining("a lot of changes"),
    });
    expect(h.db.log.some((entry) => entry.table === "membership_periods")).toBe(false);
    h.claim.mockResolvedValue(true);
    bustMemo(MEMBERSHIP_SETTINGS_MEMO_KEY);
    h.db.failNext("membership_settings", "select");
    expect(await previewMembershipQuoteAction("monthly", "", null)).toMatchObject({ ok: false });
  });

  it("says why a purchase is not possible", async () => {
    seed({
      membership_subscriptions: [{ id: "s", user_id: "u", plan: "monthly", status: "active" }],
    });
    expect(await previewMembershipQuoteAction("monthly", "", null)).toMatchObject({ ok: false });
  });
});

describe("agreeing to the renewal", () => {
  // "stale", so a page that never showed the box reloads and shows it.
  it("refuses a renewing card without it", async () => {
    expect(await run({ renewalConsent: null })).toMatchObject({
      code: "stale",
      message: "Check the box to agree to the renewal.",
    });
    expect(h.createOrder).not.toHaveBeenCalled();
  });

  // A second year by card on top of a year paid by hand: the first renewal would
  // be 731 days away, further than Stripe accepts, so the order is one payment.
  describe("a card order that does not renew", () => {
    const yearly = { ...PLAN, id: "p-yearly", slug: "beacon-plus-yearly", membership_plan: "yearly", price_cents: 8999 };
    const held = () =>
      seed({
        products: [PLAN, yearly],
        membership_periods: [
          {
            id: "year",
            user_id: "u",
            plan: "yearly",
            season_year: null,
            starts_at: "2027-04-10T16:00:00.000Z",
            ends_at: "2028-04-10T16:00:00.000Z",
            order_id: null,
            source: "admin",
            revoked_at: null,
          },
        ],
      });
    const input = { plan: "yearly", expectedCents: 8999 };

    it("is placed with no agreement, as one payment", async () => {
      held();
      expect(await run({ ...input, renewalConsent: null })).toMatchObject({ ok: true });
      expect(h.createOrder.mock.calls[0][1].context).toMatchObject({
        autoRenew: false,
        renewsAt: null,
        renewalConsent: null,
      });
    });

    it("sends back a page that still showed a renewal", async () => {
      held();
      expect(await run({ ...input, renewalConsent: AGREED })).toMatchObject({ code: "stale" });
      expect(h.createOrder).not.toHaveBeenCalled();
    });
  });

  it("refuses a sentence that is not the server's own", async () => {
    const other = AGREED.replace("$7.99", "$0.01");
    expect(await run({ renewalConsent: other })).toMatchObject({ code: "stale" });
    expect(h.createOrder).not.toHaveBeenCalled();
  });

  it("keeps the sentence and the time on the order", async () => {
    await run();
    expect(h.createOrder.mock.calls[0][1].context.renewalConsent).toEqual({
      at: "2027-04-10T16:00:00.000Z",
      sentence: AGREED,
    });
  });

  it("asks for none when nothing renews, and stores nothing the browser sent", async () => {
    expect(await run({ paymentMethod: "venmo", renewalConsent: null })).toMatchObject({ ok: true });
    await run({ paymentMethod: "venmo", renewalConsent: "anything" });
    for (const [, args] of h.createOrder.mock.calls) expect(args.context.renewalConsent).toBeNull();
  });
});

describe("a season pass bought while monthly renews", () => {
  const season = {
    ...PLAN,
    id: "p-season",
    slug: "beacon-plus-season",
    membership_plan: "season",
    price_cents: 4499,
  };
  const input = { plan: "season", paymentMethod: "paypal", expectedCents: 4499, renewalConsent: null };
  const member = () =>
    seed({
      products: [PLAN, season],
      membership_subscriptions: [
        {
          id: "s",
          user_id: "u",
          plan: "monthly",
          status: "active",
          cancel_at_period_end: false,
          current_period_end: "2027-04-20T16:00:00Z",
          renewal_amount_cents: 799,
        },
      ],
    });

  it("is refused until the member picks", async () => {
    member();
    expect(await run(input)).toMatchObject({
      // The page may have been drawn before there was a choice, so it reloads.
      code: "stale",
      message: "Pick what happens to your monthly plan before you pay.",
    });
    expect(h.createOrder).not.toHaveBeenCalled();
  });

  it.each([
    ["month-end" as const, "s", null],
    ["until-season" as const, null, "2027-08-01T04:00:00.000Z"],
  ])("keeps %s on the order", async (monthlyChoice, replaces, stopsAt) => {
    member();
    expect(await run({ ...input, monthlyChoice })).toMatchObject({ ok: true });
    expect(h.createOrder.mock.calls[0][1].context).toMatchObject({
      replacesSubscriptionId: replaces,
      monthlyEnding: { choice: monthlyChoice, subscriptionId: "s", stopsAt },
    });
  });

  it("keeps words that are true while a payment by hand waits", async () => {
    member();
    await run({ ...input, monthlyChoice: "month-end" });
    const { text } = h.createOrder.mock.calls[0][1].context.monthlyEnding;
    expect(text).toContain("Monthly stops when we confirm your payment.");
    expect(text).toContain("April 20, 2027");
  });

  it("previews the days without access when monthly simply ends before the season", async () => {
    member();
    const ends = "2027-07-31T16:00:00.000Z";
    vi.setSystemTime(new Date("2027-07-10T16:00:00Z"));
    h.db.tables.membership_subscriptions[0].current_period_end = ends;
    h.db.tables.membership_periods.push({
      id: "m",
      user_id: "u",
      plan: "monthly",
      starts_at: "2027-06-30T16:00:00.000Z",
      ends_at: ends,
      order_id: null,
      revoked_at: null,
    });
    expect(await previewMembershipQuoteAction("season", "", null)).toMatchObject({
      ok: true,
      monthlySwitch: null,
      monthlyGapWords: "no access for the rest of July 31, 2027",
    });
  });

  it("ignores a choice when there is nothing to choose", async () => {
    await run({ monthlyChoice: "until-season" });
    expect(h.createOrder.mock.calls[0][1].context.monthlyEnding).toBeNull();
  });
});

describe("monthly bought while a coming season pass is held", () => {
  const STARTS = "2027-08-01T04:00:00.000Z";
  const holder = (now: string) => {
    seed({
      membership_periods: [
        {
          id: "pass",
          user_id: "u",
          plan: "season",
          season_year: 2027,
          starts_at: STARTS,
          ends_at: "2028-02-01T05:00:00.000Z",
          order_id: null,
          revoked_at: null,
        },
      ],
    });
    vi.setSystemTime(new Date(now));
  };
  const ordered = () => h.createOrder.mock.calls[0][1];
  const TERMS =
    "I agree that $7.99 will be charged to my payment method on each of these days: May 10, 2027 and June 10, 2027, and that a smaller amount will be charged to my payment method on July 10, 2027 for the days before the season. Monthly stops on August 1, 2027 and is not charged after that. My season pass starts on August 1, 2027.";

  it("stops at the season start, with a cheaper last part month, and keeps those terms", async () => {
    holder("2027-04-10T16:00:00Z");
    expect(await run({ renewalConsent: TERMS })).toMatchObject({ ok: true });
    const { context, amountCents } = ordered();
    expect(amountCents).toBe(799);
    expect(context).toMatchObject({
      autoRenew: true,
      renewsAt: "2027-05-10T16:00:00.000Z",
      renewalCents: 799,
      renewalConsent: { sentence: TERMS },
      seasonStop: { seasonStartsAt: STARTS, stopsAt: STARTS },
    });
    expect(context.seasonStop.charges).toEqual([
      { at: "2027-05-10T16:00:00.000Z", amountCents: 799, partial: false },
      { at: "2027-06-10T16:00:00.000Z", amountCents: 799, partial: false },
      { at: "2027-07-10T16:00:00.000Z", amountCents: 554, partial: true },
    ]);
  });

  it("refuses the ordinary sentence, which would renew until canceled", async () => {
    holder("2027-04-10T16:00:00Z");
    expect(await run()).toMatchObject({ code: "stale" });
    expect(h.createOrder).not.toHaveBeenCalled();
  });

  it("agrees to the same words while the last amount shrinks by the minute", async () => {
    holder("2027-04-10T20:30:00Z");
    expect(await run({ renewalConsent: TERMS })).toMatchObject({ ok: true });
    expect(ordered().context.seasonStop.charges[2].amountCents).toBeLessThan(554);
  });

  it("charges a first month that runs past the season start in full, and nothing after it", async () => {
    holder("2027-07-10T16:00:00Z");
    // No renewal, so there is nothing to agree to.
    expect(await run({ renewalConsent: null })).toMatchObject({ ok: true });
    expect(ordered()).toMatchObject({ amountCents: 799, paymentMethod: "stripe" });
    expect(ordered().context).toMatchObject({
      autoRenew: false,
      renewsAt: null,
      renewalCents: null,
      renewalConsent: null,
      windowEndsAt: "2027-08-10T16:00:00.000Z",
      seasonStop: { charges: [] },
    });
  });

  it("bills nothing after the first month when the days left cost under 50 cents", async () => {
    holder("2027-06-30T16:00:00Z");
    // The month ends July 30, and 1.5 days are about 39 cents.
    expect(await run({ renewalConsent: null })).toMatchObject({ ok: true });
    expect(ordered().context).toMatchObject({
      autoRenew: false,
      seasonStop: { charges: [], stopsAt: "2027-07-30T16:00:00.000Z" },
    });
    const preview = await previewMembershipQuoteAction("monthly", "", null);
    expect(preview.ok && preview.cardRenewalSentence).toContain("You have no access on July 31, 2027.");
  });

  it("drops an under-50-cents part month after full ones, and stops on that renewal date", async () => {
    holder("2027-05-31T16:00:00Z");
    await run({ renewalConsent: null });
    const preview = await previewMembershipQuoteAction("monthly", "", null);
    expect(preview).toMatchObject({
      seasonStop: {
        stopsAt: "2027-07-30T16:00:00.000Z",
        charges: [{ at: "2027-06-30T16:00:00.000Z", amountCents: 799, partial: false }],
      },
    });
  });

  it("stores no charges for a month paid by hand", async () => {
    holder("2027-04-10T16:00:00Z");
    await run({ paymentMethod: "paypal", renewalConsent: null });
    expect(ordered().context).toMatchObject({ autoRenew: false, seasonStop: { charges: [] } });
  });

  it("leaves an account with no pass as it was", async () => {
    await run();
    expect(ordered().context).toMatchObject({ autoRenew: true });
    expect(ordered().context).not.toHaveProperty("seasonStop");
  });
});

describe("while a payment dispute is open", () => {
  const disputed = (status = "open") =>
    seed({
      orders: [
        {
          id: "old",
          user_id: "u",
          context: { kind: "membership" },
          payment_status: "paid",
          dispute_status: status,
        },
      ],
    });

  it("refuses a plan paid by card, and creates no order", async () => {
    disputed();
    expect(await run()).toMatchObject({
      code: "refused",
      message: expect.stringContaining("while a payment dispute with your bank is open"),
    });
    expect(h.createOrder).not.toHaveBeenCalled();
  });

  it("names PayPal and Venmo only when they are on", async () => {
    const { payments } = h.settings as typeof DEFAULT_COMMERCE_SETTINGS;
    Object.assign(payments, { paypal: true, venmo: false });
    disputed();
    expect(await run()).toMatchObject({ message: expect.stringMatching(/You can pay with PayPal now\.$/) });
    payments.paypal = false;
    expect(await run()).toMatchObject({ message: expect.not.stringContaining("PayPal") });
  });

  it("says the read failed, and creates no order, when that cannot be checked", async () => {
    const from = h.db.client.from.bind(h.db.client);
    h.db.client.from = ((table: string) => {
      const query = from(table as "orders") as unknown as { eq: (c: string, v: unknown) => unknown };
      const { eq } = query;
      query.eq = (column, value) => {
        if (column === "dispute_status") throw new Error("down");
        return eq(column, value);
      };
      return query;
    }) as unknown as typeof h.db.client.from;
    const result = await run();
    expect(result).toMatchObject({ ok: false, code: "refused" });
    expect((result as { message: string }).message).not.toContain("dispute");
    expect(h.createOrder).not.toHaveBeenCalled();
  });

  it("allows it once the dispute is closed", async () => {
    disputed("won");
    expect(await run()).toMatchObject({ ok: true });
  });

  it("allows PayPal, which does not renew", async () => {
    disputed();
    expect(await run({ paymentMethod: "paypal" })).toMatchObject({ ok: true });
  });
});

describe("after a lost payment dispute", () => {
  const lost = (events: Record<string, unknown>[] = []) =>
    seed({
      orders: [
        {
          id: "old",
          user_id: "u",
          context: { kind: "membership" },
          payment_status: "paid",
          dispute_id: "dp_1",
          dispute_status: "lost",
        },
      ],
      membership_events: events,
    });

  it("refuses a plan paid by card in plain words, and creates no order", async () => {
    lost();
    expect(await run()).toMatchObject({
      code: "refused",
      message: expect.stringContaining("Beacon Plus card and bank purchases and renewals are off on this account."),
    });
    expect(h.createOrder).not.toHaveBeenCalled();
  });

  it("allows PayPal, and card once the admin has allowed it", async () => {
    lost();
    expect(await run({ paymentMethod: "paypal" })).toMatchObject({ ok: true });
    lost([{ user_id: "u", kind: "card_block_lifted", data: { disputes: ["dp_1"] } }]);
    expect(await run()).toMatchObject({ ok: true });
  });
});
