/**
 * Whether an account may buy a plan now, and what kind of purchase it is. Pure.
 *
 * A renewing membership is never bought twice, and never bought under itself: a
 * downgrade is a change to the renewal. An upgrade is a bigger plan whose window
 * would overlap paid access on a smaller one; those periods are replaced and the
 * unused part of what was paid for them is credited.
 */

import { upgradeCreditCents } from "./credit";
import type { MembershipSettings } from "./default-settings";
import { programStart } from "./features";
import { accessTimeline, heldSeasonYears, nextPeriodWindow, type AccessWindow } from "./periods";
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
  const replaced = lower.filter(
    (p) => new Date(p.startsAt) < without.endsAt && without.startsAt < new Date(p.endsAt),
  );

  if (replaced.length > 0) {
    const ids = replaced.map((p) => p.id);
    const biggest = [...replaced].sort((a, b) => PLAN_RANK[b.plan] - PLAN_RANK[a.plan])[0];
    return {
      ok: true,
      kind: "upgrade",
      seasonYear,
      window: windowWithout(new Set(ids)),
      creditCents: upgradeCreditCents(
        replaced.map((p) => ({
          startsAt: p.startsAt,
          endsAt: p.endsAt,
          paidAt: periodPayments[p.id]?.paidAt,
          netPaidCents: periodPayments[p.id]?.netPaidCents ?? 0,
        })),
        now,
      ),
      replacesPeriodIds: ids,
      upgradeFromPlan: biggest.plan,
    };
  }

  return {
    ok: true,
    kind: current.some((p) => p.plan === plan) ? "extend" : "purchase",
    seasonYear,
    window: windowWithout(new Set()),
    creditCents: 0,
    replacesPeriodIds: [],
    upgradeFromPlan: null,
  };
}
