/**
 * When a coupon or code expires. Owner decision, 2026-12-26: an expiry is always
 * the end of its Eastern day, 11:59 PM and never midnight at the start of it.
 * The code is accepted through that moment and refused after it.
 *
 * Every writer of coupons.expires_at rounds up through here, and every check
 * compares the stored moment. Pure and client-safe.
 */

import { easternAddDaysAt, easternEpoch, parseCalendarDate } from "@/lib/relays/eastern-time";

/** The last millisecond of the Eastern day `at` falls on. */
export function endOfEasternDay(at: Date): Date {
  return new Date(easternAddDaysAt(at, 1, 0) - 1);
}

/** The same for a stored ISO moment. */
export function endOfEasternDayIso(iso: string): string {
  return endOfEasternDay(new Date(iso)).toISOString();
}

/** For an end date that was filled in and cannot be stored. It must never become "no end". */
export const UNREADABLE_END = "Enter the last day as a real date, or leave it empty for no end.";

export const UNREADABLE_START = "Enter the start as a real date and time, or leave it empty to start now.";
export const END_BEFORE_START = "The end must come after the start.";

/** An end outside these years is a typing mistake, and year 10000 cannot be stored. */
export function isStorableEnd(at: Date): boolean {
  if (Number.isNaN(at.getTime())) return false;
  const year = endOfEasternDay(at).getUTCFullYear();
  return year >= 2000 && year <= 9999;
}

/** A date input's "YYYY-MM-DD" as the end of that Eastern day. Null when empty or unreadable. */
export function endOfEasternDateIso(date: string): string | null {
  const day = parseCalendarDate(date);
  if (!day) return null;
  const noon = new Date(easternEpoch(day.year, day.month, day.day, 12));
  return isStorableEnd(noon) ? endOfEasternDay(noon).toISOString() : null;
}

/** True once the stored moment has passed. A code with no end never expires. */
export function couponHasExpired(expiresAt: string | null, now: Date): boolean {
  return expiresAt !== null && Date.parse(expiresAt) < now.getTime();
}
