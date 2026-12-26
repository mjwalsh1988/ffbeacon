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
import { alertOncePerOrder, LEFT_RENEWAL_KIND, leftRenewalNotice } from "./admin-alerts";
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

/** Tell the admin, once per order, about a monthly renewal nobody was asked about. */
async function reportLeftRenewal(admin: SupabaseClient<Database>, order: Order): Promise<void> {
  const notice = leftRenewalNotice(order.order_number);
  const saved = await alertOncePerOrder(
    admin,
    {
      userId: order.user_id,
      kind: LEFT_RENEWAL_KIND,
      orderId: order.id,
      title: "A season pass was paid for while a newer monthly renewal runs",
    },
    notice,
  );
  if (saved) return;
  // Nothing brings this order back, so with no event it is emailed all the same.
  // Loaded here: the notice module imports the order module, which imports this one.
  const { notifyMembershipAdmin } = await import("./notify");
  // Failing the step has the hourly run repeat it.
  if (!(await notifyMembershipAdmin(null, notice))) {
    throw new Error("The admin was not told about a monthly renewal that still runs.");
  }
}
