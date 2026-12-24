/**
 * Changing plans, and the credit an upgrade gives.
 *
 * An upgrade takes effect at once and credits the unused part, by time, of what
 * was actually paid. What was paid covers the window from the payment or the
 * start, whichever is later: a season pass bought in December paid for December
 * on, though its period starts in August. Each paid item is rounded down on its
 * own, one that has not started is credited in full, and one that has ended is
 * worth nothing. A downgrade waits for the end of the period and credits nothing.
 *
 * A season pass whose included review has been used is credited less that review's
 * value. It comes off that pass's own credit, after the unused time is worked out,
 * and never takes it below zero.
 *
 * Which periods are credited at all is eligibility.ts's rule (only ones the
 * upgrade ends), and what counts as paid for them is store.ts's (never a review).
 */

import { formatMoney } from "@/lib/commerce/constants";
import { PLAN_RANK, type MembershipPlan } from "./types";

export function isUpgrade(from: MembershipPlan, to: MembershipPlan): boolean {
  return PLAN_RANK[to] > PLAN_RANK[from];
}

export function isDowngrade(from: MembershipPlan, to: MembershipPlan): boolean {
  return PLAN_RANK[to] < PLAN_RANK[from];
}

export interface CreditItem {
  startsAt: string | Date;
  endsAt: string | Date;
  /** When it was paid for; without it the whole window counts. */
  paidAt?: string | Date | null;
  /** What was paid for this window after every discount, less any refund. */
  netPaidCents: number;
  /** The value of the review this window included, once it has been used. */
  usedReviewCents?: number;
}

export interface UpgradeCredit {
  creditCents: number;
  /** What used reviews took off, already out of creditCents. */
  usedReviewCents: number;
}

/** What to say a used review took off: nothing when there is nothing left to pay. */
export function shownReviewCents(amountCents: number, usedReviewCents: number): number {
  return amountCents > 0 ? usedReviewCents : 0;
}

/** Why the credit is smaller than the unused time alone would give, or "". */
export function usedReviewSentence(quote: {
  creditCents: number;
  usedReviewCents?: number;
  upgradeFromPlan?: MembershipPlan | null;
}): string {
  if (!quote.usedReviewCents) return "";
  const from = quote.upgradeFromPlan ?? "season";
  const old = from === "season" ? "season pass" : `${from} plan`;
  const used = `You have used the team review your ${old} came with`;
  return quote.creditCents > 0
    ? `${used}, so its value, ${formatMoney(quote.usedReviewCents)}, is already taken off your credit.`
    : `${used}, and its value uses up the credit for your unused time.`;
}

export function upgradeCredit(items: CreditItem[], now: Date): UpgradeCredit {
  const total: UpgradeCredit = { creditCents: 0, usedReviewCents: 0 };
  for (const item of items) {
    const startsAt = Math.max(
      new Date(item.startsAt).getTime(),
      item.paidAt ? new Date(item.paidAt).getTime() : -Infinity,
    );
    const endsAt = new Date(item.endsAt).getTime();
    const length = endsAt - startsAt;
    const unused = endsAt - Math.max(now.getTime(), startsAt);
    if (length <= 0 || unused <= 0 || item.netPaidCents <= 0) continue;
    // Multiply before dividing so a whole fraction stays exact.
    const forTime = Math.floor((item.netPaidCents * unused) / length);
    const usedReviewCents = Math.min(forTime, Math.max(0, item.usedReviewCents ?? 0));
    total.creditCents += forTime - usedReviewCents;
    total.usedReviewCents += usedReviewCents;
  }
  return total;
}
