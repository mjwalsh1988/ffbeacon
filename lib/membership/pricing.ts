/**
 * What a membership costs. The server is the only thing that prices one: the
 * product row gives the list price, and these rules apply in this order.
 *
 *   1. A season pass bought mid-season is reduced (seasons.ts).
 *   2. On a reduced pass the buyer may add the free review back, which adds the
 *      smaller of the reduction and the Basic Review's live price.
 *   3. The result is the base price. The coupon comes off the base.
 *   4. Upgrade credit comes off what is left, never more than that.
 *
 * The order stores list = base and discount = coupon + credit used, so
 * amount = list - discount holds (a CHECK on orders requires it).
 *
 * A renewal is the list price, less the coupon only when the coupon is
 * recurring.
 */

import { discountFor } from "@/lib/commerce/coupons";
import type { MembershipSettings } from "./default-settings";
import { includedReviewFor } from "./perks";
import { seasonPassPrice } from "./seasons";
import type { IncludedReview, MembershipPlan } from "./types";

/** The least a card can be charged. */
export const MIN_CHARGE_CENTS = 50;

export type QuoteCoupon =Parameters<typeof discountFor>[0];

/** "first" takes off the first payment only, "recurring" every renewal too. */
export type CouponAppliesTo = "first" | "recurring";

export interface QuoteInput {
  plan: MembershipPlan;
  /** The product's price. */
  listCents: number;
  now: Date;
  /** Required for a season pass; ignored for the other plans. */
  seasonYear: number | null;
  settings: MembershipSettings;
  includeReviewAddOn: boolean;
  basicReviewPriceCents: number;
  coupon: QuoteCoupon | null;
  creditCents: number;
}

export interface MembershipQuote {
  baseCents: number;
  listCents: number;
  seasonReductionCents: number;
  reviewAddOnCents: number;
  couponDiscountCents: number;
  /** The part of the credit actually used. */
  creditCents: number;
  /** A remainder too small to charge, taken off so the total is zero. */
  waivedCents: number;
  amountCents: number;
  includedReview: IncludedReview | null;
  orderListPriceCents: number;
  orderDiscountCents: number;
}

/** Null when the plan cannot be bought: a season pass with no season, or an ended one. */
export function quoteMembership(input: QuoteInput): MembershipQuote | null {
  const { plan, listCents, now, seasonYear, settings, coupon } = input;

  let seasonReductionCents = 0;
  if (plan === "season") {
    if (seasonYear == null) return null;
    const price = seasonPassPrice(listCents, now, seasonYear, settings);
    if (!price) return null;
    seasonReductionCents = price.reductionCents;
  }

  const seasonReduced = seasonReductionCents > 0;
  const reviewAddOn = plan === "season" && seasonReduced && input.includeReviewAddOn;
  const reviewAddOnCents = reviewAddOn
    ? Math.max(0, Math.min(seasonReductionCents, input.basicReviewPriceCents))
    : 0;

  const baseCents = listCents - seasonReductionCents + reviewAddOnCents;
  const couponDiscountCents = coupon ? discountFor(coupon, baseCents) : 0;
  const creditCents = Math.max(0, Math.min(input.creditCents, baseCents - couponDiscountCents));
  // A card cannot be charged under 50 cents, so a remainder that small is waived.
  const left = baseCents - couponDiscountCents - creditCents;
  const waivedCents = left > 0 && left < MIN_CHARGE_CENTS ? left : 0;
  const orderDiscountCents = couponDiscountCents + creditCents + waivedCents;

  return {
    baseCents,
    listCents,
    seasonReductionCents,
    reviewAddOnCents,
    couponDiscountCents,
    creditCents,
    waivedCents,
    amountCents: baseCents - orderDiscountCents,
    includedReview: includedReviewFor({ plan, seasonReduced, reviewAddOn }),
    orderListPriceCents: baseCents,
    orderDiscountCents,
  };
}

/** What one renewal costs. */
export function renewalAmount(input: {
  listCents: number;
  coupon: QuoteCoupon | null;
  appliesTo: CouponAppliesTo | null;
}): { listCents: number; amountCents: number } {
  const { listCents, coupon, appliesTo } = input;
  const discount = coupon && appliesTo === "recurring" ? discountFor(coupon, listCents) : 0;
  return { listCents, amountCents: listCents - discount };
}
