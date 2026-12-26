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
import { formatEasternLongDate } from "@/lib/datetime";
import type { MembershipSettings } from "./default-settings";
import { shownReviewCents } from "./credit";
import { planPurchase, type PurchasePlan } from "./eligibility";
import { firstChargeTooFar } from "./first-charge";
import { seasonStopFor } from "./monthly-charges";
import { readCardHold, type CardHold } from "./open-chargebacks";
import { quoteMembership, renewalAmount, type MembershipQuote } from "./pricing";
import { reviewCodeLifeSentence } from "./review-code-life";
import type { RenewalConsent } from "./consent";
import {
  addOnOffers,
  readReviewPrices,
  type AddOnOffer,
  type ReviewPrices,
} from "./review-prices";
import {
  gapWords,
  monthlyChoiceText,
  type MonthlyChoice,
  type MonthlyEnding,
  type MonthlySwitch,
  type SeasonStop,
} from "./season-switch";
import { seasonWindow } from "./seasons";
import {
  loadLiveSubscription,
  loadPeriodPayments,
  loadPeriods,
  type LiveSubscription,
  type PeriodPayment,
} from "./store";
import type {
  CreditDispute,
  IncludedReview,
  MembershipContext,
  MembershipPeriod,
  MembershipPlan,
} from "./types";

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
  /** The disputed payments the credit already leaves out. */
  creditDisputes?: CreditDispute[];
}

export type MembershipDrafted =
  | { ok: true; draft: MembershipDraft }
  | { ok: false; message: string };

/** The rows every plan is priced from. */
export interface MembershipFacts {
  products: Partial<Record<MembershipPlan, Product>>;
  periods: MembershipPeriod[];
  periodPayments: Record<string, PeriodPayment>;
  liveSubscription: LiveSubscription | null;
  reviewPrices: ReviewPrices;
  /** Read only beside a renewal that is off (planPurchase). */
  cardHold?: CardHold;
}

/** One read of an account's rows, however many plans are then priced from them. */
export async function loadMembershipFacts(
  admin: Client,
  userId: string,
  settings: MembershipSettings,
): Promise<MembershipFacts> {
  const [products, [periods, periodPayments], liveSubscription, reviewPrices] = await Promise.all([
    loadMembershipProducts(admin),
    loadPeriods(admin, userId).then(
      async (rows) => [rows, await loadPeriodPayments(admin, rows)] as const,
    ),
    loadLiveSubscription(admin, userId),
    readReviewPrices(admin, settings),
  ]);
  const cardHold = liveSubscription?.cancelAtPeriodEnd ? await readCardHold(admin, userId) : null;
  return { products, periods, periodPayments, liveSubscription, reviewPrices, cardHold };
}

interface DraftArgs {
  plan: MembershipPlan;
  reviewAddOn: IncludedReview | null;
  coupon: Coupon | null;
  settings: MembershipSettings;
  now: Date;
}

export async function draftMembership(
  admin: Client,
  args: DraftArgs & { userId: string },
): Promise<MembershipDrafted> {
  return draftFromFacts(await loadMembershipFacts(admin, args.userId, args.settings), args);
}

/** One plan priced from rows already read. It reads nothing itself. */
export function draftFromFacts(facts: MembershipFacts, args: DraftArgs): MembershipDrafted {
  const { plan, settings, now, coupon } = args;
  const { periods, periodPayments, liveSubscription, reviewPrices } = facts;
  const product = facts.products[plan];
  if (!product) return { ok: false, message: PLAN_NOT_SOLD };

  const purchase = planPurchase({
    plan,
    periods,
    periodPayments,
    liveSubscription,
    now,
    settings,
    cardHold: facts.cardHold,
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
    draft: {
      product,
      purchase,
      quote,
      addOnOffers: offers,
      basicReviewCents: reviewPrices.basic,
      creditDisputes: purchase.replacesPeriodIds.flatMap((id) => periodPayments[id]?.disputes ?? []),
    },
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

/**
 * The kept choice, worded for an order that has moved to PayPal or Venmo. Only
 * month-end changes: monthly stops when the payment is confirmed, so a charge due
 * before then still happens. `monthly` is null when the renewal it was chosen for
 * no longer has a charge to name.
 */
export function monthlyEndingByHand(
  context: MembershipContext,
  monthly: MonthlySwitch | null,
): MonthlyEnding | null {
  const ending = context.monthlyEnding ?? null;
  if (ending?.choice !== "month-end") return ending;
  if (monthly?.subscriptionId === ending.subscriptionId) {
    return { ...ending, text: monthlyChoiceText("month-end", monthly, true) };
  }
  const starts = context.windowStartsAt
    ? ` Your season pass starts ${formatEasternLongDate(context.windowStartsAt)}.`
    : "";
  return {
    ...ending,
    text: `Monthly stops when we confirm your payment. If a monthly charge is due before then, that charge still happens and adds a month of access.${starts}`,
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
  const usedReviewCents = shownReviewCents(quote.amountCents, purchase.usedReviewCents);
  // A total with no renewal is paid by hand, or is nothing and paid at once.
  const manual = !autoRenew && quote.amountCents > 0;
  const ending = monthlyEnding(purchase.monthlySwitch, args.monthlyChoice, manual);
  const startsAt = purchase.window.startsAt.toISOString();
  const endsAt = purchase.window.endsAt.toISOString();
  const renewsAt =
    plan === "season" && purchase.seasonYear !== null
      ? seasonWindow(purchase.seasonYear + 1, settings).startsAt.toISOString()
      : endsAt;
  const fullRenewalCents = autoRenew
    ? renewalAmount({
        listCents: product.price_cents,
        coupon,
        appliesTo: coupon?.applies_to ?? null,
      }).amountCents
    : null;
  const seasonStop = purchase.heldSeasonStartsAt
    ? seasonStopFor({
        monthEndsAt: endsAt,
        seasonStartsAt: purchase.heldSeasonStartsAt,
        renewalCents: fullRenewalCents,
      })
    : null;
  // A month that leaves nothing to bill before the held season pass is one payment.
  // So is a purchase whose first renewal is further ahead than Stripe accepts.
  const renews =
    autoRenew && (!seasonStop || seasonStop.charges.length > 0) && !firstChargeTooFar(renewsAt);
  return {
    kind: "membership",
    plan,
    renewal: false,
    autoRenew: renews,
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
    ...(quote.creditCents > 0 && draft.creditDisputes?.length
      ? { creditDisputes: draft.creditDisputes }
      : {}),
    ...(usedReviewCents > 0 ? { usedReviewCents } : {}),
    includedReview: quote.includedReview,
    upgradeFromPlan: purchase.upgradeFromPlan,
    replacesPeriodIds: purchase.replacesPeriodIds,
    renewsAt: renews ? renewsAt : null,
    renewalCents: renews ? fullRenewalCents : null,
    ...(seasonStop ? { seasonStop } : {}),
    // A payment confirmed by hand starts when it is confirmed, so its dates are
    // not known yet. The grant writes the full summary once it is paid.
    summary: autoRenew ? membershipSummary(plan, startsAt, endsAt) : membershipPlanName(plan),
    replacesSubscriptionId:
      purchase.replacesRenewal?.subscriptionId ??
      (ending?.choice === "month-end" ? ending.subscriptionId : null),
    monthlyEnding: ending,
    renewalConsent: renews ? (args.renewalConsent ?? null) : null,
  };
}

export interface MembershipPreview {
  kind: "purchase" | "extend" | "upgrade";
  lines: Array<{ label: string; value: string }>;
  amountCents: number;
  creditCents: number;
  /** What a used included review took off creditCents. */
  usedReviewCents?: number;
  startsAt: string;
  endsAt: string;
  windowWords: string;
  /** What a card payment would do at the end. */
  cardRenewalSentence: string;
  includedReview: MembershipContext["includedReview"];
  /** When a review code bought here expires, said once beside the choices. */
  reviewCodeLife: string;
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
  /** Set when a season pass renewal the buyer turned off can no longer be turned back on. */
  endsPassRenewal?: boolean;
  /**
   * The days without access before a season pass starts when monthly just stops,
   * its last charge being too small to make. Such as "no access on July 31, 2027".
   */
  monthlyGapWords?: string | null;
  /** Set on monthly that stops for a season pass the buyer already holds. */
  seasonStop?: SeasonStop | null;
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
    usedReviewCents: context.usedReviewCents,
    startsAt,
    endsAt,
    windowWords: accessWindowWords(startsAt, endsAt),
    cardRenewalSentence: renewalSentence(context),
    includedReview: context.includedReview,
    reviewCodeLife: reviewCodeLifeSentence(args.settings, new Date(), "The review code"),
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
    ...(draft.purchase.endsPassRenewal ? { endsPassRenewal: true } : {}),
    monthlyGapWords: draft.purchase.monthlyAccessEndsAt
      ? gapWords(draft.purchase.monthlyAccessEndsAt, startsAt)
      : null,
    seasonStop: context.seasonStop ?? null,
  };
}
