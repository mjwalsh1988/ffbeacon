/**
 * Starting the renewal for a paid order. This part only decides.
 */

import { isMembershipContext, type Order } from "@/lib/commerce/types";

export type RenewalStart = "not-needed" | "pending";

export async function startRenewalForOrder(
  order: Pick<Order, "context" | "payment_method">,
): Promise<RenewalStart> {
  const context = order.context;
  if (!isMembershipContext(context) || order.payment_method !== "stripe" || !context.autoRenew) {
    return "not-needed";
  }
  // TODO part 2: create the Stripe Subscription (trial_end = context.renewsAt,
  // price context.renewalCents) and its membership_subscriptions row, once.
  return "pending";
}
