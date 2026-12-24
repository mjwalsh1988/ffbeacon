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
 * Which periods are credited at all is eligibility.ts's rule (only ones the
 * upgrade ends), and what counts as paid for them is store.ts's (never a review).
 */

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
}

export function upgradeCreditCents(items: CreditItem[], now: Date): number {
  let total = 0;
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
    total += Math.floor((item.netPaidCents * unused) / length);
  }
  return total;
}
