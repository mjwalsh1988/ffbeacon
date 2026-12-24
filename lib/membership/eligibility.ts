/**
 * Whether an account may buy a plan now, and what kind of purchase it is. Pure.
 *
 * A renewing membership is never bought twice, and never bought under itself: a
 * downgrade is a change to the renewal. An upgrade is a bigger plan whose window
 * would overlap paid access on a smaller one. A smaller period is replaced, and
 * the unused part of what was paid for it credited, only when all the time it has
 * left falls inside the new window or later. One that gives access before the new
 * window opens (a month running when a season pass is bought ahead) is kept whole
 * and credits nothing: the buyer is never paid back for time they keep.
 *
 * A bigger plan always ends the smaller plan's live card renewal, whether or not
 * any paid time overlaps: a renewal that is between seasons or whose card was
 * declined would otherwise charge beside the new plan. The one exception is a
 * season pass bought before its season by a member whose monthly renewal still
 * has charges to come before it: they choose what happens (season-switch.ts).
 *
 * Monthly kept until a season stays set to stop when that season pass is refunded
 * or removed. It is never restarted by that, so with no pass held any plan can be
 * bought again, monthly included, and the new purchase takes its place.
 *
 * Monthly bought while a coming season pass is held stops when that pass starts,
 * whatever paid for the pass. heldSeasonStartsAt says when that is. A pass that
 * renews refuses monthly as the smaller plan. One whose renewal the member turned
 * off does not renew, so monthly is sold, and since an account has one renewal, the
 * turned-off one is ended for good (endsPassRenewal). One the site stopped for an
 * open chargeback may come back, so it still refuses monthly.
 */

import { upgradeCredit } from "./credit";
import type { MembershipSettings } from "./default-settings";
import { programStart } from "./features";
import { monthlyChargesBefore } from "./monthly-charges";
import { RENEWAL_HELD_NO_CHANGE, type CardHold } from "./open-chargebacks";
import {
  accessTimeline,
  coverageEnd,
  heldSeasonYears,
  nextHeldSeasonStart,
  nextPeriodWindow,
  type AccessWindow,
  type NextPeriodWindow,
} from "./periods";
import { seasonWindow, targetSeasonYear } from "./seasons";
import type { MonthlySwitch } from "./season-switch";
import type { LiveSubscription, PeriodPayment } from "./store";
import { PLAN_RANK, type MembershipPeriod, type MembershipPlan } from "./types";

export interface PurchaseInput {
  plan: MembershipPlan;
  periods: MembershipPeriod[];
  /** By period id. */
  periodPayments: Record<string, PeriodPayment>;
  liveSubscription: LiveSubscription | null;
  now: Date;
  settings: MembershipSettings;
  /**
   * An open or lost chargeback, while which a renewal that is off cannot be turned
   * back on. Read only when there is such a renewal.
   */
  cardHold?: CardHold;
}

export type PurchasePlan =
  | { ok: false; message: string }
  | {
      ok: true;
      kind: "purchase" | "extend" | "upgrade";
      seasonYear: number | null;
      window: AccessWindow;
      creditCents: number;
      /** What a used included review took off that credit. */
      usedReviewCents: number;
      replacesPeriodIds: string[];
      upgradeFromPlan: MembershipPlan | null;
      /** The smaller plan's live renewal that ends when this is paid. */
      replacesRenewal: { subscriptionId: string; plan: MembershipPlan; renewing: boolean } | null;
      /** Set in its place when the buyer has to choose what happens to monthly. */
      monthlySwitch: MonthlySwitch | null;
      /** Set when monthly simply ends and leaves days without access before the season. */
      monthlyAccessEndsAt?: string;
      /** Set on a monthly purchase that has to stop for a season pass already held. */
      heldSeasonStartsAt?: string;
      /** Set when this ends a season pass renewal that is off, so it cannot come back on. */
      endsPassRenewal?: true;
    };

type PaidPeriod = MembershipPeriod & { plan: MembershipPlan };

const refuse = (message: string): PurchasePlan => ({ ok: false, message });

const PASS_RENEWAL_HELD =
  "Your season pass renewal is stopped while a payment dispute with your bank is open. You can buy monthly once it is closed.";

export interface Replacement {
  window: NextPeriodWindow;
  /** The candidates that end now, because nothing of them comes before the window. */
  endedIds: string[];
}

/**
 * The window a payment at `at` buys, and which of the candidate periods it ends.
 * The quote and the grant both ask here, so time is credited by one rule and
 * ended by the same one. Keeping a period can move the window later, so the two
 * are settled together.
 */
export function replacementWindow(input: {
  plan: MembershipPlan;
  periods: MembershipPeriod[];
  candidateIds: string[];
  at: Date;
  settings: MembershipSettings;
  seasonYear: number | null;
}): Replacement {
  const { plan, periods, candidateIds, at, settings, seasonYear } = input;
  let ended = periods.filter((p) => !p.revokedAt && candidateIds.includes(p.id));
  for (;;) {
    const window = nextPeriodWindow({
      plan,
      periods: periods.filter((p) => !ended.includes(p)),
      paidAt: at,
      settings,
      seasonYear,
    });
    const lost = ended.filter(
      (p) => Math.max(at.getTime(), Date.parse(p.startsAt)) >= window.startsAt.getTime(),
    );
    if (lost.length === ended.length) return { window, endedIds: ended.map((p) => p.id) };
    ended = lost;
  }
}

/** Null when monthly has nothing left to charge before the window opens. */
function monthlySwitchFor(
  plan: MembershipPlan,
  live: LiveSubscription | null,
  window: AccessWindow,
  periods: MembershipPeriod[],
  now: Date,
): MonthlySwitch | null {
  if (plan !== "season" || live?.plan !== "monthly" || !live.currentPeriodEnd) return null;
  // A declined card or a renewal already switched off has no months to offer.
  if (live.status === "past_due" || live.cancelAtPeriodEnd || window.startsAt <= now) return null;
  const { charges, stopsAt } = monthlyChargesBefore({
    nextChargeAt: new Date(live.currentPeriodEnd),
    anchor: live.billingAnchor ? new Date(live.billingAnchor) : null,
    seasonStartsAt: window.startsAt,
    amountCents: live.renewalCents,
  });
  if (charges.length === 0) return null;
  return {
    subscriptionId: live.id,
    accessEndsAt: coverageEnd(periods, now)?.toISOString() ?? live.currentPeriodEnd,
    seasonStartsAt: window.startsAt.toISOString(),
    charges,
    stopsAt: stopsAt.toISOString(),
  };
}

export function planPurchase(input: PurchaseInput): PurchasePlan {
  const { plan, periods, periodPayments, liveSubscription, now, settings } = input;

  // Monthly set to stop for a season pass the account no longer holds.
  const stopsForNothing =
    !!liveSubscription?.endsAt && heldSeasonYears(periods, now).length === 0;
  if (liveSubscription) {
    if (liveSubscription.plan === plan && !stopsForNothing) {
      if (!liveSubscription.cancelAtPeriodEnd) {
        return refuse("Your membership already renews on this plan.");
      }
      if (input.cardHold === "lost") {
        return refuse("You already have this plan, and its renewal is off.");
      }
      return refuse(
        input.cardHold === "open"
          ? `You already have this plan. ${RENEWAL_HELD_NO_CHANGE}`
          : "You already have this plan. Turn its renewal back on from your membership page.",
      );
    }
    // Turned off by its member, a season pass does not renew, so monthly may follow.
    const passIsOff =
      plan === "monthly" && liveSubscription.plan === "season" && liveSubscription.cancelAtPeriodEnd;
    if (passIsOff && liveSubscription.held) return refuse(PASS_RENEWAL_HELD);
    if (PLAN_RANK[liveSubscription.plan] > PLAN_RANK[plan] && !passIsOff) {
      return refuse(
        "You are on a bigger plan. To move down at your next renewal, use your membership page.",
      );
    }
    if (plan === "season" && liveSubscription.endsAt && !stopsForNothing) {
      return refuse(
        "You already have the next season pass. Your monthly plan stops when it starts.",
      );
    }
  }

  const current = periods.filter((p) => !p.revokedAt && new Date(p.endsAt) > now);

  let seasonYear: number | null = null;
  if (plan === "season") {
    seasonYear = targetSeasonYear(now, heldSeasonYears(periods, now), settings);
    if (seasonYear === null) return refuse("You already hold the coming seasons.");
    const season = seasonWindow(seasonYear, settings);
    const from = Math.max(
      now.getTime(),
      season.startsAt.getTime(),
      programStart(settings).getTime(),
    );
    const covered = accessTimeline(periods, now).some(
      (w) => w.startsAt.getTime() <= from && w.endsAt >= season.endsAt,
    );
    if (covered) return refuse("Your membership already covers that whole season.");
  }

  const windowWithout = (ids: Set<string>): AccessWindow => {
    const { startsAt, endsAt } = nextPeriodWindow({
      plan,
      periods: periods.filter((p) => !ids.has(p.id)),
      paidAt: now,
      settings,
      seasonYear,
    });
    return { startsAt, endsAt };
  };

  const lower = current.filter(
    (p): p is PaidPeriod => p.plan !== "comp" && PLAN_RANK[p.plan] < PLAN_RANK[plan],
  );
  const without = windowWithout(new Set(lower.map((p) => p.id)));
  const overlapping = lower.filter(
    (p) => new Date(p.startsAt) < without.endsAt && without.startsAt < new Date(p.endsAt),
  );
  // Named even when its time is kept: its renewal must not charge beside this plan.
  const upgradeFromPlan =
    [...overlapping].sort((a, b) => PLAN_RANK[b.plan] - PLAN_RANK[a.plan])[0]?.plan ?? null;
  const { window, endedIds } = replacementWindow({
    plan,
    periods,
    candidateIds: overlapping.map((p) => p.id),
    at: now,
    settings,
    seasonYear,
  });
  const replaced = overlapping.filter((p) => endedIds.includes(p.id));

  if (
    (plan === "season" ? window.startsAt > now : liveSubscription?.plan === plan) &&
    liveSubscription?.status === "active" &&
    !liveSubscription.cancelAtPeriodEnd &&
    liveSubscription.currentPeriodEnd &&
    new Date(liveSubscription.currentPeriodEnd) <= now
  ) {
    return refuse("Your monthly renewal is being processed right now. Try again in about an hour.");
  }
  const monthlySwitch = monthlySwitchFor(plan, liveSubscription, window, periods, now);
  const paidUntil = coverageEnd(periods, now);
  const monthlyJustEnds =
    plan === "season" &&
    !monthlySwitch &&
    liveSubscription?.plan === "monthly" &&
    liveSubscription.status === "active" &&
    !liveSubscription.cancelAtPeriodEnd &&
    paidUntil !== null &&
    paidUntil < window.startsAt;
  const heldSeasonStartsAt =
    plan === "monthly" ? nextHeldSeasonStart(periods, window.startsAt) : null;
  const renewal = {
    ...(heldSeasonStartsAt ? { heldSeasonStartsAt } : {}),
    ...(plan === "monthly" && liveSubscription?.plan === "season"
      ? { endsPassRenewal: true as const }
      : {}),
    ...(monthlyJustEnds ? { monthlyAccessEndsAt: paidUntil.toISOString() } : {}),
    monthlySwitch,
    replacesRenewal:
      liveSubscription && !monthlySwitch
        ? {
            subscriptionId: liveSubscription.id,
            plan: liveSubscription.plan,
            renewing: !liveSubscription.cancelAtPeriodEnd,
          }
        : null,
  };

  if (replaced.length > 0) {
    return {
      ok: true,
      kind: "upgrade",
      seasonYear,
      window: { startsAt: window.startsAt, endsAt: window.endsAt },
      ...upgradeCredit(
        replaced.map((p) => ({
          startsAt: p.startsAt,
          endsAt: p.endsAt,
          paidAt: periodPayments[p.id]?.paidAt,
          netPaidCents: periodPayments[p.id]?.netPaidCents ?? 0,
          usedReviewCents: periodPayments[p.id]?.usedReviewCents,
        })),
        now,
      ),
      replacesPeriodIds: endedIds,
      upgradeFromPlan,
      ...renewal,
    };
  }

  return {
    ok: true,
    kind: current.some((p) => p.plan === plan) ? "extend" : "purchase",
    seasonYear,
    window: { startsAt: window.startsAt, endsAt: window.endsAt },
    creditCents: 0,
    usedReviewCents: 0,
    replacesPeriodIds: [],
    upgradeFromPlan,
    ...renewal,
  };
}
