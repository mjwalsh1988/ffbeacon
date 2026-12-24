/**
 * What a membership costs. The server is the only thing that prices one: the
 * product row gives the list price, and these rules apply in this order.
 *
 *   1. A season pass bought mid-season is reduced (seasons.ts).
 *   2. The coupon is tried on that price. When it alone leaves nothing to pay
 *      (or under the least a card can be charged) the membership is free by
 *      coupon: it includes no review, and the buyer may add one, Basic or
 *      Premium, at its live price less a percentage. The coupon does not come
 *      off the add-on.
 *   3. Otherwise, on a reduced pass the buyer may add the free review back,
 *      which adds the smaller of the reduction and the Basic Review's live
 *      price, and the coupon comes off the two together.
 *   4. Upgrade credit comes off what is left, never more than that.
 *
 * The order stores list = membership price plus add-on and discount = coupon +
 * credit used + waived, so amount = list - discount holds (a CHECK on orders
 * requires it).
 *
 * A renewal is the list price, less the coupon only when the coupon is
 * recurring.
 */

import { discountFor } from "@/lib/commerce/coupons";
import type { MembershipSettings } from "./default-settings";
import { includedReviewFor } from "./perks";
import { addOnPriceCents, type ReviewPrices } from "./review-prices";
import { seasonPassPrice } from "./seasons";
import type { IncludedReview, MembershipPlan } from "./types";

/** The least a card can be charged. */
export const MIN_CHARGE_CENTS = 50;

export type QuoteCoupon = Parameters<typeof discountFor>[0];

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
  /**
   * The review the buyer asked to add. On a reduced season pass that is not
   * free, either kind means the Basic add-back; elsewhere it counts only when
   * the membership is free by coupon.
   */
  reviewAddOn: IncludedReview | null;
  reviewPrices: ReviewPrices;
  coupon: QuoteCoupon | null;
  creditCents: number;
}

export interface MembershipQuote {
  baseCents: number;
  listCents: number;
  seasonReductionCents: number;
  reviewAddOnCents: number;
  /** The add-on bought with a membership that is free by coupon. */
  reviewAddOnKind: IncludedReview | null;
  freeByCoupon: boolean;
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
  const priceCents = listCents - seasonReductionCents;
  const couponOnPrice = coupon ? discountFor(coupon, priceCents) : 0;
  const freeByCoupon = couponOnPrice > 0 && priceCents - couponOnPrice < MIN_CHARGE_CENTS;

  let reviewAddOnKind: IncludedReview | null = null;
  let addBack = false;
  let reviewAddOnCents = 0;
  if (freeByCoupon) {
    const reviewCents = input.reviewAddOn ? input.reviewPrices[input.reviewAddOn] : null;
    if (reviewCents !== null) {
      reviewAddOnKind = input.reviewAddOn;
      reviewAddOnCents = addOnPriceCents(reviewCents, settings.perks.freeAddOnDiscountPercent);
    }
  } else {
    const basic = input.reviewPrices.basic;
    if (plan === "season" && seasonReduced && input.reviewAddOn !== null && basic !== null) {
      addBack = true;
      reviewAddOnCents = Math.max(0, Math.min(seasonReductionCents, basic));
    }
  }

  const baseCents = priceCents + reviewAddOnCents;
  // What the membership leaves to pay; a free one leaves only the add-on.
  let couponDiscountCents = couponOnPrice;
  let due = reviewAddOnCents;
  if (!freeByCoupon) {
    couponDiscountCents = coupon ? discountFor(coupon, baseCents) : 0;
    due = baseCents - couponDiscountCents;
  }
  const creditCents = Math.max(0, Math.min(input.creditCents, due));
  // A card cannot be charged under 50 cents, so a remainder that small is waived.
  const left = due - creditCents;
  const waivedCents =
    (freeByCoupon ? priceCents - couponOnPrice : 0) +
    (left > 0 && left < MIN_CHARGE_CENTS ? left : 0);
  const orderDiscountCents = couponDiscountCents + creditCents + waivedCents;

  return {
    baseCents,
    listCents,
    seasonReductionCents,
    reviewAddOnCents,
    reviewAddOnKind,
    freeByCoupon,
    couponDiscountCents,
    creditCents,
    waivedCents,
    amountCents: baseCents - orderDiscountCents,
    includedReview: includedReviewFor({
      plan,
      seasonReduced,
      reviewAddOn: addBack,
      freeByCoupon,
      addOnKind: reviewAddOnKind,
    }),
    orderListPriceCents: baseCents,
    orderDiscountCents,
  };
}

/** What one renewal costs. A coupon that leaves too little to charge makes it free. */
export function renewalAmount(input: {
  listCents: number;
  coupon: QuoteCoupon | null;
  appliesTo: CouponAppliesTo | null;
}): { listCents: number; amountCents: number } {
  const { listCents, coupon, appliesTo } = input;
  const discount = coupon && appliesTo === "recurring" ? discountFor(coupon, listCents) : 0;
  const left = listCents - discount;
  return { listCents, amountCents: discount > 0 && left < MIN_CHARGE_CENTS ? 0 : left };
}
