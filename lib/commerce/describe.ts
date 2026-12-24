/**
 * The words that name what an order is about, for both kinds of review.
 *
 * A team review is about "Night Owls in The League"; a trade review is about
 * "Josh Allen for Bijan Robinson and a 2027 1st". The order sheet, the lists, the
 * receipt, the Stripe line and the admin notices all need that line, and each
 * kind spells it differently, so it is written once here. Pure and client-safe.
 */

import type { PublicSharePayload } from "@/lib/signal-check/types";
import { formatEasternDate } from "@/lib/datetime";
import { easternParts } from "@/lib/relays/eastern-time";
import { oneMonthBeforeSeasonText, seasonStopText } from "@/lib/membership/season-switch";
import type { MembershipContext, MembershipPlan } from "@/lib/membership/types";
import { formatMoney } from "./constants";
import { isMembershipContext, isTradeReviewContext, type Order, type OrderContext } from "./types";

const SUMMARY_MAX = 140;

/** "Side A" or the team label the import gave it. */
export function tradeSideName(trade: PublicSharePayload, side: "a" | "b"): string {
  const found = trade.sides.find((s) => s.side === side);
  return found?.teamLabel || `Side ${side.toUpperCase()}`;
}

function joinNames(names: string[]): string {
  if (names.length === 0) return "nothing";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** "Josh Allen for Bijan Robinson and a 2027 1st", capped for a list row. */
export function tradeLine(trade: PublicSharePayload): string {
  const names = (side: "a" | "b") =>
    (trade.sides.find((s) => s.side === side)?.assets ?? []).map((a) => a.name);
  const line = `${joinNames(names("a"))} for ${joinNames(names("b"))}`;
  if (line.length <= SUMMARY_MAX) return line;
  return `${line.slice(0, SUMMARY_MAX - 3).trimEnd()}...`;
}

/**
 * "within 24 hours" for a one-day turnaround, else "within 3 days". The column
 * holds whole days with a floor of one, and a day reads better as hours.
 */
export function withinDays(days: number): string {
  if (days <= 1) return "within 24 hours";
  return `within ${days} days`;
}

const PLAN_NAMES: Record<MembershipPlan, string> = {
  monthly: "Beacon Plus Monthly",
  season: "Beacon Plus Season Pass",
  yearly: "Beacon Plus Yearly",
};

export function membershipPlanName(plan: MembershipPlan): string {
  return PLAN_NAMES[plan];
}

function endsAtMidnight(endsAt: string): boolean {
  const parts = easternParts(new Date(endsAt));
  return parts.hour === 0 && parts.minute === 0 && parts.second === 0;
}

/**
 * The instant to print as the last day of access. The end is exclusive, so a
 * window that ends at midnight Eastern last covers the day before; any other
 * ends part way through its own day.
 */
export function lastCoveredInstant(endsAt: string): string {
  return endsAtMidnight(endsAt) ? new Date(Date.parse(endsAt) - 1).toISOString() : endsAt;
}

/** A window of access in words: "through" its last whole day, else "to". */
export function accessWindowWords(startsAt: string | null, endsAt: string | null): string {
  if (!startsAt || !endsAt) return "";
  const joiner = endsAtMidnight(endsAt) ? "through" : "to";
  return `${formatEasternDate(startsAt)} ${joiner} ${formatEasternDate(lastCoveredInstant(endsAt))}`;
}

/**
 * The day a membership's access starts, when that is later than its order was placed
 * or last priced, such as one bought before the program opens. Null when access starts
 * with the payment.
 */
export function laterStartDay(
  order: Pick<Order, "created_at"> & { context: OrderContext },
): string | null {
  if (!isMembershipContext(order.context)) return null;
  const { windowStartsAt: startsAt, quotedAt } = order.context;
  const priced = quotedAt ?? order.created_at;
  return startsAt && Date.parse(startsAt) > Date.parse(priced) ? formatEasternDate(startsAt) : null;
}

/** The sentence that says so, for a payment we confirm by hand. */
export function laterStartSentence(
  order: Pick<Order, "created_at"> & { context: OrderContext },
): string | null {
  const starts = laterStartDay(order);
  return starts
    ? `This access starts ${starts}, or when we confirm your payment if that is later.`
    : null;
}

/** What a membership order stores as its subject line. */
export function membershipSummary(
  plan: MembershipPlan,
  startsAt: string | null,
  endsAt: string | null,
): string {
  const window = accessWindowWords(startsAt, endsAt);
  return window ? `${PLAN_NAMES[plan]}, ${window}` : PLAN_NAMES[plan];
}

/** Said of a paid order whose access has not been given, wherever its dates would be. */
export const ACCESS_WAITING =
  "Your access has not started yet. We are checking this order and will be in touch.";

/** The one sentence on whether a membership renews. */
export function renewalSentence(context: MembershipContext): string {
  // Its dates are only what was quoted, and the wait can move them.
  if (context.accessWaiting) return ACCESS_WAITING;
  // Whether it goes on is what the admin is settling, so nothing is promised.
  if (context.insideSeasonPass) {
    return "Your season pass already covers this time. We are checking this charge and will be in touch.";
  }
  const stop = context.seasonStop;
  if (context.autoRenew && context.renewsAt) {
    if (stop && stop.charges.length > 0) return seasonStopText(stop);
    const date = formatEasternDate(context.renewsAt);
    if (context.renewalCents === 0) {
      return `It renews automatically on ${date}, free with your code. Nothing is charged for that renewal.`;
    }
    // Monthly kept until a season: Stripe works out the price of its last part month.
    return context.renewalCents != null
      ? `It renews automatically on ${date} for ${formatMoney(context.renewalCents)}.`
      : `It renews automatically on ${date} for less than a full month's price, which covers the days until your season pass starts.`;
  }
  const end = context.windowEndsAt;
  const pass = stop
    ? ` ${oneMonthBeforeSeasonText(stop, context.freeByCoupon ? null : end)}`
    : "";
  return end
    ? `It does not renew, and ends on ${formatEasternDate(lastCoveredInstant(end))}.${pass}`
    : `It does not renew.${pass}`;
}

/** The price of a membership order, line by line, for a receipt and an order page. */
export function membershipPriceLines(
  order: Pick<Order, "amount_cents" | "discount_cents" | "coupon_code"> & {
    context: MembershipContext;
  },
): Array<{ label: string; value: string }> {
  const c = order.context;
  const lines = [{ label: "Price", value: formatMoney(c.listCents) }];
  const less = (label: string, cents: number) => {
    if (cents > 0) lines.push({ label, value: `${formatMoney(cents)} off` });
  };
  less("Mid-season price", c.seasonReductionCents);
  // What is sold is a code, never a review order. An add-on can be discounted all
  // the way to nothing and still be listed.
  if (c.reviewAddOnCents > 0 || c.reviewAddOnKind) {
    const name = c.reviewAddOnKind === "premium" ? "Premium" : "Basic";
    lines.push({ label: `${name} Review code`, value: formatMoney(c.reviewAddOnCents) });
  }
  less(order.coupon_code ? `Code ${order.coupon_code}` : "Code", c.couponDiscountCents);
  less("Credit for unused time", c.creditCents);
  if (c.usedReviewCents) {
    lines.push({
      label: "Included review was used",
      value:
        c.creditCents > 0
          ? `${formatMoney(c.usedReviewCents)} already taken off the credit`
          : "It used up the credit for unused time",
    });
  }
  // A remainder too small to charge a card is taken off with the rest.
  less("Small balance waived", order.discount_cents - c.couponDiscountCents - c.creditCents);
  lines.push({ label: "Total", value: formatMoney(order.amount_cents) });
  return lines;
}

/** The subject of an order in one line: the team and league, the trade, or the plan. */
export function orderSubjectLine(context: OrderContext): string {
  if (isMembershipContext(context)) {
    return context.summary || membershipSummary(context.plan, context.windowStartsAt, context.windowEndsAt);
  }
  if (isTradeReviewContext(context)) return context.summary || tradeLine(context.trade);
  return `${context.teamName} in ${context.leagueName}`;
}

/** The subject with its setting: the season for a team, the format for a trade. */
export function orderSubjectDetail(context: OrderContext): string {
  if (isMembershipContext(context)) return orderSubjectLine(context);
  if (isTradeReviewContext(context)) return `${orderSubjectLine(context)}, ${context.trade.formatDisplay}`;
  return `${context.teamName} in ${context.leagueName}, ${context.season}`;
}

/** The label beside that line on a receipt or an admin page. */
export function orderSubjectLabel(context: OrderContext): "Team" | "Trade" | "Membership" {
  if (isMembershipContext(context)) return "Membership";
  return isTradeReviewContext(context) ? "Trade" : "Team";
}

/** The family's public name, for a Stripe line item and a page title. */
export function productKindName(order: Pick<Order, "context">): string {
  if (isMembershipContext(order.context)) return "Beacon Plus";
  return isTradeReviewContext(order.context) ? "Trade Review" : "Personal Team Review";
}

/** Where a customer starts a new order of the same kind, in words. */
export function reorderPlace(context: OrderContext): string {
  if (isMembershipContext(context)) return "the Beacon Plus page";
  return isTradeReviewContext(context) ? "the trade calculator" : "your Game Plan";
}
