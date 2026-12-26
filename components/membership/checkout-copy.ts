/**
 * The words and summary rows of the Beacon Plus checkout (design section 2),
 * worked out from a server quote. Pure and client-safe. Nothing here prices
 * anything: every amount comes from the quote, this only says it.
 */

import { formatMoney } from "@/lib/commerce/constants";
import { formatEasternLongDate } from "@/lib/datetime";
import type { MembershipPreview } from "@/lib/membership/checkout";
import { renewsEvery } from "@/lib/membership/consent";
import { usedReviewSentence } from "@/lib/membership/credit";
import { hoursWords } from "@/lib/membership/default-settings";
import {
  monthlyChoiceText,
  oneMonthBeforeSeasonText,
  seasonStopText,
  type MonthlyChoice,
} from "@/lib/membership/season-switch";
import type { IncludedReview, MembershipPlan } from "@/lib/membership/types";

export type CheckoutMethod = "stripe" | "paypal" | "venmo";

export const PLAN_LABEL: Record<MembershipPlan, string> = {
  monthly: "Monthly",
  season: "Season pass",
  yearly: "Yearly",
};

export const PLAN_IN_SENTENCE: Record<MembershipPlan, string> = {
  monthly: "monthly",
  season: "season pass",
  yearly: "yearly",
};

const PLAN_NAME: Record<MembershipPlan, string> = {
  monthly: "monthly plan",
  season: "season pass",
  yearly: "yearly plan",
};

export const REVIEW_NAME: Record<IncludedReview, string> = {
  basic: "Basic Review",
  premium: "Premium Review",
};

/** Buying a membership never orders a review: it gives a code to order one with. */
export const REVIEW_CODE_NOTE = "We email you the code, and you order the review when you want it.";

export const isManual = (method: CheckoutMethod | null): boolean =>
  method === "paypal" || method === "venmo";

/** The last full day of access: the end is exclusive. */
export function throughDate(endsAt: string): string {
  return formatEasternLongDate(new Date(Date.parse(endsAt) - 1).toISOString());
}

/** One plan's radio: its name and price, then its dates and its review. */
export interface PlanChoice {
  plan: MembershipPlan;
  title: string;
  access: string;
  review: string | null;
  /** True when the review line promises a code, so its expiry is said under the choices. */
  givesCode: boolean;
}

export function planChoice(
  plan: MembershipPlan,
  quote: MembershipPreview,
  reviewPrices: Record<IncludedReview, number | null>,
): PlanChoice {
  const price = formatMoney(quote.listCents - quote.seasonReductionCents);
  const start = formatEasternLongDate(quote.startsAt);
  const through = throughDate(quote.endsAt);
  let access: string;
  if (plan === "monthly") {
    access = `Access from ${quote.startsNow ? "today" : start}, one month at a time.`;
    if (quote.seasonStop) {
      access += ` You already have a season pass, which starts ${formatEasternLongDate(quote.seasonStop.seasonStartsAt)}. Monthly does not renew past that day.`;
    }
  } else {
    access = `Access from ${quote.startsNow ? "today" : start} through ${through}.`;
  }

  let review: string | null = null;
  let givesCode = false;
  if (plan === "season" && quote.seasonReductionCents > 0) {
    review = "A reduced pass does not include a team review.";
    if (quote.basicReviewCents !== null) {
      const addOn = formatMoney(Math.min(quote.seasonReductionCents, quote.basicReviewCents));
      review += ` You can add a Basic Review at checkout for ${addOn}.`;
    }
  } else if (plan !== "monthly") {
    const kind: IncludedReview = plan === "yearly" ? "premium" : "basic";
    const cents = reviewPrices[kind];
    if (cents !== null) {
      givesCode = true;
      review = `Comes with a code for one ${REVIEW_NAME[kind]}, sold on its own for ${formatMoney(cents)}. ${REVIEW_CODE_NOTE}`;
    }
  }
  return { plan, title: `${PLAN_LABEL[plan]}, ${price}`, access, review, givesCode };
}

export function accessSentence(
  plan: MembershipPlan,
  quote: MembershipPreview,
  method: CheckoutMethod | null,
): string {
  const through = throughDate(quote.endsAt);
  const start = formatEasternLongDate(quote.startsAt);
  const manual = quote.amountCents > 0 && isManual(method);
  if (manual && quote.startsNow) {
    if (plan === "season") {
      return `Access from the time we confirm your payment through ${through}.`;
    }
    return `Access for one ${plan === "monthly" ? "month" : "year"} from the time we confirm your payment.`;
  }
  return quote.startsNow
    ? `Access from today through ${through}.`
    : `Access from ${start} through ${through}.`;
}

/** What brought a total to zero: the code, the credit for an earlier plan, or both. */
export function coverSentence(quote: MembershipPreview): string {
  if (quote.couponDiscountCents === 0) return "Your credit covers this period.";
  if (quote.creditCents === 0) return "Your code covers this period.";
  return "Your code and credit cover this period.";
}

/** The line under the page title for a move to a bigger plan. */
export function upgradeDescription(quote: MembershipPreview, method: CheckoutMethod | null): string {
  const byHand = quote.amountCents > 0 && isManual(method);
  let starts = `on ${formatEasternLongDate(quote.startsAt)}`;
  if (quote.startsNow) starts = byHand ? "when we confirm your payment" : "today";
  // Time a code paid for is worth no credit, so nothing comes off the price.
  const credit =
    quote.creditCents > 0 && quote.upgradeFromPlan
      ? ` What is left of your ${PLAN_NAME[quote.upgradeFromPlan]} comes off the price.`
      : "";
  const review = usedReviewSentence(quote);
  return `Your new plan starts ${starts}.${credit}${review ? ` ${review}` : ""}`;
}

export function renewalSentence(
  plan: MembershipPlan,
  quote: MembershipPreview,
  method: CheckoutMethod | null,
): string {
  const stop = quote.seasonStop;
  // Monthly bought by an account that already holds a coming season pass.
  const pass = (monthEndsAt: string | null) =>
    stop ? ` ${oneMonthBeforeSeasonText(stop, monthEndsAt)}` : "";
  if (quote.amountCents === 0) {
    return `${coverSentence(quote)} No card is needed and the plan does not renew.${pass(null)}`;
  }
  if (isManual(method) || !quote.renewsAt || quote.renewalCents === null) {
    // A month paid by hand starts when it is confirmed, so its end is not known.
    const runsPast = stop && Date.parse(quote.endsAt) > Date.parse(stop.seasonStartsAt);
    return `This is one payment. It does not renew.${pass(isManual(method) && !runsPast ? null : quote.endsAt)}`;
  }
  if (stop) {
    return `${seasonStopText(stop)} Cancel any time in My Beacon. You keep access through the last day you paid for.`;
  }
  const date = formatEasternLongDate(quote.renewsAt);
  if (quote.renewalCents === 0) {
    return `Renews ${date} free with your code, then every ${renewsEvery(plan, quote.renewsAt)} until you cancel. Nothing is charged for these renewals. Cancel any time in My Beacon.`;
  }
  const amount = formatMoney(quote.renewalCents);
  return `Renews ${date} at ${amount}, then every ${renewsEvery(plan, quote.renewsAt)} until you cancel. Cancel any time in My Beacon. You keep access through the last day you paid for.`;
}

/** The words beside the required box for a renewing card payment. */
export { consentSentence } from "@/lib/membership/consent";

/** What happens to the renewal the reader already has, for the summary. */
export function earlierRenewalSentence(
  quote: MembershipPreview,
  choice: MonthlyChoice | null,
  method: CheckoutMethod | null,
): string {
  const manual = quote.amountCents > 0 && isManual(method);
  if (quote.monthlySwitch) {
    if (!choice) return "";
    return `Your monthly plan: ${monthlyChoiceText(choice, quote.monthlySwitch, manual)}`;
  }
  const sentences: string[] = [];
  if (quote.endsRenewalOf) {
    const name = PLAN_IN_SENTENCE[quote.endsRenewalOf];
    sentences.push(
      manual
        ? `Your ${name} renewal stops when we confirm your payment. A charge due before then still happens.`
        : `Your ${name} renewal stops when this order goes through, and you are not charged for it again.`,
    );
  }
  if (quote.endsPassRenewal) {
    sentences.push(
      `Your season pass renewal is off. It ends for good ${manual ? "when we confirm your payment" : "when this order goes through"}, and you cannot turn it back on after that.`,
    );
    if (quote.seasonStop) sentences.push("You keep the season pass you have already paid for.");
  }
  if (quote.monthlyGapWords) {
    sentences.push(
      `You have ${quote.monthlyGapWords}. Your season pass starts ${formatEasternLongDate(quote.startsAt)}.`,
    );
  }
  return sentences.join(" ");
}

/** The note under the payment choices while PayPal or Venmo is picked. */
export function manualNote(
  plan: MembershipPlan,
  quote: MembershipPreview,
  activationHours: number,
  method: CheckoutMethod | null,
): string {
  let middle: string;
  if (plan === "season") {
    middle = quote.startsNow
      ? `Your pass still ends ${throughDate(quote.endsAt)}.`
      : `Your pass starts ${formatEasternLongDate(quote.startsAt)}.`;
  } else {
    const period = plan === "monthly" ? "month" : "year";
    middle = quote.startsNow
      ? `Your ${period} counts from the moment we confirm it.`
      : `Your ${period} starts ${formatEasternLongDate(quote.startsAt)}.`;
  }
  const word = method === "venmo" ? "Venmo" : "PayPal";
  // No reminder goes out for a month with a season pass after it.
  const reminder = quote.seasonStop ? "" : " We will email you before it ends so you can pay again.";
  const wait = quote.startsNow
    ? `so access can take up to ${hoursWords(activationHours)} to start`
    : `which can take up to ${hoursWords(activationHours)}`;
  return `We confirm ${word} payments by hand, ${wait}. ${middle}${reminder}`;
}

export interface SummaryRow {
  label: string;
  value: string;
  /** A minus amount, which is followed by "off" for a screen reader. */
  off: boolean;
}

export function summaryRows(
  plan: MembershipPlan,
  quote: MembershipPreview,
  code: string,
): SummaryRow[] {
  const rows: SummaryRow[] = [
    { label: `Beacon Plus ${PLAN_LABEL[plan]}`, value: formatMoney(quote.listCents), off: false },
  ];
  const less = (label: string, cents: number) => {
    if (cents > 0) rows.push({ label, value: `-${formatMoney(cents)}`, off: true });
  };
  less("Part of the season has passed", quote.seasonReductionCents);
  if (quote.reviewAddOnCents > 0 || quote.reviewAddOnKind) {
    rows.push({
      label: `${REVIEW_NAME[quote.reviewAddOnKind ?? "basic"]} code`,
      value: formatMoney(quote.reviewAddOnCents),
      off: false,
    });
  }
  less(code ? `Code ${code}` : "Code", quote.couponDiscountCents);
  less("Small balance waived", quote.waivedCents);
  const old = quote.upgradeFromPlan ? PLAN_IN_SENTENCE[quote.upgradeFromPlan] : "plan";
  const review = quote.usedReviewCents
    ? `, after ${formatMoney(quote.usedReviewCents)} for the included review you used`
    : "";
  less(`Credit for unused ${old} time${review}`, quote.creditCents);
  return rows;
}

/**
 * What the applied code does to this quote. The renewal is its own amount: a code
 * that recurs takes its share of the full price then, not of a reduced pass.
 */
export function appliedMessage(
  code: string,
  quote: MembershipPreview,
  method: CheckoutMethod | null,
): string {
  let message = `${code} applied: ${formatMoney(quote.couponDiscountCents)} off this payment.`;
  if (quote.amountCents > 0 && quote.renewalCents !== null && !isManual(method)) {
    message +=
      quote.renewalCents === 0
        ? " Renewals are free with this code."
        : ` Renewals are ${formatMoney(quote.renewalCents)}.`;
  }
  if (quote.freeByCoupon) {
    message += " This code makes the membership free, so it includes no team review.";
  }
  return message;
}

export function submitLabel(method: CheckoutMethod | null, totalCents: number): string {
  if (totalCents === 0) return "Start Beacon Plus";
  if (method === "paypal") return "Place order and pay with PayPal";
  if (method === "venmo") return "Place order and pay with Venmo";
  return `Pay ${formatMoney(totalCents)}`;
}
