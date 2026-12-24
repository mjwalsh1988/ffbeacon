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
 */

import { upgradeCreditCents } from "./credit";
import type { MembershipSettings } from "./default-settings";
import { programStart } from "./features";
import {
  accessTimeline,
  heldSeasonYears,
  nextPeriodWindow,
  type AccessWindow,
  type NextPeriodWindow,
} from "./periods";
import { seasonWindow, targetSeasonYear } from "./seasons";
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
}

export type PurchasePlan =
  | { ok: false; message: string }
  | {
      ok: true;
      kind: "purchase" | "extend" | "upgrade";
      seasonYear: number | null;
      window: AccessWindow;
      creditCents: number;
      replacesPeriodIds: string[];
      upgradeFromPlan: MembershipPlan | null;
    };

type PaidPeriod = MembershipPeriod & { plan: MembershipPlan };

const refuse = (message: string): PurchasePlan => ({ ok: false, message });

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

export function planPurchase(input: PurchaseInput): PurchasePlan {
  const { plan, periods, periodPayments, liveSubscription, now, settings } = input;

  if (liveSubscription) {
    if (liveSubscription.plan === plan) {
      return refuse(
        liveSubscription.cancelAtPeriodEnd
          ? "You already have this plan. Turn its renewal back on from your membership page."
          : "Your membership already renews on this plan.",
      );
    }
    if (PLAN_RANK[liveSubscription.plan] > PLAN_RANK[plan]) {
      return refuse(
        "You are on a bigger plan. To move down at your next renewal, use your membership page.",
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

  if (replaced.length > 0) {
    return {
      ok: true,
      kind: "upgrade",
      seasonYear,
      window: { startsAt: window.startsAt, endsAt: window.endsAt },
      creditCents: upgradeCreditCents(
        replaced.map((p) => ({
          startsAt: p.startsAt,
          endsAt: p.endsAt,
          paidAt: periodPayments[p.id]?.paidAt,
          netPaidCents: periodPayments[p.id]?.netPaidCents ?? 0,
        })),
        now,
      ),
      replacesPeriodIds: endedIds,
      upgradeFromPlan,
    };
  }

  return {
    ok: true,
    kind: current.some((p) => p.plan === plan) ? "extend" : "purchase",
    seasonYear,
    window: { startsAt: window.startsAt, endsAt: window.endsAt },
    creditCents: 0,
    replacesPeriodIds: [],
    upgradeFromPlan,
  };
}
