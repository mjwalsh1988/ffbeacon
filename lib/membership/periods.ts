/**
 * Windows of access: whether there is access, how long it lasts, and where the
 * next paid window goes.
 *
 *   - A period covers its start up to, not including, its end. A revoked one
 *     ends when it was revoked (effectiveEnd), and is ignored entirely when
 *     asking about coverage still to come.
 *   - Periods that overlap or touch are one continuous run of access.
 *   - A monthly or yearly purchase goes after whatever continuous access already
 *     exists, and never before the program start. It lasts calendar months in
 *     America/New_York: same wall-clock time, day clamped to the month (January
 *     31 plus one month is the last day of February).
 *   - A season pass covers its season's own dates whenever it is bought.
 */

import { easternEpoch, easternParts } from "@/lib/relays/eastern-time";
import type { MembershipSettings } from "./default-settings";
import { programStart } from "./features";
import { seasonWindow } from "./seasons";
import { PLAN_RANK, type MembershipPeriod, type MembershipPlan, type PeriodPlan } from "./types";

export interface AccessWindow {
  startsAt: Date;
  /** Exclusive. */
  endsAt: Date;
}

export function effectiveEnd(period: MembershipPeriod): Date {
  const endsAt = new Date(period.endsAt);
  if (!period.revokedAt) return endsAt;
  const revokedAt = new Date(period.revokedAt);
  return revokedAt < endsAt ? revokedAt : endsAt;
}

export function isLive(period: MembershipPeriod, now: Date): boolean {
  return new Date(period.startsAt) <= now && now < effectiveEnd(period);
}

export function hasAccess(periods: MembershipPeriod[], now: Date): boolean {
  return periods.some((period) => isLive(period, now));
}

const rank = (plan: PeriodPlan): number => (plan === "comp" ? 0 : PLAN_RANK[plan]);

/**
 * The period to describe the membership by: of the live ones, the biggest paid
 * plan (an admin grant ranks under them all), then the one that ends last.
 */
export function activePeriod(periods: MembershipPeriod[], now: Date): MembershipPeriod | null {
  const live = periods.filter((period) => isLive(period, now));
  live.sort(
    (a, b) =>
      rank(b.plan) - rank(a.plan) || effectiveEnd(b).getTime() - effectiveEnd(a).getTime(),
  );
  return live[0] ?? null;
}

/**
 * Current and future access as merged windows, earliest first. A run of access
 * that is current keeps the date it really started. Past runs are left out.
 */
export function accessTimeline(periods: MembershipPeriod[], now: Date): AccessWindow[] {
  const sorted = periods
    .filter((period) => !period.revokedAt)
    .map((period) => ({ startsAt: new Date(period.startsAt), endsAt: new Date(period.endsAt) }))
    .filter((window) => window.endsAt > window.startsAt)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());

  const merged: AccessWindow[] = [];
  for (const window of sorted) {
    const last = merged[merged.length - 1];
    if (last && window.startsAt <= last.endsAt) {
      if (window.endsAt > last.endsAt) last.endsAt = window.endsAt;
    } else {
      merged.push(window);
    }
  }
  return merged.filter((window) => window.endsAt > now);
}

/** When the continuous access running at `now` ends; null when there is none. */
export function coverageEnd(periods: MembershipPeriod[], now: Date): Date | null {
  const first = accessTimeline(periods, now)[0];
  return first && first.startsAt <= now ? first.endsAt : null;
}

/** Where an account's access stands, for telling its member. */
export interface AccessOutline {
  /** When the access running now stops; when none is, the end of the latest past one. */
  endsAt: string | null;
  /** Access already paid for that starts later, after days without any. */
  next: { startsAt: string; season: boolean } | null;
}

/** `paidThrough` is the end of access just paid for that has no period yet. */
export function accessOutline(
  periods: MembershipPeriod[],
  now: Date,
  paidThrough: string | null = null,
): AccessOutline {
  const runs = accessTimeline(periods, now);
  let end = runs[0] && runs[0].startsAt <= now ? (runs.shift() as AccessWindow).endsAt : null;
  const paid = paidThrough ? new Date(paidThrough) : null;
  if (paid && paid > now && (!end || paid > end)) {
    end = paid;
    while (runs[0] && runs[0].startsAt <= end) {
      const joined = runs.shift() as AccessWindow;
      if (joined.endsAt > end) end = joined.endsAt;
    }
  }
  const next = runs[0] ?? null;
  const past = periods
    .filter((p) => !p.revokedAt && new Date(p.endsAt) <= now)
    .sort((a, b) => Date.parse(b.endsAt) - Date.parse(a.endsAt))[0];
  return {
    endsAt: end?.toISOString() ?? past?.endsAt ?? null,
    next: next && {
      startsAt: next.startsAt.toISOString(),
      season: periods.some(
        (p) =>
          !p.revokedAt &&
          p.plan === "season" &&
          Date.parse(p.startsAt) === next.startsAt.getTime(),
      ),
    },
  };
}

/** Add calendar months in America/New_York. */
export function addMonthsEastern(date: Date, months: number): Date {
  const parts = easternParts(date);
  const index = parts.month - 1 + months;
  const year = parts.year + Math.floor(index / 12);
  const month = (((index % 12) + 12) % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const wallClock = easternEpoch(
    year,
    month,
    Math.min(parts.day, lastDay),
    parts.hour,
    parts.minute,
  );
  const milliseconds = ((date.getTime() % 1000) + 1000) % 1000;
  return new Date(wallClock + parts.second * 1000 + milliseconds);
}

/**
 * The end of a renewed month or year, moved to Stripe's next charge date when
 * that is later. Stripe goes back to its anchor day after a short month (January
 * 31, February 28, March 31), which a calendar month from the payment does not.
 */
export function endThroughNextCharge(endsAt: Date, paidThrough: string | null | undefined): Date {
  const next = paidThrough ? new Date(paidThrough) : null;
  return next && next > endsAt ? next : endsAt;
}

export interface NextPeriodInput {
  plan: MembershipPlan;
  periods: MembershipPeriod[];
  paidAt: Date;
  settings: MembershipSettings;
  /** Required for a season pass; ignored for the other plans. */
  seasonYear: number | null;
}

export interface NextPeriodWindow extends AccessWindow {
  seasonYear: number | null;
}

/** The window a payment buys. An admin grant sets its own dates and never comes here. */
export function nextPeriodWindow(input: NextPeriodInput): NextPeriodWindow {
  const { plan, periods, paidAt, settings, seasonYear } = input;
  if (plan === "season") {
    if (seasonYear == null) throw new Error("A season pass needs a season year.");
    // Access never starts before the program opens, even inside a season.
    const season = seasonWindow(seasonYear, settings);
    const opens = programStart(settings);
    return {
      startsAt: season.startsAt < opens && opens < season.endsAt ? opens : season.startsAt,
      endsAt: season.endsAt,
      seasonYear,
    };
  }
  const opensAt = programStart(settings);
  const earliest = paidAt > opensAt ? paidAt : opensAt;
  const startsAt = coverageEnd(periods, earliest) ?? earliest;
  return {
    startsAt: new Date(startsAt),
    endsAt: addMonthsEastern(startsAt, plan === "monthly" ? 1 : 12),
    seasonYear: null,
  };
}

/** When the first season pass that starts after `after` does; null when none is held. */
export function nextHeldSeasonStart(periods: MembershipPeriod[], after: Date): string | null {
  const starts = periods
    .filter((p) => p.plan === "season" && !p.revokedAt)
    .map((p) => Date.parse(p.startsAt))
    .filter((start) => start > after.getTime());
  return starts.length > 0 ? new Date(Math.min(...starts)).toISOString() : null;
}

/** Seasons held by a pass that is not revoked and has not fully ended. */
export function heldSeasonYears(periods: MembershipPeriod[], now: Date): number[] {
  const years = new Set<number>();
  for (const period of periods) {
    if (period.plan !== "season" || period.revokedAt || period.seasonYear == null) continue;
    if (new Date(period.endsAt) > now) years.add(period.seasonYear);
  }
  return [...years].sort((a, b) => a - b);
}
