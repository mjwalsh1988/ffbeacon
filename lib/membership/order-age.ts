/**
 * How long an unpaid membership order holds its price. Pure.
 *
 * An upgrade's credit is worth less every day, so an order may not be kept open
 * by reopening its payment page: by card it lasts 24 hours from when it was
 * priced, by PayPal or Venmo the manual payment window. Past that it is a new
 * purchase and is priced again. It is priced when it is placed, and again when
 * it is reopened (context.quotedAt).
 */

import { isMembershipContext, type Order } from "@/lib/commerce/types";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

type AgeFields = Pick<Order, "context" | "created_at">;

export function orderQuotedAt(order: AgeFields): Date {
  const quotedAt = isMembershipContext(order.context) ? order.context.quotedAt : null;
  return new Date(quotedAt ?? order.created_at);
}

/** When a card order stops holding its price; null for anything but a membership. */
export function cardDeadline(order: AgeFields): Date | null {
  if (!order.context || !isMembershipContext(order.context)) return null;
  return new Date(orderQuotedAt(order).getTime() + DAY_MS);
}

export function isPastCardDeadline(order: AgeFields, now: Date): boolean {
  const deadline = cardDeadline(order);
  return deadline !== null && now >= deadline;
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
