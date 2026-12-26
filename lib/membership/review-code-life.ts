/**
 * How long an included review code lasts: the date it stops working and the
 * words that say so, from one place. Pure and client-safe.
 */

import { endOfEasternDay } from "@/lib/commerce/coupon-expiry";
import { formatEasternLongDate } from "@/lib/datetime";
import type { MembershipSettings } from "./default-settings";
import { programStart } from "./features";
import { addMonthsEastern } from "./periods";

/**
 * The last moment an included review code works. Owner decisions:
 * - counted from the day the code is made, so one made late does not lose time
 *   (2026-12-26), or from the day the program opens when that is later, so a
 *   membership bought ahead does not lose code time to the wait (2026-12-24);
 * - it works through the end of its last Eastern day, and the terms' rule and
 *   the sales and checkout sentences below are approved (2026-12-26).
 */
export function reviewCodeExpiry(issuedAt: Date, settings: MembershipSettings): Date {
  const opens = programStart(settings);
  const from = opens.getTime() > issuedAt.getTime() ? opens : issuedAt;
  return endOfEasternDay(addMonthsEastern(from, settings.perks.validMonths));
}

/** The rule in words. The terms always use the full form. */
export function reviewCodeLifeWords(settings: MembershipSettings, form: "full" | "open"): string {
  const months = settings.perks.validMonths;
  const life = `expires ${months} ${months === 1 ? "month" : "months"} after we issue it`;
  return form === "full" ? `${life}, or after Beacon Plus starts if that is later` : life;
}

/** For the sales page and checkout: short once the program is open, dated before. */
export function reviewCodeLifeSentence(
  settings: MembershipSettings,
  now: Date,
  subject: "It" | "The review code",
): string {
  const opens = programStart(settings);
  if (now >= opens) return `${subject} ${reviewCodeLifeWords(settings, "open")}.`;
  const date = formatEasternLongDate(opens.toISOString());
  return `${subject} ${reviewCodeLifeWords(settings, "full")}. Beacon Plus starts on ${date}.`;
}
