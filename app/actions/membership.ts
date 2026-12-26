"use server";

import { after } from "next/server";
import { z } from "zod";
import { getIsAdmin } from "@/lib/admin-auth";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { stripeConfigured, stripeMode } from "@/lib/stripe/client";
import { EXISTING_ORDER_QUERY, openOrderDiffers } from "@/lib/commerce/open-order-match";
import { normalizeCode, resolveCoupon } from "@/lib/commerce/coupons";
import {
  checkPrice,
  createOrderResult,
  emailCustomer,
  insertEvent,
  markPaidIfWon,
} from "@/lib/commerce/orders";
import { notifyOrderPlaced } from "@/lib/commerce/notify";
import { manualMethodWords } from "@/lib/commerce/manual-methods";
import { loadMembershipProducts, snapshotProduct } from "@/lib/commerce/products";
import { loadCommerceSettings } from "@/lib/commerce/settings";
import { startStripeCheckout } from "@/lib/commerce/stripe";
import type { Coupon, Order } from "@/lib/commerce/types";
import { consentSentence } from "@/lib/membership/consent";
import {
  draftMembership,
  membershipContext,
  membershipPreview,
  PLAN_NOT_SOLD,
  type MembershipPreview,
} from "@/lib/membership/checkout";
import { cardPurchaseRefusal, readCardHold } from "@/lib/membership/open-chargebacks";
import { loadMembershipSettingsStrict } from "@/lib/membership/settings";

/**
 * Buying Beacon Plus. The order of the checks is createOrderAction's: validation
 * and the free checks first, then the rate limit, then the reads that price the
 * order. The price is never taken from the browser. A membership is not work, so the
 * review capacity and storefront switches do not apply to it.
 */

const planSchema = z.enum(["monthly", "season", "yearly"]);

const reviewAddOnSchema = z.enum(["basic", "premium"]).nullable();

const inputSchema = z.object({
  plan: planSchema,
  paymentMethod: z.enum(["stripe", "paypal", "venmo", "none"]),
  couponCode: z.string().max(40),
  reviewAddOn: reviewAddOnSchema,
  expectedCents: z.number().int().min(0).max(1_000_000),
  /** What happens to a monthly renewal when a season pass is bought ahead. */
  monthlyChoice: z.enum(["month-end", "until-season"]).nullable().default(null),
  /**
   * The sentence beside the box the buyer ticked, or null. It is only compared
   * with the server's own, which is what the order keeps. One that names every
   * monthly charge before a season is the longest.
   */
  renewalConsent: z.string().max(1500).nullable().default(null),
});

export type CreateMembershipOrderResult =
  | { ok: true; redirect: string }
  | { ok: false; code: "signin"; next: string; message: string }
  | { ok: false; code: "stale"; message: string }
  | { ok: false; code: "refused"; message: string };

const SALES_OFF = "Beacon Plus is not on sale yet.";
const BAD_CODE = "That code is not valid.";
const READ_FAILED = "We could not check your membership. Try again in a moment.";
const SIGN_IN = `/login?next=${encodeURIComponent("/plus")}`;
const TOO_MANY_QUOTES = "That is a lot of changes in one minute. Give it a moment.";
/** Far more than anyone picking a plan needs; it only stops a loop. */
const QUOTES_PER_MINUTE = 60;
const TOO_MANY_CODES = "That is a lot of tries. Give it a minute.";
const NO_CHOICE = "Pick what happens to your monthly plan before you pay.";
const NO_CONSENT = "Check the box to agree to the renewal.";
const DATES_MOVED =
  "The renewal terms changed while this page was open. Check them, agree again and try again.";
const NOT_PLACED = "We could not place that order. Try again in a moment.";

function refused(message: string): CreateMembershipOrderResult {
  return { ok: false, code: "refused", message };
}

function orderPath(orderId: string, query = ""): string {
  return `/my-beacon/orders/${orderId}${query}`;
}

/** The account's membership order that can still be paid, when it has one. */
function readOpenOrder(admin: ReturnType<typeof createAdminClient>, userId: string) {
  return admin
    .from("orders")
    .select("id, payment_method, coupon_code, amount_cents, context")
    .eq("user_id", userId)
    .eq("context->>kind", "membership")
    .in("payment_status", ["unpaid", "awaiting_confirmation"])
    // A renewal order is written after its card was charged: nothing to finish.
    .is("stripe_invoice_id", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
}

export async function createMembershipOrderAction(
  raw: unknown,
): Promise<CreateMembershipOrderResult> {
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) return refused("Check the form and try again.");
  const input = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, code: "signin", message: "Sign in to join.", next: SIGN_IN };
  const suspended = await suspendedRefusal();
  if (suspended) return refused(suspended);

  const admin = createAdminClient();
  // Strict: an order is never priced from the code defaults after a failed read.
  const [settings, membership] = await Promise.all([
    loadCommerceSettings(admin, { forSale: true }),
    loadMembershipSettingsStrict(admin).catch(() => null),
  ]);
  if (!membership) return refused(READ_FAILED);
  const method = input.paymentMethod;
  const methodOff =
    (method === "stripe" && (!settings.payments.stripe || !stripeConfigured())) ||
    (method === "paypal" && !settings.payments.paypal) ||
    (method === "venmo" && !settings.payments.venmo);
  if (methodOff) return refused("That payment method is switched off at the moment. Pick another.");
  // The owner tests with sales off.
  if (!membership.sales.enabled && !(await getIsAdmin(supabase))) return refused(SALES_OFF);

  const allowed = await claimRateLimitSlot({
    bucket: "order-checkout",
    max: settings.rateLimits.checkoutPerMinute,
    windowSeconds: 60,
  });
  if (!allowed) {
    return refused("That is a lot of orders in one minute. Give it a moment and try again.");
  }

  const product = (await loadMembershipProducts(admin))[input.plan];
  if (!product) return refused(PLAN_NOT_SOLD);

  // One open membership order per account: two would both be payable.
  const open = await readOpenOrder(admin, user.id);
  if (open.error) return refused(READ_FAILED);
  if (open.data) {
    const held = open.data as unknown as Parameters<typeof openOrderDiffers>[0] & {
      context: { plan?: string } | null;
    };
    const differs =
      held.context?.plan !== input.plan ||
      openOrderDiffers(held, {
        method,
        couponCode: input.couponCode.trim() === "" ? null : normalizeCode(input.couponCode),
        amountCents: input.expectedCents,
      });
    return { ok: true, redirect: orderPath(open.data.id, differs ? EXISTING_ORDER_QUERY : "") };
  }

  let coupon: Coupon | null = null;
  if (input.couponCode.trim() !== "") {
    const code = normalizeCode(input.couponCode);
    if (!settings.coupons.enabled || !code) return refused(BAD_CODE);
    // Metered like the preview, or this action would be the way to guess codes.
    const tries = await claimRateLimitSlot({
      bucket: "order-coupon-preview",
      max: settings.rateLimits.couponPreviewPerMinute,
      windowSeconds: 60,
    });
    if (!tries) return refused(TOO_MANY_CODES);
    const resolved = await resolveCoupon(admin, code, product, user.id);
    if (!resolved.ok) return refused(resolved.message);
    coupon = resolved.coupon;
  }

  let drafted: Awaited<ReturnType<typeof draftMembership>>;
  try {
    drafted = await draftMembership(admin, {
      userId: user.id,
      plan: input.plan,
      reviewAddOn: input.reviewAddOn,
      coupon,
      settings: membership,
      now: new Date(),
    });
  } catch (err) {
    console.error("[membership] draft failed", err instanceof Error ? err.message : err);
    return refused(READ_FAILED);
  }
  if (!drafted.ok) return refused(drafted.message);
  const { draft } = drafted;

  const price = checkPrice({
    listPriceCents: draft.quote.orderListPriceCents,
    discountCents: draft.quote.orderDiscountCents,
    expectedCents: input.expectedCents,
    paymentMethod: method,
  });
  if (!price.ok) {
    return {
      ok: false,
      code: "stale",
      message: "The price changed while this page was open. Check the new total and try again.",
    };
  }
  // PayPal, Venmo and a free order charge no card later, so they are not held.
  if (method === "stripe" && !price.complimentary) {
    try {
      const hold = await readCardHold(admin, user.id);
      if (hold) return refused(cardPurchaseRefusal(hold, manualMethodWords(settings.payments)));
    } catch (err) {
      console.error("[membership] purchase check failed", err instanceof Error ? err.message : err);
      return refused(READ_FAILED);
    }
  }
  // "stale", so a page drawn before there was a choice to make reloads and asks.
  if (draft.purchase.monthlySwitch && !input.monthlyChoice) {
    return { ok: false, code: "stale", message: NO_CHOICE };
  }

  // A card that will be charged again needs its owner's agreement to exactly that.
  const paymentMethod = price.complimentary ? "complimentary" : (method as Order["payment_method"]);
  const manual = paymentMethod === "paypal" || paymentMethod === "venmo";
  // Built once, and the sentence is read from it: whether the order renews is
  // decided against the clock, so two builds could disagree and leave a renewal
  // with no agreement on record.
  const terms = membershipContext(draft, {
    plan: input.plan,
    autoRenew: paymentMethod === "stripe",
    coupon,
    settings: membership,
    monthlyChoice: input.monthlyChoice,
  });
  const sentence =
    paymentMethod === "stripe"
      ? consentSentence(input.plan, {
          amountCents: draft.quote.amountCents,
          renewsAt: terms.renewsAt,
          renewalCents: terms.renewalCents,
          seasonStop: terms.seasonStop ?? null,
        })
      : null;
  if (paymentMethod === "stripe") {
    // "stale" both ways, so the page reloads and shows what the server sees: a
    // box the buyer was never shown, or a renewal they agreed to that no longer
    // comes with this order.
    if (sentence !== null && !input.renewalConsent) {
      return { ok: false, code: "stale", message: NO_CONSENT };
    }
    if ((input.renewalConsent || null) !== sentence) {
      return { ok: false, code: "stale", message: DATES_MOVED };
    }
  }

  const expiresAt = price.complimentary
    ? null
    : new Date(
        Date.now() +
          (manual
            ? settings.payments.manualExpiryDays * 24 * 60 * 60 * 1000
            : settings.payments.stripeUnpaidExpiryHours * 60 * 60 * 1000),
      ).toISOString();

  const created = await createOrderResult(admin, {
    userId: user.id,
    product,
    snapshot: snapshotProduct(product),
    origin: "customer",
    listPriceCents: draft.quote.orderListPriceCents,
    discountCents: draft.quote.orderDiscountCents,
    amountCents: price.amountCents,
    paymentMethod,
    paymentStatus: manual ? "awaiting_confirmation" : "unpaid",
    expiresAt,
    couponId: coupon?.id ?? null,
    couponCode: coupon?.code ?? null,
    context: {
      ...terms,
      renewalConsent: sentence === null ? null : { at: new Date().toISOString(), sentence },
    },
    intake: { kind: "membership", contact: "email" },
    createdActor: "system",
    createdTitle: "Order placed",
  });
  if (!created.ok) {
    // A second request can pass the check above while the first is writing; the
    // unique index then refuses it, and it goes to the order that was placed.
    const other = await readOpenOrder(admin, user.id);
    if (other.data) return { ok: true, redirect: orderPath(other.data.id) };
    return refused(created.message);
  }
  const { order } = created;

  if (price.complimentary) {
    const marked = await markPaidIfWon(admin, order, settings, {
      paidVia: coupon ? "coupon" : "complimentary",
      reference: coupon?.code ?? null,
      // No Stripe event names the mode of a free order, so the key in use does. A
      // test one would otherwise count as a member in the figures.
      livemode: { same: true, other: false, unknown: null }[stripeMode(true)],
      actor: "system",
      title: "No payment needed",
      via: coupon ? "coupon" : "complimentary",
    });
    if (!marked.won) {
      // A zero total order left open would hold its code and block the next one.
      const { error } = await admin
        .from("orders")
        .update({
          payment_status: "cancelled",
          fulfillment_status: "cancelled",
          cancelled_at: new Date().toISOString(),
        })
        .eq("id", order.id)
        .in("payment_status", ["unpaid", "awaiting_confirmation"]);
      if (error) console.error("[membership] could not cancel", order.id, error.message);
      else {
        await insertEvent(admin, {
          orderId: order.id,
          kind: "payment_cancelled",
          actor: "system",
          title: "Canceled: the order could not be completed",
        });
      }
      return refused(NOT_PLACED);
    }
    after(marked.followUp);
    return { ok: true, redirect: orderPath(order.id) };
  }

  if (paymentMethod === "stripe") {
    const started = await startStripeCheckout(admin, order, user.email ?? null, settings);
    if (started.kind === "redirect") return { ok: true, redirect: started.url };
    return { ok: true, redirect: orderPath(order.id, "?pay=failed") };
  }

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

export type MembershipQuotePreview =
  | ({ ok: true } & MembershipPreview)
  | { ok: false; message: string };

/**
 * The lines the checkout page draws. Never trusted: the create action quotes
 * again. A typed code has the strict limit, which is what stops codes being
 * guessed; a quote with no code has a generous one, since each costs several reads.
 */
export async function previewMembershipQuoteAction(
  plan: unknown,
  couponCode: unknown,
  reviewAddOn: unknown,
): Promise<MembershipQuotePreview> {
  const parsedPlan = planSchema.safeParse(plan);
  if (!parsedPlan.success || typeof couponCode !== "string") {
    return { ok: false, message: "Check the form and try again." };
  }
  const typed = couponCode.trim() !== "";
  const code = typed ? normalizeCode(couponCode) : null;
  if (typed && !code) return { ok: false, message: BAD_CODE };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in to see your price." };
  const suspended = await suspendedRefusal();
  if (suspended) return { ok: false, message: suspended };

  const admin = createAdminClient();
  const membership = await loadMembershipSettingsStrict(admin).catch(() => null);
  if (!membership) return { ok: false, message: READ_FAILED };
  if (!membership.sales.enabled && !(await getIsAdmin(supabase))) {
    return { ok: false, message: SALES_OFF };
  }

  let coupon: Coupon | null = null;
  if (code) {
    const settings = await loadCommerceSettings(admin, { forSale: true });
    if (!settings.coupons.enabled) return { ok: false, message: BAD_CODE };
    const allowed = await claimRateLimitSlot({
      bucket: "order-coupon-preview",
      max: settings.rateLimits.couponPreviewPerMinute,
      windowSeconds: 60,
    });
    if (!allowed) return { ok: false, message: TOO_MANY_CODES };
    const product = (await loadMembershipProducts(admin))[parsedPlan.data];
    if (!product) return { ok: false, message: PLAN_NOT_SOLD };
    const resolved = await resolveCoupon(admin, code, product, user.id);
    if (!resolved.ok) return { ok: false, message: resolved.message };
    coupon = resolved.coupon;
  } else {
    const allowed = await claimRateLimitSlot({
      bucket: "membership-quote-preview",
      max: QUOTES_PER_MINUTE,
      windowSeconds: 60,
    });
    if (!allowed) return { ok: false, message: TOO_MANY_QUOTES };
  }

  try {
    const drafted = await draftMembership(admin, {
      userId: user.id,
      plan: parsedPlan.data,
      reviewAddOn: reviewAddOnSchema.catch(null).parse(reviewAddOn),
      coupon,
      settings: membership,
      now: new Date(),
    });
    if (!drafted.ok) return drafted;
    return {
      ok: true,
      ...membershipPreview(drafted.draft, {
        plan: parsedPlan.data,
        coupon,
        settings: membership,
      }),
    };
  } catch (err) {
    console.error("[membership] preview failed", err instanceof Error ? err.message : err);
    return { ok: false, message: READ_FAILED };
  }
}
