/**
 * The shapes of Beacon Plus, the paid membership, and the rules they carry.
 *
 * Money and time, each held in the pure modules beside this file and tested:
 *   - Money is cents everywhere. Prices are product rows; nothing here holds one.
 *   - A membership is a set of windows of access (periods). A moment is inside a
 *     window from its start (inclusive) to its end (exclusive).
 *   - Every calendar boundary is midnight America/New_York. Instants are stored
 *     in UTC.
 *   - A revoked period stops giving access at the moment it was revoked.
 *
 * MembershipContext and MembershipIntake are what an order's `context` and
 * `intake` json hold for a membership order. The owner of an order can read
 * them, so nothing here is for the admin alone.
 */

import type { RenewalConsent } from "./consent";
import type { MonthlyEnding, SeasonStop } from "./season-switch";

export type MembershipPlan = "monthly" | "season" | "yearly";

/** A period's plan. "comp" is an admin grant and is never sold. */
export type PeriodPlan = MembershipPlan | "comp";

/** Higher is the bigger plan: what decides an upgrade from a downgrade. */
export const PLAN_RANK: Record<MembershipPlan, number> = {
  monthly: 1,
  season: 2,
  yearly: 3,
};

/** A premium feature. The union grows as features are added. */
export type FeatureKey = "game-plan" | "ranking-boards" | "mock-draft-boards";

export type PeriodSource = "order" | "admin";

export type PeriodRevokedReason = "refund" | "dispute" | "upgrade" | "admin";

export type IncludedReview = "basic" | "premium";

/** One window of access. */
export interface MembershipPeriod {
  id: string;
  userId: string;
  plan: PeriodPlan;
  /** ISO instant, inclusive. */
  startsAt: string;
  /** ISO instant, exclusive. */
  endsAt: string;
  /** The season a season pass covers; null for every other plan. */
  seasonYear: number | null;
  source: PeriodSource;
  orderId: string | null;
  subscriptionId: string | null;
  revokedAt: string | null;
  revokedReason: PeriodRevokedReason | null;
}

/** One disputed payment an order's credit was already worked out around. */
export interface CreditDispute {
  orderId: string;
  /**
   * Null when none of that order's money is in the credit. Else what a partly lost
   * dispute had taken back by then, which is already off the credit.
   */
  lostCents: number | null;
}

/** What an order's `context` json holds for a membership order. */
export interface MembershipContext {
  kind: "membership";
  plan: MembershipPlan;
  renewal: boolean;
  autoRenew: boolean;
  seasonYear: number | null;
  windowStartsAt: string | null;
  windowEndsAt: string | null;
  listCents: number;
  seasonReductionCents: number;
  reviewAddOnCents: number;
  couponDiscountCents: number;
  creditCents: number;
  /**
   * The payments whose bank disputes creditCents already takes into account, so the
   * payment check does not hold the order for them. Absent when there were none.
   */
  creditDisputes?: CreditDispute[];
  /**
   * The value of an included review that was used before the upgrade, already
   * taken off creditCents. Absent when nothing was.
   */
  usedReviewCents?: number;
  includedReview: IncludedReview | null;
  /**
   * The smaller plan this one overlaps, whose renewal it ends. Set with no
   * replaced periods when that plan's paid time is kept.
   */
  upgradeFromPlan: MembershipPlan | null;
  /** The periods an upgrade credits, and revokes when this order is paid. */
  replacesPeriodIds: string[];
  /** When a card membership renews and what it costs then; null when it does not renew. */
  renewsAt: string | null;
  renewalCents: number | null;
  summary: string;
  /**
   * True when a coupon alone left nothing to pay for the membership. Such a
   * membership includes no team review unless one was bought as an add-on.
   */
  freeByCoupon?: boolean;
  /**
   * The review bought with the membership as an add-on (reviewAddOnCents is its
   * price); null or absent when none was.
   */
  reviewAddOnKind?: IncludedReview | null;
  /**
   * Set when a season pass payment could not be used for the season ordered and
   * was applied to a later one: the season year first ordered.
   */
  movedFromSeasonYear?: number | null;
  /** Why it moved: that season had ended (also when absent), or was already held. */
  movedReason?: "ended" | "held";
  /**
   * Set when a payment is confirmed by hand: access starts at the later of this
   * and paid_at, which stays the date the admin typed.
   */
  accessFrom?: string;
  /** When an order that was reopened was priced again; absent means when it was placed. */
  quotedAt?: string;
  /**
   * The smaller plan's renewal this order ends once paid, by any payment method.
   * Checked again then: another renewal that has taken its place is left alone.
   */
  replacesSubscriptionId?: string | null;
  /** What the buyer of a season pass bought ahead chose for their monthly renewal. */
  monthlyEnding?: MonthlyEnding | null;
  /**
   * On monthly bought while a coming season pass was held: when that pass starts,
   * and what is still charged before it. Worked out again from the granted dates.
   */
  seasonStop?: SeasonStop | null;
  /** What the buyer agreed to when a card that renews was used, and when. */
  renewalConsent?: RenewalConsent | null;
  /**
   * On a monthly renewal order: the season start its access never runs past,
   * because the season pass covers the time from then on.
   */
  accessUntil?: string | null;
  /** On a monthly or yearly renewal order: the end of the time Stripe billed for. */
  paidThrough?: string | null;
  /**
   * On a monthly renewal order that gave nothing, because a held season pass already
   * covers the time it was charged for. The receipt and the order page say so.
   */
  insideSeasonPass?: boolean;
  /**
   * The order is paid and its access has not been given yet. The receipt and the
   * order page then name no access dates.
   */
  accessWaiting?: boolean;
  /**
   * On an order whose access waited: the moment it could first be given. Access
   * starts here when this is later than the payment, so no waiting day is used up.
   */
  waitedUntil?: string;
}

/** What an order's `intake` json holds for a membership order. */
export interface MembershipIntake {
  kind: "membership";
  contact: "email";
}
