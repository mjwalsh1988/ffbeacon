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
export type FeatureKey = "game-plan";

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
  includedReview: IncludedReview | null;
  upgradeFromPlan: MembershipPlan | null;
  /** The periods an upgrade revokes when this order is paid. */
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
   * Set when a season pass payment arrived after its season had ended and was
   * applied to the next season: the season year first ordered.
   */
  movedFromSeasonYear?: number | null;
}

/** What an order's `intake` json holds for a membership order. */
export interface MembershipIntake {
  kind: "membership";
  contact: "email";
}
