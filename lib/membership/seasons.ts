/**
 * The season pass calendar and its price.
 *
 * Season year Y runs from midnight America/New_York on startMonth/startDay of Y
 * up to (not including) midnight on the day after endMonth/endDay of Y+1. With
 * the defaults, 2027 is August 1, 2027 up to February 1, 2028.
 *
 * Price: full before the season starts and until midnight on the 1st of
 * stepFromMonth. From then the price is down stepDownCents for every month
 * boundary of the season already passed, including those before stepFromMonth
 * (with the defaults October is two steps, because September 1 and October 1
 * have both passed, and January is five). A step never takes the price under minPriceCents, and never raises
 * a list price that is already under it. A season that has ended is not sold.
 */

import { easternEpoch, easternParts } from "@/lib/relays/eastern-time";
import type { MembershipSettings } from "./default-settings";
import { programStart } from "./features";

export interface SeasonWindow {
  startsAt: Date;
  /** Exclusive. */
  endsAt: Date;
}

export function seasonWindow(year: number, settings: MembershipSettings): SeasonWindow {
  const { startMonth, startDay, endMonth, endDay } = settings.season;
  return {
    startsAt: new Date(easternEpoch(year, startMonth, startDay)),
    // A day past the end of the month rolls into the next month.
    endsAt: new Date(easternEpoch(year + 1, endMonth, endDay + 1)),
  };
}

/** The season containing `now`, or otherwise the next one to start. */
export function seasonAt(
  now: Date,
  settings: MembershipSettings,
): { year: number; inSeason: boolean } {
  const calendarYear = easternParts(now).year;
  if (now < seasonWindow(calendarYear - 1, settings).endsAt) {
    return { year: calendarYear - 1, inSeason: true };
  }
  return { year: calendarYear, inSeason: now >= seasonWindow(calendarYear, settings).startsAt };
}

/**
 * The season a new pass would be for: the current or next one, skipping seasons
 * already held and any season that ends before the program opens. Null when the
 * next three are all held.
 */
export function targetSeasonYear(
  now: Date,
  heldSeasonYears: number[],
  settings: MembershipSettings,
): number | null {
  // A season that is over before the program opens has no access to sell.
  const opensAt = programStart(settings);
  let first = seasonAt(now, settings).year;
  while (seasonWindow(first, settings).endsAt <= opensAt) first += 1;
  for (let year = first; year < first + 3; year += 1) {
    if (!heldSeasonYears.includes(year)) return year;
  }
  return null;
}

/**
 * The season a paid pass gives. Normally the one ordered. A payment that lands
 * once that season is over, or when the account already holds it, goes to the
 * first later season that has not ended, has access to give and is not held.
 */
export function seasonForPayment(
  orderedYear: number,
  paidAt: Date,
  heldSeasonYears: number[],
  settings: MembershipSettings,
): number {
  const ended = seasonWindow(orderedYear, settings).endsAt <= paidAt;
  if (!ended && !heldSeasonYears.includes(orderedYear)) return orderedYear;
  const opensAt = programStart(settings);
  let year = orderedYear + 1;
  for (; ; year += 1) {
    const { endsAt } = seasonWindow(year, settings);
    if (endsAt > paidAt && endsAt > opensAt && !heldSeasonYears.includes(year)) return year;
  }
}

export interface SeasonPassPrice {
  priceCents: number;
  reductionCents: number;
  reduced: boolean;
}

/** What a pass for `seasonYear` costs at `now`, or null when that season is over. */
export function seasonPassPrice(
  listCents: number,
  now: Date,
  seasonYear: number,
  settings: MembershipSettings,
): SeasonPassPrice | null {
  const { endsAt } = seasonWindow(seasonYear, settings);
  if (now >= endsAt) return null;

  const { startMonth, stepFromMonth, stepDownCents, minPriceCents } = settings.season;
  let steps = 0;
  const firstStepYear = stepFromMonth >= startMonth ? seasonYear : seasonYear + 1;
  if (now >= new Date(easternEpoch(firstStepYear, stepFromMonth, 1))) {
    // A month past December rolls into the next year.
    for (let month = startMonth + 1; ; month += 1) {
      const boundary = new Date(easternEpoch(seasonYear, month, 1));
      if (boundary >= endsAt || boundary > now) break;
      steps += 1;
    }
  }

  const reductionCents = Math.min(steps * stepDownCents, Math.max(0, listCents - minPriceCents));
  return {
    priceCents: listCents - reductionCents,
    reductionCents,
    reduced: reductionCents > 0,
  };
}
