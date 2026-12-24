/**
 * What a membership order would be right now: the eligibility, the price and the
 * context it stores. The create action, the preview and the reopen check all
 * come through here, so they cannot price a plan three ways.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  accessWindowWords,
  membershipPriceLines,
  membershipPlanName,
  membershipSummary,
  renewalSentence,
} from "@/lib/commerce/describe";
import { loadMembershipProducts } from "@/lib/commerce/products";
import type { Coupon, Product } from "@/lib/commerce/types";
import type { MembershipSettings } from "./default-settings";
import { planPurchase, type PurchasePlan } from "./eligibility";
import { quoteMembership, renewalAmount, type MembershipQuote } from "./pricing";
import type { RenewalConsent } from "./consent";
import { addOnOffers, readReviewPrices, type AddOnOffer } from "./review-prices";
import {
  gapWords,
  monthlyChoiceText,
  type MonthlyChoice,
  type MonthlyEnding,
  type MonthlySwitch,
} from "./season-switch";
import { seasonWindow } from "./seasons";
import { loadLiveSubscription, loadPeriodPayments, loadPeriods } from "./store";
import type { IncludedReview, MembershipContext, MembershipPlan } from "./types";

type Client = SupabaseClient<Database>;

export const PLAN_NOT_SOLD = "That plan is not on sale right now.";

export interface MembershipDraft {
  product: Product;
  purchase: Extract<PurchasePlan, { ok: true }>;
  quote: MembershipQuote;
  /** Filled only when the membership is free by coupon. */
  addOnOffers: AddOnOffer[];
  /** The Basic Review's live price, or null when it is off sale. */
  basicReviewCents: number | null;
}

export async function draftMembership(
  admin: Client,
  args: {
    userId: string;
    plan: MembershipPlan;
    reviewAddOn: IncludedReview | null;
    coupon: Coupon | null;
    settings: MembershipSettings;
    now: Date;
  },
): Promise<{ ok: true; draft: MembershipDraft } | { ok: false; message: string }> {
  const { userId, plan, settings, now, coupon } = args;
  const product = (await loadMembershipProducts(admin))[plan];
  if (!product) return { ok: false, message: PLAN_NOT_SOLD };

  const periods = await loadPeriods(admin, userId);
  const [periodPayments, liveSubscription, reviewPrices] = await Promise.all([
    loadPeriodPayments(admin, periods),
    loadLiveSubscription(admin, userId),
    readReviewPrices(admin, settings),
  ]);
  const purchase = planPurchase({
    plan,
    periods,
    periodPayments,
    liveSubscription,
    now,
    settings,
  });
  if (!purchase.ok) return { ok: false, message: purchase.message };

  const quote = quoteMembership({
    plan,
    listCents: product.price_cents,
    now,
    seasonYear: purchase.seasonYear,
    settings,
    reviewAddOn: args.reviewAddOn,
    reviewPrices,
    coupon,
    creditCents: purchase.creditCents,
  });
  if (!quote) return { ok: false, message: PLAN_NOT_SOLD };
  const offers = quote.freeByCoupon
    ? addOnOffers(reviewPrices, settings.perks.freeAddOnDiscountPercent)
    : [];
  return {
    ok: true,
    draft: { product, purchase, quote, addOnOffers: offers, basicReviewCents: reviewPrices.basic },
  };
}

/** The choice as the order keeps it, or null when there was nothing to choose. */
function monthlyEnding(
  monthly: MonthlySwitch | null,
  choice: MonthlyChoice | null | undefined,
  manual: boolean,
): MonthlyEnding | null {
  if (!monthly || !choice) return null;
  return {
    choice,
    subscriptionId: monthly.subscriptionId,
    stopsAt: choice === "until-season" ? monthly.stopsAt : null,
    text: monthlyChoiceText(choice, monthly, manual),
  };
}

export function membershipContext(
  draft: MembershipDraft,
  args: {
    plan: MembershipPlan;
    autoRenew: boolean;
    coupon: Coupon | null;
    settings: MembershipSettings;
    /** Required by the caller whenever the draft has a monthlySwitch. */
    monthlyChoice?: MonthlyChoice | null;
    renewalConsent?: RenewalConsent | null;
  },
): MembershipContext {
  const { purchase, quote, product } = draft;
  const { plan, autoRenew, coupon, settings } = args;
  // A total with no renewal is paid by hand, or is nothing and paid at once.
  const manual = !autoRenew && quote.amountCents > 0;
  const ending = monthlyEnding(purchase.monthlySwitch, args.monthlyChoice, manual);
  const startsAt = purchase.window.startsAt.toISOString();
  const endsAt = purchase.window.endsAt.toISOString();
  const renewsAt =
    plan === "season" && purchase.seasonYear !== null
      ? seasonWindow(purchase.seasonYear + 1, settings).startsAt.toISOString()
      : endsAt;
  return {
    kind: "membership",
    plan,
    renewal: false,
    autoRenew,
    seasonYear: purchase.seasonYear,
    windowStartsAt: startsAt,
    windowEndsAt: endsAt,
    listCents: quote.listCents,
    seasonReductionCents: quote.seasonReductionCents,
    reviewAddOnCents: quote.reviewAddOnCents,
    reviewAddOnKind: quote.reviewAddOnKind,
    freeByCoupon: quote.freeByCoupon,
    couponDiscountCents: quote.couponDiscountCents,
    creditCents: quote.creditCents,
    includedReview: quote.includedReview,
    upgradeFromPlan: purchase.upgradeFromPlan,
    replacesPeriodIds: purchase.replacesPeriodIds,
    renewsAt: autoRenew ? renewsAt : null,
    renewalCents: autoRenew
      ? renewalAmount({
          listCents: product.price_cents,
          coupon,
          appliesTo: coupon?.applies_to ?? null,
        }).amountCents
      : null,
    // A payment confirmed by hand starts when it is confirmed, so its dates are
    // not known yet. The grant writes the full summary once it is paid.
    summary: autoRenew ? membershipSummary(plan, startsAt, endsAt) : membershipPlanName(plan),
    replacesSubscriptionId:
      purchase.replacesRenewal?.subscriptionId ??
      (ending?.choice === "month-end" ? ending.subscriptionId : null),
    monthlyEnding: ending,
    renewalConsent: autoRenew ? (args.renewalConsent ?? null) : null,
  };
}

export interface MembershipPreview {
  kind: "purchase" | "extend" | "upgrade";
  lines: Array<{ label: string; value: string }>;
  amountCents: number;
  creditCents: number;
  startsAt: string;
  endsAt: string;
  windowWords: string;
  /** What a card payment would do at the end. */
  cardRenewalSentence: string;
  includedReview: MembershipContext["includedReview"];
  seasonReductionCents: number;
  freeByCoupon: boolean;
  addOnOffers: AddOnOffer[];
  /** The parts of the total, for the checkout's own summary rows. */
  listCents: number;
  reviewAddOnCents: number;
  reviewAddOnKind: MembershipContext["includedReview"];
  couponDiscountCents: number;
  waivedCents: number;
  basicReviewCents: number | null;
  upgradeFromPlan: MembershipPlan | null;
  seasonYear: number | null;
  /** False when access starts later than the moment of payment. */
  startsNow: boolean;
  /** What a card payment would renew at, and when. */
  renewsAt: string | null;
  renewalCents: number | null;
  couponRecurring: boolean;
  /** Set when the buyer must choose what happens to their monthly renewal. */
  monthlySwitch: MonthlySwitch | null;
  /** The running renewal of a smaller plan that stops when this is paid. */
  endsRenewalOf: MembershipPlan | null;
  /**
   * The days without access before a season pass starts when monthly just stops,
   * its last charge being too small to make. Such as "no access on July 31, 2027".
   */
  monthlyGapWords?: string | null;
}

export function membershipPreview(
  draft: MembershipDraft,
  args: { plan: MembershipPlan; coupon: Coupon | null; settings: MembershipSettings },
): MembershipPreview {
  // A zero total takes no card, so nothing renews.
  const context = membershipContext(draft, { ...args, autoRenew: draft.quote.amountCents > 0 });
  const startsAt = context.windowStartsAt as string;
  const endsAt = context.windowEndsAt as string;
  return {
    kind: draft.purchase.kind,
    lines: membershipPriceLines({
      context,
      amount_cents: draft.quote.amountCents,
      discount_cents: draft.quote.orderDiscountCents,
      coupon_code: args.coupon?.code ?? null,
    }),
    amountCents: draft.quote.amountCents,
    creditCents: draft.quote.creditCents,
    startsAt,
    endsAt,
    windowWords: accessWindowWords(startsAt, endsAt),
    cardRenewalSentence: renewalSentence(context),
    includedReview: context.includedReview,
    seasonReductionCents: context.seasonReductionCents,
    freeByCoupon: draft.quote.freeByCoupon,
    addOnOffers: draft.addOnOffers,
    listCents: context.listCents,
    reviewAddOnCents: context.reviewAddOnCents,
    reviewAddOnKind: draft.quote.reviewAddOnKind,
    couponDiscountCents: draft.quote.couponDiscountCents,
    waivedCents: draft.quote.waivedCents,
    basicReviewCents: draft.basicReviewCents,
    upgradeFromPlan: context.upgradeFromPlan,
    seasonYear: context.seasonYear,
    startsNow: draft.purchase.window.startsAt.getTime() <= Date.now(),
    renewsAt: context.renewsAt,
    renewalCents: context.renewalCents,
    couponRecurring: args.coupon?.applies_to === "recurring",
    monthlySwitch: draft.purchase.monthlySwitch,
    endsRenewalOf: draft.purchase.replacesRenewal?.renewing
      ? draft.purchase.replacesRenewal.plan
      : null,
    monthlyGapWords: draft.purchase.monthlyAccessEndsAt
      ? gapWords(draft.purchase.monthlyAccessEndsAt, startsAt)
      : null,
  };
}
