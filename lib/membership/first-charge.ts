/**
 * How far ahead a renewal's first charge can be.
 *
 * A renewal is a Stripe subscription that waits, as a trial, until the day it
 * first charges. Stripe refuses a trial end more than 730 days ahead, when the
 * subscription is made and when it is changed ("The maximum number of trial
 * period days is 730"). Checked against Stripe test mode on 2026-12-24: 729 days
 * is accepted, 731 is refused.
 *
 * A first charge that far ahead is rare: it takes access already paid for well
 * into the future, such as a season pass bought by card while next season's is
 * already held by PayPal. Such a purchase is sold as one payment that does not
 * renew, and checkout says so, instead of promising a renewal Stripe will never
 * accept. One day under Stripe's limit, so a date that passes at checkout still
 * passes when the subscription is made a little later.
 *
 * Pure and client-safe.
 */

export const FIRST_CHARGE_MAX_DAYS = 729;

const DAY_MS = 24 * 60 * 60 * 1000;

/** True when Stripe would refuse a first charge on this day. */
export function firstChargeTooFar(at: string | Date | number, now: number = Date.now()): boolean {
  const time = at instanceof Date ? at.getTime() : typeof at === "number" ? at : Date.parse(at);
  if (!Number.isFinite(time)) return false;
  return time - now > FIRST_CHARGE_MAX_DAYS * DAY_MS;
}
