/**
 * The sentence a buyer agrees to before a payment that renews is taken. One
 * function for the checkout box and for the server, which keeps the sentence and
 * the time on the order. Pure and client-safe.
 */

import { formatMoney } from "@/lib/commerce/constants";
import { formatEasternLongDate } from "@/lib/datetime";
import { seasonStopConsent, type SeasonStop } from "./season-switch";
import type { MembershipPlan } from "./types";

/** What an order's context keeps as the record of the agreement. */
export interface RenewalConsent {
  /** ISO instant. */
  at: string;
  sentence: string;
}

/**
 * An agreement worded before checkout took bank payments too. Its order is not paid
 * on those words: the buyer goes back to checkout and agrees to the current ones.
 */
export function agreedToCardOnly(consent: RenewalConsent | null | undefined): boolean {
  return /\bmy card\b/i.test(consent?.sentence ?? "");
}

/**
 * What follows "every" in a renewal: the season pass is charged on its season's
 * first day, which the admin can move, so the day is read from the renewal date.
 */
export function renewsEvery(plan: MembershipPlan, renewsAt: string): string {
  if (plan === "monthly") return "month";
  if (plan === "yearly") return "year";
  return formatEasternLongDate(renewsAt).replace(/, [0-9]{4}$/, "");
}

/** Null when nothing renews, so there is nothing to agree to. */
export function consentSentence(
  plan: MembershipPlan,
  quote: {
    amountCents: number;
    renewsAt: string | null;
    renewalCents: number | null;
    seasonStop?: SeasonStop | null;
  },
): string | null {
  if (quote.amountCents === 0 || !quote.renewsAt || quote.renewalCents === null) return null;
  // Monthly that stops for a season pass is not agreed to "until I cancel".
  if (quote.seasonStop) return seasonStopConsent(quote.seasonStop, quote.renewalCents);
  // A code that covers every renewal leaves no amount to agree to.
  if (quote.renewalCents === 0) {
    return `I agree that this plan renews free with my code on ${formatEasternLongDate(quote.renewsAt)} and every ${renewsEvery(plan, quote.renewsAt)} after that until I cancel. Nothing is charged for these renewals.`;
  }
  return `I agree that ${formatMoney(quote.renewalCents)} will be charged to my payment method on ${formatEasternLongDate(quote.renewsAt)} and every ${renewsEvery(plan, quote.renewsAt)} after that until I cancel.`;
}
