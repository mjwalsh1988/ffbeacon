"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { leaguePath } from "@/lib/league-links";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { stripeConfigured, stripeMode } from "@/lib/stripe/client";
import { normalizeCode, resolveCoupon } from "@/lib/commerce/coupons";
import {
  buildTeamReviewContext,
  buildTradeReviewContext,
  readLeagueRow,
  TEAM_NOT_CHECKED,
  teamReviewRefusal,
} from "@/lib/commerce/context";
import { EXISTING_ORDER_QUERY, openOrderDiffers } from "@/lib/commerce/open-order-match";
import { saveOrderBlueprintView, saveOrderChoices } from "@/lib/commerce/order-snapshot";
import { membershipPlanName, reorderPlace } from "@/lib/commerce/describe";
import { createOrderInputSchema, intakeSchema } from "@/lib/commerce/intake";
import type { LeagueCoreRow } from "@/lib/league-pulse";
import {
  checkPrice,
  countOpenOrders,
  countUnpaidReviews,
  createOrderResult,
  emailCustomer,
  findOpenDuplicate,
  insertEvent,
  markPaidIfWon,
  readOrder,
  readOrderStrict,
} from "@/lib/commerce/orders";
import { MAX_UNPAID_REVIEWS_PER_ACCOUNT } from "@/lib/commerce/constants";
import { loadActiveProducts, snapshotProduct } from "@/lib/commerce/products";
import { manualMethodWords } from "@/lib/commerce/manual-methods";
import { notifyOrderPlaced, notifyPaymentReported, notifyQuestionsAdded } from "@/lib/commerce/notify";
import { expireStripeOrder, reconcileStripeOrder } from "@/lib/commerce/reconcile";
import { loadCommerceSettings } from "@/lib/commerce/settings";
import { closeOpenSession, startStripeCheckout } from "@/lib/commerce/stripe";
import { canTransitionPayment } from "@/lib/commerce/transitions";
import type { JsonColumn } from "@/lib/json-column";
import {
  isMembershipContext,
  type Coupon,
  type Order,
  type OrderContext,
  type OrderIntake,
  type TradeReviewContext,
} from "@/lib/commerce/types";
import { monthlyEndingByHand } from "@/lib/membership/checkout";
import { includedReviewRefusal } from "@/lib/membership/included-review-hold";
import { isPastCardDeadline, manualDeadline } from "@/lib/membership/order-age";
import { cardPurchaseRefusal, readCardHold } from "@/lib/membership/open-chargebacks";
import { agreedToCardOnly } from "@/lib/membership/consent";
import { checkMembershipReopen, type MembershipRewrite } from "@/lib/membership/reopen";
import type { MonthlySwitch } from "@/lib/membership/season-switch";

/**
 * Everything a customer can do to an order.
 *
 * The order of the checks is deliberate. Validation is free, so it runs first and
 * garbage never costs a reader their budget; the rate limit is claimed immediately
 * before the expensive step. Server actions are protected by Next's own origin
 * check. The price is never taken from the browser: `expectedCents` is the price
 * the form displayed, compared and never used.
 *
 * Every action on an existing order re-reads it with the service role client and
 * compares `user_id` to the session user before doing anything.
 *
 * A suspended account is refused here before any Stripe call, rate limit claim or
 * write. Nothing is lost by that: money already sent on a card session is still
 * recorded by the webhook and by the order page, which the account can still open.
 */

const STRIPE_RETRY_PER_MINUTE = 6;
const UUID = /^[0-9a-f-]{36}$/;

const NOT_YOURS = "We could not find that order.";
const ORDER_UNREAD = "We could not load that order. Try again in a moment.";
const TOO_MANY_UNPAID = `You have ${MAX_UNPAID_REVIEWS_PER_ACCOUNT} review orders waiting for payment. Pay for one or cancel one under My Beacon, Orders before you start another.`;
const TOO_MANY_CONFIRMING = `You have ${MAX_UNPAID_REVIEWS_PER_ACCOUNT} review orders with a payment we are still confirming. You can order another once one is confirmed.`;

/** Why this account may not hold another unpaid review order, or null. */
async function unpaidLimitRefusal(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
): Promise<string | null> {
  const { total, reported } = await countUnpaidReviews(admin, userId);
  if (total < MAX_UNPAID_REVIEWS_PER_ACCOUNT) return null;
  // A reported payment cannot be paid again or canceled, so that is not advised.
  return reported >= total ? TOO_MANY_CONFIRMING : TOO_MANY_UNPAID;
}
const RESET_FAILED = "We could not reset the payment page. Try again in a minute.";
const SETTLING = "Your bank is still confirming the payment. Nothing more to do; this page updates when it lands.";
const RENEWAL_ORDER =
  "This order is a renewal you have already paid for, and we are still recording it. There is nothing to pay or cancel here. Refresh the page in a few minutes.";
const OPEN_FAILED = "We could not open the payment page. Try again, or pay with PayPal or Venmo.";

export type CreateOrderResult =
  | { ok: true; redirect: string }
  | { ok: false; code: "signin"; next: string; message: string }
  | { ok: false; code: "stale"; message: string }
  | { ok: false; code: "refused"; message: string };

function refused(message: string): CreateOrderResult {
  return { ok: false, code: "refused", message };
}

function orderPath(orderId: string, query = ""): string {
  return `/my-beacon/orders/${orderId}${query}`;
}

/**
 * One action for both kinds of review. The product's `intake_form` must match the
 * kind the form posted, so a trade product can never be ordered with a team's
 * context or the other way round.
 */
export async function createOrderAction(raw: unknown): Promise<CreateOrderResult> {
  const parsed = createOrderInputSchema.safeParse(raw);
  if (!parsed.success) return refused("Check the form and try again.");
  const input = parsed.data;
  const back =
    input.kind === "trade-review"
      ? `/tools/trade-calculator/review?trade=${input.shareId}`
      : leaguePath(input.sleeperLeagueId, `/review?roster=${input.rosterId}`);

  // 1. Session.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      ok: false,
      code: "signin",
      message: "Sign in to order.",
      next: `/login?next=${encodeURIComponent(back)}`,
    };
  }
  const suspended = await suspendedRefusal();
  if (suspended) return refused(suspended);

  // 2. Settings.
  const admin = createAdminClient();
  const settings = await loadCommerceSettings(admin, { forSale: true });
  if (!settings.storefront.enabled) return refused("Reviews are not on sale right now.");
  const method = input.paymentMethod;
  const methodOff =
    (method === "stripe" && (!settings.payments.stripe || !stripeConfigured())) ||
    (method === "paypal" && !settings.payments.paypal) ||
    (method === "venmo" && !settings.payments.venmo);
  if (methodOff) return refused("That payment method is switched off at the moment. Pick another.");

  // 3. Product, and it must take the form that was posted.
  const products = await loadActiveProducts(admin);
  const product = products.find((p) => p.slug === input.productSlug);
  if (!product || product.intake_form !== input.kind) return refused("That review is no longer offered.");

  // 4. Capacity.
  const open = await countOpenOrders(admin, settings);
  if (settings.storefront.fullyBooked || open >= settings.storefront.maxOpenOrders) {
    return refused(settings.storefront.fullyBookedMessage);
  }

  // 5. The subject. A team review reads the league now and builds its context
  //    after the rate limit, because that build is the expensive step; a trade
  //    review is one row read, done here.
  const missingTeam = "We could not find that team. Open the league again and try once more.";
  let league: LeagueCoreRow | null = null;
  let tradeContext: TradeReviewContext | null = null;
  if (input.kind === "team-review") {
    league = await readLeagueRow(admin, input.sleeperLeagueId);
    if (!league) return refused(missingTeam);
    const teamRefusal = await teamReviewRefusal(admin, league, input.rosterId);
    if (teamRefusal) return refused(teamRefusal === "missing" ? missingTeam : teamRefusal);
  } else {
    tradeContext = await buildTradeReviewContext(admin, input.shareId, user.id);
    if (!tradeContext) {
      return refused("We could not find that trade. Run it through Signal Check again and try once more.");
    }
  }

  // The open unpaid order for this same thing, if there is one.
  const openOrder = () =>
    findOpenDuplicate(admin, {
      userId: user.id,
      productId: product.id,
      contextKeys:
        input.kind === "team-review"
          ? { sleeperLeagueId: input.sleeperLeagueId, rosterId: String(input.rosterId) }
          : { shareId: input.shareId },
    });
  const answers: Record<string, unknown> =
    input.kind === "team-review" ? { ...input.intake } : { notes: input.intake.notes };
  // Where a repeat goes: the open order, marked when what was sent is not on it.
  const openOrderPath = async (
    id: string,
    asked: { couponCode: string | null; amountCents: number; method: string },
  ) => {
    const order = await readOrder(admin, id);
    // An order that cannot be read may not hold what was sent, so it is said.
    const differs = !order || openOrderDiffers(order, { ...asked, answers });
    return orderPath(id, differs ? EXISTING_ORDER_QUERY : "");
  };
  // A one-use code already on the open order reads as used up, so the reader is
  // sent to the order that holds it in place of being refused.
  const holderOf = async (code: string): Promise<CreateOrderResult | null> => {
    const id = await openOrder();
    const order = id ? await readOrder(admin, id) : null;
    if (!order || (order.coupon_code ?? "").toUpperCase() !== code.toUpperCase()) return null;
    const asked = { couponCode: code, amountCents: input.expectedCents, method };
    return { ok: true, redirect: await openOrderPath(order.id, asked) };
  };

  // 7. Coupon. (6, the intake, passed with the shape: the schema trims and caps.)
  let coupon: Coupon | null = null;
  let discountCents = 0;
  if (input.couponCode.trim() !== "") {
    const code = normalizeCode(input.couponCode);
    if (!settings.coupons.enabled || !code) return refused("That code is not valid.");
    // Metered like the preview, or this action would be the way to guess codes.
    const tries = await claimRateLimitSlot({
      bucket: "order-coupon-preview",
      max: settings.rateLimits.couponPreviewPerMinute,
      windowSeconds: 60,
    });
    if (!tries) return refused("That is a lot of tries. Give it a minute.");
    const resolved = await resolveCoupon(admin, code, product, user.id);
    if (!resolved.ok) return (await holderOf(code)) ?? refused(resolved.message);
    const held = await includedReviewRefusal(admin, resolved.coupon, user.id);
    if (held) return (await holderOf(code)) ?? refused(held);
    coupon = resolved.coupon;
    discountCents = resolved.discountCents;
  }

  // 8. Price.
  const price = checkPrice({
    listPriceCents: product.price_cents,
    discountCents,
    expectedCents: input.expectedCents,
    paymentMethod: method,
  });
  if (!price.ok) {
    return {
      ok: false,
      code: "stale",
      message: "The price changed while this page was open. Review it and order again.",
    };
  }

  // 9. Duplicate guard. A paid order for the same thing is not a duplicate.
  const existing = await openOrder();
  if (existing) {
    const asked = {
      couponCode: coupon?.code ?? null,
      amountCents: price.amountCents,
      method: price.complimentary ? "complimentary" : method,
    };
    return { ok: true, redirect: await openOrderPath(existing, asked) };
  }

  // One account may hold only so many places without paying. A free order holds none.
  if (!price.complimentary) {
    const full = await unpaidLimitRefusal(admin, user.id);
    if (full) return refused(full);
  }

  // 10. Rate limit.
  const allowed = await claimRateLimitSlot({
    bucket: "order-checkout",
    max: settings.rateLimits.checkoutPerMinute,
    windowSeconds: 60,
  });
  if (!allowed) return refused("That is a lot of orders in one minute. Give it a moment and try again.");

  // 11. Context and intake.
  let context: OrderContext;
  let intake: OrderIntake;
  let blueprintView: Parameters<typeof saveOrderBlueprintView>[2] = null;
  if (input.kind === "team-review" && league) {
    // Owner rule 2026-12-21: a review is graded on FF Beacon values, whatever
    // the form says. The form's sourceSlug is validated but not used.
    const built = await buildTeamReviewContext(admin, league, input.rosterId, FFBEACON_SOURCE_SLUG);
    if (!built) return refused(missingTeam);
    ({ context, blueprintView } = built);
    intake = { ...input.intake, contact: "email" };
  } else if (input.kind === "trade-review" && tradeContext) {
    context = tradeContext;
    intake = { kind: "trade-review", notes: input.intake.notes, contact: "email" };
  } else {
    return refused("Check the form and try again.");
  }

  // 12. The insert.
  const now = Date.now();
  const paymentMethod = price.complimentary ? "complimentary" : (method as Order["payment_method"]);
  const manual = paymentMethod === "paypal" || paymentMethod === "venmo";
  const expiresAt = price.complimentary
    ? null
    : new Date(
        now +
          (manual
            ? settings.payments.manualExpiryDays * 24 * 60 * 60 * 1000
            : settings.payments.stripeUnpaidExpiryHours * 60 * 60 * 1000),
      ).toISOString();

  const created = await createOrderResult(admin, {
    userId: user.id,
    product,
    snapshot: snapshotProduct(product),
    origin: "customer",
    listPriceCents: product.price_cents,
    discountCents,
    amountCents: price.amountCents,
    paymentMethod,
    paymentStatus: manual ? "awaiting_confirmation" : "unpaid",
    expiresAt,
    couponId: coupon?.id ?? null,
    couponCode: coupon?.code ?? null,
    context,
    intake,
    createdActor: "system",
    createdTitle: "Order placed",
  });
  if (!created.ok) {
    // Another tab placed the same order since the check above, and an index
    // allows one open order for a subject: go to that one.
    const raced = await openOrder().catch(() => null);
    if (!raced) return refused(created.message);
    const asked = { couponCode: coupon?.code ?? null, amountCents: price.amountCents, method: paymentMethod };
    return { ok: true, redirect: await openOrderPath(raced, asked) };
  }
  const { order } = created;
  await saveOrderBlueprintView(admin, order.id, blueprintView);
  if (input.kind === "team-review" && league) await saveOrderChoices(admin, order.id, league, input.rosterId);

  // 13. A code that covers the whole price: no payment step.
  if (price.complimentary) {
    const marked = await markPaidIfWon(admin, order, settings, {
      paidVia: "coupon",
      reference: coupon?.code ?? null,
      // No Stripe event names the mode of a free order, so the key in use does.
      livemode: { same: true, other: false, unknown: null }[stripeMode(true)],
      actor: "system",
      title: "No payment needed",
      via: "coupon",
    });
    if (marked.won) after(marked.followUp);
    return { ok: true, redirect: orderPath(order.id) };
  }

  // 14. Stripe. On failure the order stays unpaid, and the order page says so.
  if (paymentMethod === "stripe") {
    const started = await startStripeCheckout(admin, order, user.email ?? null, settings);
    if (started.kind === "redirect") return { ok: true, redirect: started.url };
    return { ok: true, redirect: orderPath(order.id, "?pay=failed") };
  }

  // 15. PayPal or Venmo.
  const word = paymentMethod === "paypal" ? "PayPal" : "Venmo";
  await insertEvent(admin, {
    orderId: order.id,
    kind: "payment_pending",
    actor: "system",
    title: `Waiting for your ${word} payment`,
  });
  after(async () => {
    await emailCustomer(admin, order, "E2");
    await notifyOrderPlaced(admin, order, settings);
  });
  return { ok: true, redirect: orderPath(order.id) };
}

export type CouponPreview =
  | { ok: true; discountCents: number; amountCents: number; code: string }
  | { ok: false; message: string };

/**
 * What a code would take off, for the form. Never trusted: `createOrderAction`
 * resolves the code again. The claim comes after the shape check, so junk costs
 * nothing, and it is what stops the table being enumerated.
 */
export async function previewCouponAction(
  productSlug: unknown,
  code: unknown,
): Promise<CouponPreview> {
  if (typeof productSlug !== "string" || typeof code !== "string") {
    return { ok: false, message: "That code is not valid." };
  }
  const normalized = normalizeCode(code);
  if (!normalized) return { ok: false, message: "That code is not valid." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in to use a code." };
  const suspended = await suspendedRefusal();
  if (suspended) return { ok: false, message: suspended };

  const admin = createAdminClient();
  const settings = await loadCommerceSettings(admin, { forSale: true });
  if (!settings.coupons.enabled) return { ok: false, message: "That code is not valid." };

  const allowed = await claimRateLimitSlot({
    bucket: "order-coupon-preview",
    max: settings.rateLimits.couponPreviewPerMinute,
    windowSeconds: 60,
  });
  if (!allowed) return { ok: false, message: "That is a lot of tries. Give it a minute." };

  const products = await loadActiveProducts(admin);
  const product = products.find((p) => p.slug === productSlug);
  if (!product) return { ok: false, message: "That review is no longer offered." };

  const result = await resolveCoupon(admin, normalized, product, user.id);
  if (!result.ok) return { ok: false, message: result.message };
  const held = await includedReviewRefusal(admin, result.coupon, user.id);
  if (held) return { ok: false, message: held };
  return {
    ok: true,
    discountCents: result.discountCents,
    amountCents: Math.max(0, product.price_cents - result.discountCents),
    code: normalized,
  };
}

type Owned = { userId: string; email: string | null; order: Order };

type Refused = { ok: false; message: string };

/**
 * The session user's own order, or why not. Read with the service role, then
 * compared. Every action that changes an order comes through here, so the
 * suspension check is here once.
 */
async function ownedOrder(orderId: unknown): Promise<Owned | Refused> {
  const notYours: Refused = { ok: false, message: NOT_YOURS };
  if (typeof orderId !== "string" || !UUID.test(orderId)) return notYours;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return notYours;
  const suspended = await suspendedRefusal();
  if (suspended) return { ok: false, message: suspended };
  let order: Order | null;
  try {
    order = await readOrderStrict(createAdminClient(), orderId);
  } catch (err) {
    console.error("[orders] read failed", orderId, err instanceof Error ? err.message : err);
    return { ok: false, message: ORDER_UNREAD };
  }
  if (!order || order.user_id !== user.id) return notYours;
  return { userId: user.id, email: user.email ?? null, order };
}

/**
 * A renewal order is written after Stripe charged the card, and reads "unpaid"
 * until the payment is recorded. Canceling it then would lose the payment for
 * good, because only an unpaid order is ever marked paid, and paying it would
 * charge twice.
 */
function isRenewalOrder(order: Order): boolean {
  return isMembershipContext(order.context) && order.context.renewal;
}

export type ActionResult = { ok: true; redirect?: string } | { ok: false; message: string };

/**
 * Reopening an expired order is a new purchase in all but name: it released its
 * place and its code when it expired, so the door, the code and the price are
 * checked again. A changed price or discount is refused, never charged as it was.
 */
async function reopenRefusal(order: Order, userId: string): Promise<string | null> {
  // A membership has its own check, in checkPayable.
  if (isMembershipContext(order.context)) return null;
  // A review order cannot be priced again, so past the card limit it is over and
  // the new order checks its code.
  if (isPastCardDeadline(order, new Date())) {
    return `This order is more than 24 hours old, so it can no longer be paid. Start a new order from ${reorderPlace(order.context)}.`;
  }
  if (order.payment_status !== "expired") return null;
  const admin = createAdminClient();
  const full = await unpaidLimitRefusal(admin, userId);
  if (full) return full;
  const settings = await loadCommerceSettings(admin, { forSale: true });
  if (!settings.storefront.enabled) return "Reviews are not on sale right now.";
  const open = await countOpenOrders(admin, settings);
  if (settings.storefront.fullyBooked || open >= settings.storefront.maxOpenOrders) {
    return settings.storefront.fullyBookedMessage;
  }
  const products = await loadActiveProducts(admin);
  const product = products.find((p) => p.id === order.product_id);
  if (!product) return "That review is no longer offered.";
  const again = `Start a new order from ${reorderPlace(order.context)}.`;
  let discountCents = 0;
  if (order.coupon_code) {
    const coupon = await resolveCoupon(admin, order.coupon_code, product, userId);
    if (!coupon.ok) return `${coupon.message} ${again}`;
    const held = await includedReviewRefusal(admin, coupon.coupon, userId);
    if (held) return held;
    discountCents = coupon.discountCents;
  }
  if (product.price_cents !== order.list_price_cents || discountCents !== order.discount_cents) {
    return `The price of this order has changed. ${again}`;
  }
  return null;
}

function claimStripeRetry(): Promise<boolean> {
  return claimRateLimitSlot({
    bucket: "order-stripe-retry",
    max: STRIPE_RETRY_PER_MINUTE,
    windowSeconds: 60,
  });
}

/**
 * A team review placed before its team was chopped can still be unpaid, so the
 * team is checked again before a payment is opened.
 */
async function unpaidTeamRefusal(order: Order): Promise<string | null> {
  if (isMembershipContext(order.context) || order.context.kind === "trade-review") return null;
  const admin = createAdminClient();
  const league = await readLeagueRow(admin, order.context.sleeperLeagueId);
  if (!league) return TEAM_NOT_CHECKED;
  const refusal = await teamReviewRefusal(admin, league, order.context.rosterId);
  return refusal === "missing" ? "That team is no longer in the league." : refusal;
}

/**
 * Why an order may not be paid, and for an expired membership order what it is
 * rewritten with when it reopens. `monthly` is what a monthly renewal its buyer
 * chose to end still charges.
 */
async function checkPayable(
  order: Order,
  userId: string,
): Promise<{
  refusal: string | null;
  rewrite: MembershipRewrite | null;
  monthly: MonthlySwitch | null;
}> {
  if (isMembershipContext(order.context)) {
    const check = await checkMembershipReopen(createAdminClient(), order, order.context, userId);
    return check.ok
      ? { refusal: null, rewrite: check.rewrite, monthly: check.monthly ?? null }
      : { refusal: check.message, rewrite: null, monthly: null };
  }
  const refusal = (await reopenRefusal(order, userId)) ?? (await unpaidTeamRefusal(order));
  return { refusal, rewrite: null, monthly: null };
}

/** A card membership renews, which waits on an open payment dispute and stops at a lost one. */
async function cardHeldRefusal(
  order: Order,
  userId: string,
  manual: string,
): Promise<string | null> {
  if (!isMembershipContext(order.context)) return null;
  try {
    const hold = await readCardHold(createAdminClient(), userId);
    return hold ? cardPurchaseRefusal(hold, manual) : null;
  } catch (err) {
    console.error("[orders] dispute check failed", order.id, err instanceof Error ? err.message : err);
    return "We could not check your membership. Try again in a moment.";
  }
}

/** The columns a reopened membership order takes from its new quote. */
function rewriteColumns(rewrite: MembershipRewrite) {
  return {
    list_price_cents: rewrite.listCents,
    discount_cents: rewrite.discountCents,
    context: rewrite.context as unknown as JsonColumn,
  };
}

/**
 * An account holds one open membership order, and one open review order for each
 * subject (unique indexes), so reopening a second one fails: send the reader to
 * the one that is open. Null for any other failure.
 */
async function openOrderInstead(
  error: { code?: string } | null,
  order: Order,
  userId: string,
): Promise<ActionResult | null> {
  if (error?.code !== "23505") return null;
  const { context } = order;
  if (!isMembershipContext(context)) {
    if (!order.product_id) return null;
    const contextKeys: Record<string, string> =
      context.kind === "trade-review"
        ? { shareId: context.shareId }
        : { sleeperLeagueId: context.sleeperLeagueId, rosterId: String(context.rosterId) };
    const args = { userId, productId: order.product_id, contextKeys };
    const id = await findOpenDuplicate(createAdminClient(), args).catch(() => null);
    return id ? { ok: true, redirect: orderPath(id) } : null;
  }
  const { data } = await createAdminClient()
    .from("orders")
    .select("id")
    .eq("user_id", userId)
    .eq("context->>kind", "membership")
    .in("payment_status", ["unpaid", "awaiting_confirmation"])
    .is("stripe_invoice_id", null)
    .limit(1)
    .maybeSingle();
  return data ? { ok: true, redirect: orderPath(data.id) } : null;
}

/** The money has already arrived on the session: record it and go to the order. */
async function settleClosedSession(order: Order): Promise<ActionResult> {
  const admin = createAdminClient();
  await reconcileStripeOrder(admin, order, await loadCommerceSettings(admin));
  revalidatePath(orderPath(order.id));
  return { ok: true, redirect: orderPath(order.id) };
}

/**
 * Close the order's session before answering for it, so a page left open cannot
 * still be paid and money already sent is recorded. Null when nothing payable is
 * left.
 */
async function answerFromSession(order: Order): Promise<ActionResult | null> {
  const closed = await closeOpenSession(order);
  if (closed === "paid") return settleClosedSession(order);
  if (closed === "pending") return { ok: false, message: SETTLING };
  if (closed === "failed") return { ok: false, message: RESET_FAILED };
  return null;
}

/**
 * An unpaid order past its day is closed first, so the rest treats it as any
 * expired order. A membership is priced again with its code checked, and is out
 * of the way of a new purchase when the price has moved. A review past the day is
 * refused. A review whose payment page has run out, and that the hourly job has
 * not closed yet, is closed here too, so it is checked like any expired one.
 */
async function closeIfTooOld(order: Order): Promise<Order | ActionResult> {
  if (order.payment_status !== "unpaid") return order;
  const lapsed =
    !isMembershipContext(order.context) &&
    order.expires_at != null &&
    Date.parse(order.expires_at) <= Date.now();
  if (!lapsed && !isPastCardDeadline(order, new Date())) return order;
  return closeUnpaid(order);
}

/** Expires an unpaid order after its session. The order, or the answer when it is not closed. */
async function closeUnpaid(order: Order): Promise<Order | ActionResult> {
  const answer = await answerFromSession(order);
  if (answer) return answer;
  let closed = false;
  try {
    closed = await expireStripeOrder(createAdminClient(), order);
  } catch (err) {
    console.error("[orders] could not close an old order", order.id, err);
  }
  return closed ? { ...order, payment_status: "expired" } : { ok: false, message: OPEN_FAILED };
}

export async function startStripeCheckoutAction(orderId: unknown): Promise<ActionResult> {
  const owned = await ownedOrder(orderId);
  if ("ok" in owned) return owned;
  const { email } = owned;
  let { order } = owned;
  if (
    order.payment_method !== "stripe" ||
    (order.payment_status !== "unpaid" && order.payment_status !== "expired")
  ) {
    return { ok: false, message: "This order is not waiting for a payment on Stripe's page." };
  }
  if (isRenewalOrder(order)) return { ok: false, message: RENEWAL_ORDER };

  const admin = createAdminClient();
  const settings = await loadCommerceSettings(admin, { forSale: true });
  if (!settings.payments.stripe || !stripeConfigured()) {
    return { ok: false, message: "That payment method is switched off at the moment. Pick another." };
  }
  // Claimed before the refusal checks: they read the store, the league and its
  // rosters, which a caller over the limit must not be able to force.
  if (!(await claimStripeRetry())) {
    return { ok: false, message: "That is a lot of tries in one minute. Give it a moment." };
  }
  const current = await closeIfTooOld(order);
  if ("ok" in current) return current;
  order = current;
  // Its page is out of date, not broken: checkout asks for the agreement again.
  if (isMembershipContext(order.context) && agreedToCardOnly(order.context.renewalConsent)) {
    if (order.payment_status === "unpaid") {
      const closed = await closeUnpaid(order);
      if ("ok" in closed) return closed;
    }
    return { ok: true, redirect: `/plus/checkout?plan=${order.context.plan}` };
  }
  const { refusal: notPayable, rewrite } = await checkPayable(order, owned.userId);
  const refusal =
    notPayable ??
    (await cardHeldRefusal(order, owned.userId, manualMethodWords(settings.payments)));
  // A refused order may still have a session that is open or already paid.
  if (refusal) return (await answerFromSession(order)) ?? { ok: false, message: refusal };

  let payable = order;
  if (rewrite) {
    // Money already sent on the old session is recorded as the order stood.
    const answer = await answerFromSession(order);
    if (answer) return answer;
    // Reopened here, before Stripe, so the session is built from the new quote.
    const { data, error } = await admin
      .from("orders")
      .update({
        ...rewriteColumns(rewrite),
        payment_status: "unpaid",
        expires_at: new Date(
          Date.now() + settings.payments.stripeUnpaidExpiryHours * 60 * 60 * 1000,
        ).toISOString(),
      })
      .eq("id", order.id)
      .eq("payment_status", "expired")
      .select("*")
      .maybeSingle();
    if (error || !data) {
      return (await openOrderInstead(error, order, owned.userId)) ?? { ok: false, message: OPEN_FAILED };
    }
    payable = data as unknown as Order;
  }

  const started = await startStripeCheckout(admin, payable, email, settings);
  switch (started.kind) {
    case "redirect":
      return { ok: true, redirect: started.url };
    case "already-paid":
      return settleClosedSession(order);
    case "pending":
      return { ok: false, message: SETTLING };
    case "reset-failed":
      return { ok: false, message: RESET_FAILED };
    case "already-open":
      return (
        (await openOrderInstead({ code: "23505" }, order, owned.userId)) ?? {
          ok: false,
          message: OPEN_FAILED,
        }
      );
    case "failed":
      return { ok: false, message: OPEN_FAILED };
  }
}

export async function switchPaymentMethodAction(
  orderId: unknown,
  method: unknown,
): Promise<ActionResult> {
  if (method !== "paypal" && method !== "venmo") {
    return { ok: false, message: "Pick PayPal or Venmo." };
  }
  const owned = await ownedOrder(orderId);
  if ("ok" in owned) return owned;
  let { order } = owned;
  if (
    order.payment_method !== "stripe" ||
    (order.payment_status !== "unpaid" && order.payment_status !== "expired")
  ) {
    return { ok: false, message: "This order cannot switch payment method now." };
  }
  if (isRenewalOrder(order)) return { ok: false, message: RENEWAL_ORDER };

  const admin = createAdminClient();
  const settings = await loadCommerceSettings(admin, { forSale: true });
  if (!settings.payments[method]) {
    return { ok: false, message: "That payment method is switched off at the moment. Pick another." };
  }
  // Claimed before the refusal checks: they read the store, the league and its
  // rosters, which a caller over the limit must not be able to force.
  if (!(await claimStripeRetry())) {
    return { ok: false, message: "That is a lot of tries in one minute. Give it a moment." };
  }
  const current = await closeIfTooOld(order);
  if ("ok" in current) return current;
  order = current;
  const { refusal, rewrite, monthly } = await checkPayable(order, owned.userId);

  const answer = await answerFromSession(order);
  if (answer) return answer;
  if (refusal) return { ok: false, message: refusal };

  const context = rewrite?.context ?? order.context;
  const expiresAt = manualDeadline(
    { ...order, context },
    new Date(),
    settings.payments.manualExpiryDays,
  ).toISOString();
  const { data, error } = await admin
    .from("orders")
    .update({
      ...(rewrite ? rewriteColumns(rewrite) : {}),
      payment_method: method,
      payment_status: "awaiting_confirmation",
      expires_at: expiresAt,
      // PayPal and Venmo never renew, so the order stops saying it will.
      ...(isMembershipContext(context)
        ? {
            context: {
              ...context,
              autoRenew: false,
              renewsAt: null,
              renewalCents: null,
              // Monthly now stops at the confirmation, not when the card is paid.
              monthlyEnding: monthlyEndingByHand(context, monthly),
              // Its dates are set when the payment is confirmed.
              summary: membershipPlanName(context.plan),
            } as unknown as JsonColumn,
          }
        : {}),
    })
    .eq("id", order.id)
    // A card page opened in another tab since the read has claimed a new number.
    .eq("stripe_session_attempts", order.stripe_session_attempts)
    .in("payment_status", ["unpaid", "expired"])
    .select("*")
    .maybeSingle();
  if (error || !data) {
    return (
      (await openOrderInstead(error, order, owned.userId)) ?? {
        ok: false,
        message: "We could not switch that. Refresh and try again.",
      }
    );
  }

  const word = method === "paypal" ? "PayPal" : "Venmo";
  await insertEvent(admin, {
    orderId: order.id,
    kind: "payment_pending",
    actor: "customer",
    actorUserId: owned.userId,
    title: `Waiting for your ${word} payment`,
  });
  const fresh = data as unknown as Order;
  after(async () => {
    await emailCustomer(admin, fresh, "E2");
  });
  revalidatePath(orderPath(order.id));
  return { ok: true };
}

export async function cancelOwnOrderAction(orderId: unknown): Promise<ActionResult> {
  const owned = await ownedOrder(orderId);
  if ("ok" in owned) return owned;
  const { order } = owned;
  if (!canTransitionPayment(order.payment_status, "cancelled")) {
    return { ok: false, message: "This order cannot be canceled here." };
  }
  if (isRenewalOrder(order)) return { ok: false, message: RENEWAL_ORDER };
  // A reported PayPal or Venmo payment may already be on its way. Cancelling here
  // would leave money with nowhere to land, so the admin decides instead.
  if (order.customer_reported_paid_at) {
    return {
      ok: false,
      message:
        "You said the payment was sent, so this order waits for us to check. Write to michael@ffbeacon.com if you want it canceled.",
    };
  }
  if (!(await claimStripeRetry())) {
    return { ok: false, message: "That is a lot of tries in one minute. Give it a moment." };
  }

  // The abandoned page must not stay payable. A complete answer means the money
  // has arrived, so the cancel is refused rather than ignored.
  if (order.payment_method === "stripe") {
    const closed = await closeOpenSession(order);
    if (closed === "paid") {
      await settleClosedSession(order);
      return { ok: false, message: "This order has just been paid. Refresh the page." };
    }
    if (closed === "pending") return { ok: false, message: SETTLING };
    if (closed === "failed") return { ok: false, message: RESET_FAILED };
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("orders")
    .update({
      payment_status: "cancelled",
      fulfillment_status: "cancelled",
      cancelled_at: new Date().toISOString(),
    })
    .eq("id", order.id)
    // As for a switch: a card page opened since the read is not canceled under.
    .eq("stripe_session_attempts", order.stripe_session_attempts)
    // Nor is a payment reported since the read: that order waits for the admin.
    .is("customer_reported_paid_at", null)
    .in("payment_status", ["unpaid", "awaiting_confirmation", "expired"])
    .select("id")
    .maybeSingle();
  if (error || !data) return { ok: false, message: "We could not cancel that. Refresh and try again." };

  await insertEvent(admin, {
    orderId: order.id,
    kind: "payment_cancelled",
    actor: "customer",
    actorUserId: owned.userId,
    title: "You canceled this order",
  });
  revalidatePath(orderPath(order.id));
  return { ok: true };
}

export async function reportManualPaymentAction(
  orderId: unknown,
  reference: unknown,
): Promise<ActionResult> {
  const text = typeof reference === "string" ? reference.trim() : "";
  if (text.length > 120) return { ok: false, message: "Keep that under 120 characters." };

  const owned = await ownedOrder(orderId);
  if ("ok" in owned) return owned;
  const { order } = owned;
  if (order.payment_status !== "awaiting_confirmation") {
    return { ok: false, message: "This order is not waiting for a payment." };
  }
  if (order.customer_reported_paid_at) return { ok: false, message: "Already reported." };

  const admin = createAdminClient();
  const settings = await loadCommerceSettings(admin);
  const allowed = await claimRateLimitSlot({
    bucket: "order-report",
    max: settings.rateLimits.reportPaymentPerMinute,
    windowSeconds: 60,
  });
  if (!allowed) return { ok: false, message: "That is a lot of tries in one minute. Give it a moment." };

  const { data, error } = await admin
    .from("orders")
    .update({
      customer_reported_paid_at: new Date().toISOString(),
      external_payment_reference: text || null,
    })
    .eq("id", order.id)
    .eq("payment_status", "awaiting_confirmation")
    .is("customer_reported_paid_at", null)
    .select("*")
    .maybeSingle();
  if (error) return { ok: false, message: "We could not save that. Try again." };
  if (!data) return { ok: false, message: "Already reported." };

  await insertEvent(admin, {
    orderId: order.id,
    kind: "payment_reported",
    actor: "customer",
    actorUserId: owned.userId,
    title: "You said the payment was sent",
  });
  const fresh = data as unknown as Order;
  after(() => notifyPaymentReported(admin, fresh, settings));
  revalidatePath(orderPath(order.id));
  return { ok: true };
}

/** A customer's answers on a complimentary order, while the review is still queued. */
export async function updateIntakeAction(orderId: unknown, raw: unknown): Promise<ActionResult> {
  const parsed = intakeSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Check the form and try again." };

  const owned = await ownedOrder(orderId);
  if ("ok" in owned) return owned;
  const { order } = owned;
  // Only a team review the admin set up takes answers later; a trade review's one
  // note travels with the order.
  if (
    order.intake.kind === "trade-review" ||
    order.intake.kind === "membership" ||
    order.intake.providedBy !== "admin"
  ) {
    return { ok: false, message: "The questions on this order are already set." };
  }
  if (order.fulfillment_status !== "queued") {
    return { ok: false, message: "We have started on the review, so the questions are set." };
  }

  const admin = createAdminClient();
  const settings = await loadCommerceSettings(admin);
  const intake = { ...parsed.data, contact: "email", providedBy: "admin" };
  const { data, error } = await admin
    .from("orders")
    .update({ intake: intake as unknown as JsonColumn })
    .eq("id", order.id)
    .eq("fulfillment_status", "queued")
    .select("*")
    .maybeSingle();
  if (error) return { ok: false, message: "We could not save that. Try again." };
  if (!data) return { ok: false, message: "We have started on the review, so the questions are set." };

  await insertEvent(admin, {
    orderId: order.id,
    kind: "intake_updated",
    actor: "customer",
    actorUserId: owned.userId,
    title: "You added your questions",
  });
  const fresh = data as unknown as Order;
  after(() => notifyQuestionsAdded(admin, fresh, settings));
  revalidatePath(orderPath(order.id));
  return { ok: true };
}
