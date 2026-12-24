/**
 * What happens to a monthly card renewal when its member buys a season pass
 * before the season starts (owner decision, 2026-12-23). The buyer picks:
 *
 *   month-end     Monthly is not charged again. Access stops at the end of the
 *                 month already paid for and comes back when the season starts.
 *   until-season  Monthly keeps renewing and stops when the season starts.
 *
 * The last month of until-season is charged only for the days up to the season,
 * so nothing is paid for twice and there is no gap. Stripe does that itself: a
 * subscription whose cancel_at falls inside a future period bills that period in
 * proportion. When those days come to less than a card can be charged, monthly
 * stops on that renewal date and the checkout states the days without access.
 *
 * The mirror case has nothing to choose: monthly bought while a coming season pass
 * is already held always stops for it, by the same rule (SeasonStop below). A
 * first month that already runs past the season start is charged in full and
 * nothing is billed after it.
 *
 * This file holds the shapes and the words, and is client-safe. The charges are
 * worked out in monthly-charges.ts.
 */

import { formatMoney } from "@/lib/commerce/constants";
import { formatEasternLongDate as day } from "@/lib/datetime";

export type MonthlyChoice = "month-end" | "until-season";

export interface MonthlyCharge {
  /** ISO instant. */
  at: string;
  amountCents: number;
  /** Charged only for the days up to the season; the amount is Stripe's to round. */
  partial: boolean;
}

export interface MonthlySwitch {
  subscriptionId: string;
  /** When the access already paid for stops. */
  accessEndsAt: string;
  seasonStartsAt: string;
  /** What until-season still charges, in order. Never empty. */
  charges: MonthlyCharge[];
  /** When until-season stops: the season start, or a renewal date just before it. */
  stopsAt: string;
}

/** What an order's context keeps about the choice. */
export interface MonthlyEnding {
  choice: MonthlyChoice;
  subscriptionId: string;
  /** When monthly stops for until-season; null for month-end. */
  stopsAt: string | null;
  /** The sentences the buyer chose. */
  text: string;
}

/** How monthly ends when it is bought by an account that holds a coming season pass. */
export interface SeasonStop {
  seasonStartsAt: string;
  /** What is charged after the first month, in order. Empty when nothing is. */
  charges: MonthlyCharge[];
  /** When the last month ends: the season start, or a renewal date near it. */
  stopsAt: string;
}

/** When a renewal kept until a season is set to stop, from its row; null when it is not. */
export function scheduledEnd(row: { metadata?: unknown }): string | null {
  const seconds = (row.metadata as { cancel_at?: unknown } | null | undefined)?.cancel_at;
  return typeof seconds === "number" ? new Date(seconds * 1000).toISOString() : null;
}

/** The last full day before an exclusive end. */
const lastDay = (endIso: string) => day(new Date(Date.parse(endIso) - 1).toISOString());

/** The days without access, or null when the season starts at once. */
export function gapWords(fromIso: string, seasonStartsAt: string): string | null {
  if (Date.parse(fromIso) >= Date.parse(seasonStartsAt)) return null;
  const through = lastDay(seasonStartsAt);
  let from = day(fromIso);
  // Access that ends partway through a day is said to run through that day.
  if (from === lastDay(fromIso)) {
    if (from === through) return `no access for the rest of ${from}`;
    from = day(new Date(Date.parse(fromIso) + 86_400_000).toISOString());
  }
  return from === through ? `no access on ${from}` : `no access from ${from} through ${through}`;
}

const list = (words: string[]) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

export const MONTHLY_CHOICE_TITLE: Record<MonthlyChoice, string> = {
  "month-end": "End monthly at the end of my current month",
  "until-season": "Keep monthly until the season starts",
};

/**
 * What each choice does, with every date and amount. Shown, and kept on the order.
 * `manual` is a PayPal or Venmo payment: monthly only stops once it is confirmed.
 */
export function monthlyChoiceText(
  choice: MonthlyChoice,
  monthly: MonthlySwitch,
  manual = false,
): string {
  const { accessEndsAt, seasonStartsAt, charges, stopsAt } = monthly;
  const season = day(seasonStartsAt);
  if (choice === "month-end") {
    const gap = gapWords(accessEndsAt, seasonStartsAt);
    if (manual) {
      return `Monthly stops when we confirm your payment. If your card is due for a monthly charge before then (the next is ${day(charges[0].at)}), that charge still happens and adds a month of access. Your season pass starts ${season}.`;
    }
    return gap
      ? `Monthly is not charged again. You have access through ${lastDay(accessEndsAt)}, then ${gap}. Your season pass starts ${season}.`
      : `Monthly is not charged again. Your access continues into your season pass, which starts ${season}.`;
  }

  const count = charges.length === 1 ? "1 more monthly charge" : `${charges.length} more monthly charges`;
  return `Your card has ${count}: ${amountWords(charges)}.${shortWords(charges)} ${endWords(stopsAt, seasonStartsAt)}`;
}

/** "$7.99 each on May 10, 2027 and June 10, 2027, then about $5.54 on July 10, 2027". */
function amountWords(charges: MonthlyCharge[]): string {
  const full = charges.filter((c) => !c.partial);
  const partial = charges.find((c) => c.partial);
  return [
    ...(full.length > 0
      ? [
          `${formatMoney(full[0].amountCents)} ${full.length > 1 ? "each " : ""}on ${list(full.map((c) => day(c.at)))}`,
        ]
      : []),
    ...(partial ? [`about ${formatMoney(partial.amountCents)} on ${day(partial.at)}`] : []),
  ].join(", then ");
}

const shortWords = (charges: MonthlyCharge[]) =>
  charges.some((c) => c.partial)
    ? ` The ${charges.length === 1 ? "charge" : "last one"} covers only the days before the season, so it is less than a full month.`
    : "";

function endWords(stopsAt: string, seasonStartsAt: string): string {
  const season = day(seasonStartsAt);
  const gap = gapWords(stopsAt, seasonStartsAt);
  return gap
    ? `Monthly stops ${day(stopsAt)}. You have ${gap}, and your season pass starts ${season}.`
    : `Monthly stops ${season}, the day your season pass starts, with no days without access.`;
}

const isFree = (charges: MonthlyCharge[]) => charges.every((c) => c.amountCents === 0);

/**
 * What a card pays after the first month, and when monthly stops. True whenever it
 * is read, so an order page and a receipt say it too. Only for a stop with charges.
 */
export function seasonStopText({ seasonStartsAt, charges, stopsAt }: SeasonStop): string {
  const end = endWords(stopsAt, seasonStartsAt);
  if (isFree(charges)) {
    return `After the first month, monthly renews free with your code and your card is not charged. ${end}`;
  }
  return `After the first month, your card is charged ${amountWords(charges)}.${shortWords(charges)} ${end}`;
}

/**
 * The same for one month with nothing billed after it. `monthEndsAt` is null when
 * its end is not known yet, or when it cost nothing.
 */
export function oneMonthBeforeSeasonText(stop: SeasonStop, monthEndsAt: string | null): string {
  const starts = `Your season pass starts ${day(stop.seasonStartsAt)}.`;
  if (monthEndsAt === null) return starts;
  if (Date.parse(monthEndsAt) > Date.parse(stop.seasonStartsAt)) {
    return `${starts} This month runs past that day, and its price is not reduced for the days after it.`;
  }
  const gap = gapWords(monthEndsAt, stop.seasonStartsAt);
  return gap ? `You have ${gap}. ${starts}` : starts;
}

/**
 * What the buyer agrees to for a monthly plan that stops for their season pass. The
 * last amount shrinks by the hour, so its full price is named as the most it can be:
 * the sentence must read the same when the order is placed as when it was ticked.
 * `renewalCents` is a full month's price.
 */
export function seasonStopConsent(stop: SeasonStop, renewalCents: number): string {
  const { charges, stopsAt, seasonStartsAt } = stop;
  const ends = `Monthly stops on ${day(stopsAt)} and is not charged after that. My season pass starts on ${day(seasonStartsAt)}.`;
  if (isFree(charges)) {
    return `I agree that this plan renews free with my code on ${list(charges.map((c) => day(c.at)))}. My card is not charged for these renewals. ${ends}`;
  }
  const full = charges.filter((c) => !c.partial);
  const partial = charges.find((c) => c.partial);
  const amounts = [
    ...(full.length > 0
      ? [
          `${formatMoney(full[0].amountCents)} will be charged to my card on ${full.length > 1 ? "each of these days: " : ""}${list(full.map((c) => day(c.at)))}`,
        ]
      : []),
    ...(partial
      ? [
          `${full.length > 0 ? "a smaller amount" : `less than ${formatMoney(renewalCents)}`} will be charged to my card on ${day(partial.at)} for the days before the season`,
        ]
      : []),
  ].join(", and that ");
  return `I agree that ${amounts}. ${ends}`;
}
