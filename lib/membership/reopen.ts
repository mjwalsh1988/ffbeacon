/**
 * Whether an unpaid membership order may still be paid as it stands.
 *
 * An order still inside its payment window holds its price, so it is quoted as of
 * the moment it was placed (an upgrade's credit shrinks by the second). An
 * expired one is a new purchase, quoted now, with its code checked again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { getIsAdmin } from "@/lib/admin-auth";
import { resolveCoupon } from "@/lib/commerce/coupons";
import type { Coupon, Order } from "@/lib/commerce/types";
import { draftMembership } from "./checkout";
import { loadMembershipSettings } from "./settings";
import type { MembershipContext } from "./types";

type Client = SupabaseClient<Database>;

const AGAIN = "Start again from the Beacon Plus page.";

export async function membershipReopenRefusal(
  admin: Client,
  order: Order,
  context: MembershipContext,
  userId: string,
  now: Date = new Date(),
): Promise<string | null> {
  const settings = await loadMembershipSettings(admin);
  if (!settings.sales.enabled && !(await getIsAdmin())) {
    return "Beacon Plus is not on sale right now.";
  }
  const expired = order.payment_status === "expired";

  let coupon: Coupon | null = null;
  if (order.coupon_id) {
    const { data, error } = await admin
      .from("coupons")
      .select("*")
      .eq("id", order.coupon_id)
      .maybeSingle();
    if (error || !data || !data.is_active) return `That code is not valid. ${AGAIN}`;
    coupon = data as Coupon;
    // An expired order released its use of the code, so the limits apply again.
    if (expired) {
      const resolved = await resolveCoupon(
        admin,
        coupon.code,
        {
          id: order.product_id as string,
          family: order.product_snapshot.family,
          price_cents: order.list_price_cents,
        },
        userId,
        now,
      );
      if (!resolved.ok) return `${resolved.message} ${AGAIN}`;
    }
  }

  const drafted = await draftMembership(admin, {
    userId,
    plan: context.plan,
    includeReviewAddOn: context.reviewAddOnCents > 0,
    coupon,
    settings,
    now: expired ? now : new Date(order.created_at),
  });
  if (!drafted.ok) return `${drafted.message} ${AGAIN}`;
  const { quote, product } = drafted.draft;
  if (quote.amountCents !== order.amount_cents || product.id !== order.product_id) {
    return `The price of this order has changed. ${AGAIN}`;
  }
  return null;
}
