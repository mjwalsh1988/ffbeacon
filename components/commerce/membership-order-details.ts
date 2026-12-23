/**
 * The words a membership order page says about its plan, for the customer and the
 * admin alike. The context is frozen at order time, so the payment method on the
 * row decides whether it can renew: an order switched to PayPal or Venmo never does.
 */

import { accessWindowWords, renewalSentence } from "@/lib/commerce/describe";
import type { Order, PaymentMethod } from "@/lib/commerce/types";
import type { MembershipContext, MembershipPlan } from "@/lib/membership/types";

/** What one manual payment buys. */
export const PERIOD_WORDS: Record<MembershipPlan, string> = {
  monthly: "one month",
  season: "one season",
  yearly: "one year",
};

export function membershipAccessWords(context: MembershipContext): string {
  return accessWindowWords(context.windowStartsAt, context.windowEndsAt) || "Set when the payment is confirmed";
}

export function membershipRenewalWords(context: MembershipContext, method: PaymentMethod): string {
  if (method === "paypal" || method === "venmo") return renewalSentence({ ...context, autoRenew: false });
  if (context.autoRenew && !context.renewsAt) return "It renews automatically by card until you cancel.";
  return renewalSentence(context);
}

export function membershipStatusSentence(
  order: Pick<Order, "payment_status" | "payment_method" | "customer_reported_paid_at">,
  refundedOn: string,
): string {
  const word = order.payment_method === "venmo" ? "Venmo" : "PayPal";
  switch (order.payment_status) {
    case "unpaid":
      return "Waiting for your card payment.";
    case "awaiting_confirmation":
      return order.customer_reported_paid_at
        ? `We confirm ${word} payments by hand, which can take up to 24 hours. This page updates as soon as we do.`
        : `Waiting for your ${word} payment.`;
    case "expired":
      return "The payment did not arrive in time. Nothing was charged.";
    case "cancelled":
      return "This order was canceled.";
    case "refunded":
      return `This order was refunded on ${refundedOn}, and the access it paid for has ended.`;
    case "paid":
      return "This order is paid.";
  }
}
