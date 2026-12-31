/**
 * An included review's code is refused while a Beacon Plus order that credits its
 * pass can still be paid, on a new review and on one that is reopened.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("@/lib/membership/test-db").fakeDb>,
  order: null as unknown,
  create: vi.fn(),
  stripe: vi.fn(),
  expire: vi.fn(async () => true),
  claims: [] as string[],
  allowed: true,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u", email: null } } }) },
  }),
  createAdminClient: () => h.db.client,
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => null }));
vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: async ({ bucket }: { bucket: string }) => {
    h.claims.push(bucket);
    return h.allowed;
  },
}));
vi.mock("@/lib/stripe/client", () => ({ stripeConfigured: () => true, stripeMode: () => "same" }));
vi.mock("@/lib/commerce/context", () => ({
  buildTradeReviewContext: async () => ({ kind: "trade-review" }),
}));
vi.mock("@/lib/commerce/order-snapshot", () => ({
  saveOrderBlueprintView: vi.fn(),
  saveOrderChoices: vi.fn(),
}));
vi.mock("@/lib/commerce/stripe", () => ({
  startStripeCheckout: h.stripe,
  closeOpenSession: async () => "proceed",
}));
vi.mock("@/lib/commerce/orders", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/orders")>()),
  countOpenOrders: async () => 0,
  findOpenDuplicate: async () => null,
  countUnpaidReviews: async () => ({ total: 0, reported: 0 }),
  readOrder: async () => h.order,
  readOrderStrict: async () => h.order,
  createOrderResult: h.create,
  markPaidIfWon: async () => ({ won: true, followUp: async () => {} }),
}));
vi.mock("@/lib/commerce/reconcile", () => ({ expireStripeOrder: h.expire, reconcileStripeOrder: vi.fn() }));
vi.mock("@/lib/commerce/products", () => ({
  loadActiveProducts: async () => [
    { id: "basic", slug: "review", intake_form: "trade-review", family: "review", price_cents: 700 },
  ],
  snapshotProduct: vi.fn(),
}));
vi.mock("@/lib/commerce/settings", async () => {
  const { DEFAULT_COMMERCE_SETTINGS } = await import("@/lib/commerce/default-settings");
  const settings = structuredClone(DEFAULT_COMMERCE_SETTINGS);
  settings.storefront.enabled = true;
  settings.coupons.enabled = true;
  settings.payments.stripe = true;
  return { loadCommerceSettings: async () => settings };
});
vi.mock("@/lib/commerce/intake", () => ({
  createOrderInputSchema: { safeParse: (raw: unknown) => ({ success: true, data: raw }) },
  intakeSchema: { safeParse: vi.fn() },
}));

import {
  createOrderAction,
  previewCouponAction,
  startStripeCheckoutAction,
  switchPaymentMethodAction,
} from "./commerce";

const REVIEW_ID = "11111111-1111-1111-1111-111111111111";
const CODE = "PLUSAAAAAAAAAA";
const FINISH = "Finish or cancel your Beacon Plus order first.";
const NOT_CHECKED = expect.stringContaining("We could not check your Beacon Plus orders");

type Row = Record<string, unknown>;

function seed(input: { yearly?: Row | null; pass?: Row; coupon?: Row } = {}) {
  const yearly = {
    id: "yearly-order",
    user_id: "u",
    payment_status: "unpaid",
    context: { kind: "membership", creditCents: 4499, replacesPeriodIds: ["pass"] },
    ...input.yearly,
  };
  h.db = fakeDb({
    orders: [
      {
        id: "pass-order",
        user_id: "u",
        payment_status: "paid",
        context: { kind: "membership", plan: "season", includedReview: "basic", ...input.pass },
      },
      ...(input.yearly === null ? [] : [yearly]),
    ],
    membership_periods: [{ id: "pass", user_id: "u", plan: "season", order_id: "pass-order" }],
    coupons: [
      {
        id: "code",
        code: CODE,
        kind: "percent",
        percent_off: 100,
        product_id: "basic",
        max_redemptions: 1,
        max_redemptions_per_user: 1,
        locked_user_id: "u",
        source_order_id: "pass-order",
        is_active: true,
        ...input.coupon,
      },
    ],
  });
}

const order = () =>
  createOrderAction({
    kind: "trade-review",
    shareId: "s",
    productSlug: "review",
    paymentMethod: "none",
    couponCode: CODE,
    expectedCents: 0,
    intake: { notes: "" },
  });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.create.mockReset().mockResolvedValue({ ok: true, order: { id: "new" } });
  h.stripe.mockReset().mockResolvedValue({ kind: "redirect", url: "https://checkout.stripe.com/x" });
  h.claims = [];
  h.allowed = true;
  h.order = {
    id: REVIEW_ID,
    user_id: "u",
    product_id: "basic",
    payment_method: "stripe",
    payment_status: "expired",
    coupon_code: CODE,
    list_price_cents: 700,
    discount_cents: 700,
    context: { kind: "trade-review" },
  };
  seed();
});

describe("using the code on a new review", () => {
  it.each(["unpaid", "awaiting_confirmation"])("is refused while yearly is %s", async (status) => {
    seed({ yearly: { payment_status: status } });
    expect(await order()).toEqual({ ok: false, code: "refused", message: FINISH });
    expect(h.create).not.toHaveBeenCalled();
    expect(await previewCouponAction("review", CODE)).toEqual({ ok: false, message: FINISH });
  });

  it.each([
    ["there is no such order", { yearly: null }],
    ["that order is canceled", { yearly: { payment_status: "cancelled" } }],
    ["it belongs to someone else", { yearly: { user_id: "other" } }],
    ["it replaces another period", { yearly: { context: { kind: "membership", replacesPeriodIds: ["x"] } } }],
    ["the review was bought as an add-on", { pass: { reviewAddOnCents: 700 } }],
    ["the code came from no membership", { coupon: { source_order_id: null } }],
  ])("goes through when %s", async (_name, input) => {
    seed(input);
    expect(await order()).toMatchObject({ ok: true });
  });

  it("says a failed read is a failed read", async () => {
    // The two counts the coupon check makes come first, then this check's read.
    for (const [table, skip] of [["orders", 2], ["membership_periods", 0]] as const) {
      seed();
      const client = h.db.client as unknown as { from: (t: string) => unknown };
      const from = client.from;
      let seen = 0;
      client.from = (t) => {
        if (t === table && (seen += 1) === skip + 1) h.db.failNext(table, "select");
        return from(t);
      };
      expect(await order()).toEqual({ ok: false, code: "refused", message: NOT_CHECKED });
      expect(h.create).not.toHaveBeenCalled();
    }
  });

  it("claims the rate limit before it reads anything", async () => {
    h.allowed = false;
    await order();
    expect(h.claims).toEqual(["order-coupon-preview"]);
    expect(h.db.log).toEqual([]);
  });
});

describe("reopening an expired review that used the code", () => {
  it("is refused while yearly can be paid", async () => {
    expect(await startStripeCheckoutAction(REVIEW_ID)).toEqual({ ok: false, message: FINISH });
    expect(h.stripe).not.toHaveBeenCalled();
  });

  it("is not refused for it once yearly is canceled", async () => {
    seed({ yearly: { payment_status: "cancelled" } });
    h.order = { ...(h.order as Row), created_at: new Date().toISOString() };
    expect(await startStripeCheckoutAction(REVIEW_ID)).toMatchObject({ ok: true });
  });
});

describe("the price of an expired review order when it is reopened", () => {
  const CHANGED =
    "The price of this order has changed. Start a new order from the trade calculator.";
  const reopen = (over: Row) => {
    seed({ yearly: null });
    h.order = { ...(h.order as Row), created_at: new Date().toISOString(), ...over };
  };
  const paths = [
    ["card", () => startStripeCheckoutAction(REVIEW_ID)],
    ["PayPal", () => switchPaymentMethodAction(REVIEW_ID, "paypal")],
  ] as const;

  it.each(paths)("refuses a list price that has moved, by %s", async (_name, act) => {
    for (const was of [600, 800]) {
      reopen({ coupon_code: null, list_price_cents: was, discount_cents: 0 });
      expect(await act()).toEqual({ ok: false, message: CHANGED });
    }
    expect(h.stripe).not.toHaveBeenCalled();
  });

  it.each(paths)("refuses a discount that has moved, by %s", async (_name, act) => {
    reopen({ discount_cents: 350 });
    expect(await act()).toEqual({ ok: false, message: CHANGED });
    expect(h.stripe).not.toHaveBeenCalled();
  });

  it.each(paths)("closes an unpaid order past its time and refuses a moved price, by %s", async (_name, act) => {
    h.expire.mockClear();
    reopen({
      payment_status: "unpaid",
      expires_at: new Date(Date.now() - 1000).toISOString(),
      coupon_code: null,
      list_price_cents: 600,
      discount_cents: 0,
    });
    expect(await act()).toEqual({ ok: false, message: CHANGED });
    expect(h.expire).toHaveBeenCalledTimes(1);
    expect(h.stripe).not.toHaveBeenCalled();
  });

  it("opens the payment page when neither has moved", async () => {
    reopen({ coupon_code: null, discount_cents: 0 });
    expect(await startStripeCheckoutAction(REVIEW_ID)).toMatchObject({ ok: true });
    expect(h.stripe).toHaveBeenCalled();
  });
});

describe("the 24 hour limit on an unpaid review order", () => {
  const HOUR = 60 * 60 * 1000;
  const OVER_SENTENCE = expect.stringMatching(
    /^This order is more than 24 hours old, so it can no longer be paid\. Start a new order from .+\.$/,
  );
  const placed = (hoursAgo: number, over: Row = {}) => {
    h.expire.mockReset().mockResolvedValue(true);
    h.order = {
      ...(h.order as Row),
      payment_status: "unpaid",
      coupon_code: null,
      expires_at: new Date(Date.now() + HOUR).toISOString(),
      created_at: new Date(Date.now() - hoursAgo * HOUR).toISOString(),
      ...over,
    };
  };

  it("reopens the payment page inside it", async () => {
    placed(23.9);
    expect(await startStripeCheckoutAction(REVIEW_ID)).toMatchObject({ ok: true });
    expect(h.expire).not.toHaveBeenCalled();
    expect(h.stripe).toHaveBeenCalled();
  });

  it.each(["unpaid", "expired"])("refuses an %s order past it, by card or by a switch", async (status) => {
    for (const act of [
      () => startStripeCheckoutAction(REVIEW_ID),
      () => switchPaymentMethodAction(REVIEW_ID, "paypal"),
    ]) {
      placed(24.1, { payment_status: status });
      expect(await act()).toEqual({ ok: false, message: OVER_SENTENCE });
      // An unpaid one is closed first, which frees its use of the code.
      expect(h.expire).toHaveBeenCalledTimes(status === "unpaid" ? 1 : 0);
    }
    expect(h.stripe).not.toHaveBeenCalled();
  });

  it("checks the code again on the new order, and refuses an expired one", async () => {
    seed({ yearly: null, coupon: { expires_at: "2020-01-02T04:59:59.999Z" } });
    expect(await order()).toEqual({ ok: false, code: "refused", message: "That code has expired." });
    expect(h.create).not.toHaveBeenCalled();
  });
});
