/**
 * Whether a second try at ordering asked for something the open order does not
 * hold. A repeat goes to the open order (one unpaid order per subject), and the
 * order page says so only when something would otherwise be lost without a word.
 * Compared on the server from the parsed input, never from a flag of the browser.
 */

import type { Order } from "./types";

/** A fixed value: the order page matches it and never prints it. */
export const EXISTING_ORDER_QUERY = "?existing=1";

export function openOrderDiffers(
  order: Pick<Order, "payment_method" | "coupon_code" | "amount_cents"> & { intake?: unknown },
  asked: {
    method: string;
    couponCode: string | null;
    amountCents: number;
    /** A review's answers. A membership form has none. */
    answers?: Record<string, unknown>;
  },
): boolean {
  if (order.payment_method !== asked.method) return true;
  if ((order.coupon_code ?? "").toUpperCase() !== (asked.couponCode ?? "").toUpperCase()) return true;
  if (order.amount_cents !== asked.amountCents) return true;
  const held = (order.intake ?? {}) as Record<string, unknown>;
  return Object.entries(asked.answers ?? {}).some(([key, value]) => (held[key] ?? "") !== (value ?? ""));
}
