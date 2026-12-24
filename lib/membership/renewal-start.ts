/**
 * Starting the renewal for a paid order. An order that does not renew can still
 * replace an earlier renewal: an upgrade paid by PayPal or Venmo must not leave
 * the smaller plan charging the card. A season pass bought ahead can instead keep
 * monthly running until the season, whatever paid for it.
 *
 * A payment confirmed late can name no renewal, or one that is gone, while a
 * newer renewal of a smaller plan runs. That one is ended too, or reported to the
 * admin when it still has months to charge before the season pass starts.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { isMembershipContext, type Order } from "@/lib/commerce/types";
import type { Database } from "@/lib/database.types";
import { insertMembershipEvent } from "./events";
import {
  createSubscriptionForOrder,
  keepMonthlyUntilSeason,
  replaceEarlierRenewal,
  type RenewalResult,
} from "./stripe";

export type RenewalStart = RenewalResult;

export async function startRenewalForOrder(
  admin: SupabaseClient<Database>,
  order: Order,
): Promise<RenewalStart> {
  const context = order.context;
  if (!isMembershipContext(context)) return "not-needed";
  if (order.payment_method !== "stripe" || !context.autoRenew) {
    // A renewal payment replaces nothing.
    if (context.renewal) return "not-needed";
    const kept =
      context.monthlyEnding?.choice === "until-season" &&
      (await keepMonthlyUntilSeason(admin, order));
    if (!kept && (await replaceEarlierRenewal(admin, order)) === "left") {
      await reportLeftRenewal(admin, order);
    }
    return "not-needed";
  }
  return createSubscriptionForOrder(admin, order);
}

const LEFT = "smaller_renewal_left";

/** Tell the admin, once per order, about a monthly renewal nobody was asked about. */
async function reportLeftRenewal(admin: SupabaseClient<Database>, order: Order): Promise<void> {
  const { data, error } = await admin
    .from("membership_events")
    .select("id")
    .eq("order_id", order.id)
    .eq("kind", LEFT)
    .limit(1);
  if (error) throw new Error(error.message);
  if (data?.length) return;
  await insertMembershipEvent(admin, {
    userId: order.user_id,
    kind: LEFT,
    orderId: order.id,
    title: "A season pass was paid for while a newer monthly renewal runs",
  });
  // Loaded here: the notice module imports the order module, which imports this one.
  const { notifyMembershipAdmin } = await import("./notify");
  await notifyMembershipAdmin(null, {
    subject: "A season pass was paid for while monthly still renews",
    lines: [
      `Order ${order.order_number} is a season pass that starts later. Its member started a monthly renewal after placing that order, and was not asked what should happen to it.`,
      "Monthly keeps charging the card until it is turned off. Ask the member what they want, then turn the monthly renewal off from their page under Membership if it should stop.",
    ],
  });
}
