/**
 * The words a membership order page says about its plan, for the customer and the
 * admin alike. The context is frozen at order time, so the payment method on the
 * row decides whether it can renew: an order switched to PayPal or Venmo never does.
 */

import { ACCESS_WAITING, accessWindowWords, renewalSentence } from "@/lib/commerce/describe";
import type { Order, PaymentMethod } from "@/lib/commerce/types";
import { hoursWords } from "@/lib/membership/default-settings";
import type { MembershipContext, MembershipPlan } from "@/lib/membership/types";

/** What one manual payment buys. */
export const PERIOD_WORDS: Record<MembershipPlan, string> = {
  monthly: "one month",
  season: "one season",
  yearly: "one year",
};

const DATES_PENDING = "Set when the payment is confirmed";

type AccessOrder = Pick<Order, "payment_status" | "payment_method">;

const isManual = (method: PaymentMethod) => method === "paypal" || method === "venmo";

/**
 * A PayPal or Venmo order nobody has confirmed yet. Its stored dates are only a
 * draft: access starts from the confirmation.
 */
function awaitsManualPayment(order: AccessOrder): boolean {
  return (
    isManual(order.payment_method) &&
    order.payment_status !== "paid" &&
    order.payment_status !== "refunded"
  );
}

/** The access row of an order page, or null when the order never gave any. */
export function membershipAccessRow(
  order: AccessOrder,
  context: MembershipContext,
): { label: string; value: string } | null {
  if (order.payment_status === "cancelled") return null;
  if (context.accessWaiting) {
    return order.payment_status === "paid" ? { label: "Access", value: "Not started yet" } : null;
  }
  const words = awaitsManualPayment(order)
    ? DATES_PENDING
    : accessWindowWords(context.windowStartsAt, context.windowEndsAt) || DATES_PENDING;
  // A refunded window no longer holds, so it is not labeled as access.
  return {
    label: order.payment_status === "refunded" ? "Access before the refund" : "Access",
    value: words,
  };
}

export function membershipRenewalWords(context: MembershipContext, order: AccessOrder): string {
  if (awaitsManualPayment(order)) return "It does not renew.";
  if (context.accessWaiting) {
    const starts = context.autoRenew && !isManual(order.payment_method) && order.payment_status === "paid";
    return starts ? "Its renewal date is set when your access starts." : "It does not renew.";
  }
  if (isManual(order.payment_method)) return renewalSentence({ ...context, autoRenew: false });
  if (context.autoRenew && !context.renewsAt) return "It renews automatically until you cancel.";
  return renewalSentence(context);
}

export function membershipStatusSentence(
  order: Pick<Order, "payment_status" | "payment_method" | "customer_reported_paid_at">,
  refundedOn: string,
  activationHours: number,
  /** The order's context says its access has not been given. */
  accessWaiting = false,
): string {
  const word = order.payment_method === "venmo" ? "Venmo" : "PayPal";
  switch (order.payment_status) {
    case "unpaid":
      return "Waiting for your payment.";
    case "awaiting_confirmation":
      return order.customer_reported_paid_at
        ? `We confirm ${word} payments by hand, which can take up to ${hoursWords(activationHours)}. This page updates as soon as we do.`
        : `Waiting for your ${word} payment.`;
    case "expired":
      return "The payment did not arrive in time. Nothing was charged.";
    case "cancelled":
      return "This order was canceled.";
    case "refunded":
      return accessWaiting
        ? `This order was refunded on ${refundedOn}. It had not given any access.`
        : `This order was refunded on ${refundedOn}, and the access it paid for has ended.`;
    case "paid":
      return accessWaiting ? `This order is paid. ${ACCESS_WAITING}` : "This order is paid.";
  }
}
