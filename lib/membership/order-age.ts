/**
 * How long an unpaid order holds its price. Pure.
 *
 * A price goes stale (an upgrade's credit is worth less every day, a code
 * expires), so an order may not be kept open by reopening its payment page: by
 * card it lasts 24 hours from when it was priced, a review order as much as a
 * membership. A membership paid by PayPal or Venmo lasts the manual payment
 * window. Past that it is a new purchase and is priced again. An order is priced
 * when it is placed, and a membership again when it is reopened
 * (context.quotedAt).
 */

import { isMembershipContext, type Order } from "@/lib/commerce/types";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

type AgeFields = Pick<Order, "context" | "created_at">;

export function orderQuotedAt(order: AgeFields): Date {
  const quotedAt = order.context && isMembershipContext(order.context) ? order.context.quotedAt : null;
  return new Date(quotedAt ?? order.created_at);
}

/** When a card order stops holding its price. */
export function cardDeadline(order: AgeFields): Date {
  return new Date(orderQuotedAt(order).getTime() + DAY_MS);
}

export function isPastCardDeadline(order: AgeFields, now: Date): boolean {
  return now >= cardDeadline(order);
}

/** When a PayPal or Venmo order closes: the window runs from the price, not from now. */
export function manualDeadline(order: AgeFields, now: Date, windowDays: number): Date {
  const fresh = now.getTime() + windowDays * DAY_MS;
  if (!isMembershipContext(order.context)) return new Date(fresh);
  return new Date(Math.min(fresh, orderQuotedAt(order).getTime() + windowDays * DAY_MS));
}

/**
 * The window after the admin says a payment was not found. The customer always
 * gets a day to answer that email, and a membership gets no more than that past
 * its own deadline.
 */
export function manualDeadlineAfterNotFound(order: AgeFields, now: Date, windowDays: number): Date {
  const deadline = manualDeadline(order, now, windowDays);
  return new Date(Math.max(deadline.getTime(), now.getTime() + DAY_MS));
}
