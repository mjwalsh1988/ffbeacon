/**
 * The charges a monthly renewal still makes before a season pass starts (see
 * season-switch.ts). Pure. Stripe adds months in UTC from its billing anchor, so
 * the dates are worked out the same way and only printed in Eastern time.
 */

import { MIN_CHARGE_CENTS } from "./pricing";
import type { MonthlyCharge, SeasonStop } from "./season-switch";

/** `months` after the anchor in UTC, clamped to the month, as Stripe bills. */
function billingDate(anchor: Date, months: number): Date {
  const year = anchor.getUTCFullYear();
  const month = anchor.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const midnight = Date.UTC(year, month, Math.min(anchor.getUTCDate(), lastDay));
  return new Date(midnight + (anchor.getTime() % 86_400_000));
}

/**
 * The charges a monthly renewal still makes before the season, from its next one.
 * `anchor` is where its billing dates count from: a renewal anchored on the 31st
 * goes back to the 31st after a short month.
 */
export function monthlyChargesBefore(args: {
  nextChargeAt: Date;
  anchor: Date | null;
  seasonStartsAt: Date;
  amountCents: number;
}): { charges: MonthlyCharge[]; stopsAt: Date } {
  const { nextChargeAt, seasonStartsAt, amountCents } = args;
  let anchor = nextChargeAt;
  let first = 0;
  if (args.anchor) {
    const months =
      (nextChargeAt.getUTCFullYear() - args.anchor.getUTCFullYear()) * 12 +
      (nextChargeAt.getUTCMonth() - args.anchor.getUTCMonth());
    // An anchor that does not lead to the next charge has moved since.
    const lands = billingDate(args.anchor, months).getTime() - nextChargeAt.getTime();
    if (Math.abs(lands) < 60_000) {
      anchor = args.anchor;
      first = months;
    }
  }

  const charges: MonthlyCharge[] = [];
  for (let n = first; ; n += 1) {
    const at = billingDate(anchor, n);
    if (at >= seasonStartsAt) return { charges, stopsAt: seasonStartsAt };
    const end = billingDate(anchor, n + 1);
    const partial = end > seasonStartsAt;
    const cents = partial
      ? Math.round(
          (amountCents * (seasonStartsAt.getTime() - at.getTime())) /
            (end.getTime() - at.getTime()),
        )
      : amountCents;
    if (partial && amountCents > 0 && cents < MIN_CHARGE_CENTS) return { charges, stopsAt: at };
    charges.push({ at: at.toISOString(), amountCents: cents, partial });
  }
}

/**
 * How monthly bought while a coming season pass is held ends. `renewalCents` is a
 * full month's price, or null when nothing renews (PayPal, Venmo or free by code).
 */
export function seasonStopFor(args: {
  monthEndsAt: string;
  seasonStartsAt: string;
  renewalCents: number | null;
}): SeasonStop {
  const { monthEndsAt, seasonStartsAt, renewalCents } = args;
  if (renewalCents === null) return { seasonStartsAt, charges: [], stopsAt: monthEndsAt };
  const { charges, stopsAt } = monthlyChargesBefore({
    nextChargeAt: new Date(monthEndsAt),
    anchor: null,
    seasonStartsAt: new Date(seasonStartsAt),
    // A price a card cannot be charged is waived, so those renewals are free.
    amountCents: renewalCents < MIN_CHARGE_CENTS ? 0 : renewalCents,
  });
  return {
    seasonStartsAt,
    charges,
    stopsAt: charges.length > 0 ? stopsAt.toISOString() : monthEndsAt,
  };
}
