/**
 * No review is sold for a team that was chopped or has no players. The page is
 * not the gate; these actions are.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const spies = vi.hoisted(() => ({
  loadRosters: vi.fn(),
  resolveCoupon: vi.fn(),
  claim: vi.fn(async () => false),
  createOrder: vi.fn(),
  readOrder: vi.fn(),
  startStripe: vi.fn(),
  closeSession: vi.fn(),
  reconcile: vi.fn(),
}));

const LEAGUE = {
  id: "league-row",
  sleeper_league_id: "123",
  metadata: { settings: { type: 3 } },
};

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "user-1", email: null } } }) },
  }),
  createAdminClient: () => ({
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: LEAGUE, error: null }),
      };
      return query;
    },
  }),
}));
vi.mock("@/lib/power-pulse/load", () => ({ loadRosters: spies.loadRosters }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: spies.claim }));
vi.mock("@/lib/stripe/client", () => ({ stripeConfigured: () => true }));
vi.mock("@/lib/commerce/coupons", () => ({
  normalizeCode: (c: string) => c,
  resolveCoupon: spies.resolveCoupon,
}));
vi.mock("@/lib/commerce/orders", () => ({
  checkPrice: () => ({ ok: true, amountCents: 1000, complimentary: false }),
  countOpenOrders: async () => 0,
  countUnpaidReviews: async () => ({ total: 0, reported: 0 }),
  createOrder: spies.createOrder,
  emailCustomer: vi.fn(),
  findOpenDuplicate: async () => null,
  insertEvent: vi.fn(),
  markPaidIfWon: vi.fn(),
  readOrder: spies.readOrder,
  readOrderStrict: spies.readOrder,
}));
vi.mock("@/lib/commerce/products", () => ({
  loadActiveProducts: async () => [{ slug: "review", intake_form: "team-review", price_cents: 1000 }],
  snapshotProduct: vi.fn(),
}));
vi.mock("@/lib/commerce/settings", () => ({
  loadCommerceSettings: async () => ({
    storefront: { enabled: true, fullyBooked: false, maxOpenOrders: 5 },
    payments: { stripe: true, paypal: true, venmo: true },
    coupons: { enabled: true },
    rateLimits: { checkoutPerMinute: 5 },
  }),
}));
vi.mock("@/lib/commerce/intake", () => ({
  createOrderInputSchema: { safeParse: (raw: unknown) => ({ success: true, data: raw }) },
  intakeSchema: { safeParse: vi.fn() },
}));
vi.mock("@/lib/commerce/notify", () => ({
  notifyOrderPlaced: vi.fn(),
  notifyPaymentReported: vi.fn(),
  notifyQuestionsAdded: vi.fn(),
}));
vi.mock("@/lib/commerce/reconcile", () => ({ reconcileStripeOrder: spies.reconcile }));
vi.mock("@/lib/commerce/stripe", () => ({
  startStripeCheckout: spies.startStripe,
  closeOpenSession: spies.closeSession,
}));

import { createOrderAction, startStripeCheckoutAction, switchPaymentMethodAction } from "./commerce";

const REFUSAL = "This team is out of the league or has no players, so there is no review to order for it.";
const ORDER_ID = "11111111-1111-1111-1111-111111111111";

function roster(sleeperRosterId: number, eliminatedWeek: number | null, players: string[]) {
  return { sleeperRosterId, eliminatedWeek, playerSleeperIds: players };
}

function posted(rosterId: number) {
  return {
    kind: "team-review",
    sleeperLeagueId: "123",
    rosterId,
    productSlug: "review",
    paymentMethod: "stripe",
    couponCode: "FREE",
    expectedCents: 1000,
    intake: {},
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  spies.resolveCoupon.mockResolvedValue({ ok: false, message: "That code is not valid." });
  spies.loadRosters.mockResolvedValue([
    roster(1, 12, ["a"]),
    roster(2, null, []),
    roster(3, null, ["b"]),
  ]);
  spies.readOrder.mockResolvedValue({
    id: ORDER_ID,
    user_id: "user-1",
    payment_method: "stripe",
    payment_status: "unpaid",
    context: { kind: "team-review", sleeperLeagueId: "123", rosterId: 1 },
  });
});

describe("createOrderAction", () => {
  it.each([
    ["a chopped team", 1],
    ["an empty roster", 2],
  ])("refuses %s before the coupon, the rate limit and the order", async (_label, rosterId) => {
    expect(await createOrderAction(posted(rosterId))).toEqual({
      ok: false,
      code: "refused",
      message: REFUSAL,
    });
    expect(spies.resolveCoupon).not.toHaveBeenCalled();
    expect(spies.claim).not.toHaveBeenCalled();
    expect(spies.createOrder).not.toHaveBeenCalled();
    expect(spies.startStripe).not.toHaveBeenCalled();
  });

  it("lets a team with players through to the coupon", async () => {
    // A typed code is metered before it is looked up.
    spies.claim.mockResolvedValueOnce(true);
    await createOrderAction(posted(3));
    expect(spies.resolveCoupon).toHaveBeenCalled();
  });

  it("does not look a code up past the limit", async () => {
    expect(await createOrderAction(posted(3))).toMatchObject({ ok: false, code: "refused" });
    expect(spies.claim).toHaveBeenCalledWith(
      expect.objectContaining({ bucket: "order-coupon-preview" }),
    );
    expect(spies.resolveCoupon).not.toHaveBeenCalled();
  });

  it("refuses when the rosters cannot be read", async () => {
    spies.loadRosters.mockRejectedValue(new Error("down"));
    expect(await createOrderAction(posted(3))).toMatchObject({ ok: false, code: "refused" });
    expect(spies.createOrder).not.toHaveBeenCalled();
  });
});

describe("paying an order placed before the chop", () => {
  const paths = [
    ["a card retry", () => startStripeCheckoutAction(ORDER_ID)],
    ["a method switch", () => switchPaymentMethodAction(ORDER_ID, "paypal")],
  ] as const;

  beforeEach(() => {
    spies.claim.mockResolvedValue(true);
    spies.closeSession.mockResolvedValue("proceed");
  });

  it.each(paths)("closes the open page on %s, then refuses", async (_label, act) => {
    expect(await act()).toEqual({ ok: false, message: REFUSAL });
    expect(spies.closeSession).toHaveBeenCalledTimes(1);
    expect(spies.reconcile).not.toHaveBeenCalled();
    expect(spies.startStripe).not.toHaveBeenCalled();
  });

  it.each(paths)("records money already sent on %s", async (_label, act) => {
    spies.closeSession.mockResolvedValue("paid");
    expect(await act()).toEqual({ ok: true, redirect: `/my-beacon/orders/${ORDER_ID}` });
    expect(spies.reconcile).toHaveBeenCalledTimes(1);
    expect(spies.startStripe).not.toHaveBeenCalled();
  });

  it.each(paths)("waits for a payment still settling on %s", async (_label, act) => {
    spies.closeSession.mockResolvedValue("pending");
    expect(await act()).toMatchObject({ ok: false, message: expect.stringContaining("confirming") });
    expect(spies.startStripe).not.toHaveBeenCalled();
  });

  it.each(paths)("asks for another try on %s when the page will not close", async (_label, act) => {
    spies.closeSession.mockResolvedValue("failed");
    expect(await act()).toMatchObject({ ok: false, message: expect.stringContaining("reset") });
    expect(spies.startStripe).not.toHaveBeenCalled();
  });

  it.each(paths)("reads no league or roster on %s over the limit", async (_label, act) => {
    spies.claim.mockResolvedValue(false);
    expect(await act()).toEqual({
      ok: false,
      message: "That is a lot of tries in one minute. Give it a moment.",
    });
    expect(spies.loadRosters).not.toHaveBeenCalled();
  });

  it.each(paths)("asks the payment provider nothing on %s over the limit", async (_label, act) => {
    spies.claim.mockResolvedValue(false);
    expect(await act()).toMatchObject({ ok: false });
    expect(spies.closeSession).not.toHaveBeenCalled();
    expect(spies.startStripe).not.toHaveBeenCalled();
  });
});
