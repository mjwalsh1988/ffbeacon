/**
 * Starting the renewal for a paid order. An order that does not renew can still
 * replace an earlier renewal: an upgrade paid by PayPal or Venmo must not leave
 * the smaller plan charging the card.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { isMembershipContext, type Order } from "@/lib/commerce/types";
import type { Database } from "@/lib/database.types";
import { createSubscriptionForOrder, replaceEarlierRenewal, type RenewalResult } from "./stripe";

export type RenewalStart = RenewalResult;

export async function startRenewalForOrder(
  admin: SupabaseClient<Database>,
  order: Order,
): Promise<RenewalStart> {
  const context = order.context;
  if (!isMembershipContext(context)) return "not-needed";
  if (order.payment_method !== "stripe" || !context.autoRenew) {
    if (context.upgradeFromPlan) await replaceEarlierRenewal(admin, order);
    return "not-needed";
  }
  return createSubscriptionForOrder(admin, order);
}
