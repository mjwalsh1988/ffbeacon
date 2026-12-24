/**
 * What the order pages show for a paid membership order marked as waiting for its
 * access. The mark stays on after an admin gives access by hand, because the hourly
 * run still reads it, so the access itself is asked: the order's own period, or free
 * access given to the account since the payment. Nothing is written.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { isMembershipContext, type Order } from "@/lib/commerce/types";
import type { Database } from "@/lib/database.types";

/** The order as it came when nothing has been given, or when that cannot be read. */
export async function withGivenAccess(
  admin: SupabaseClient<Database>,
  order: Order,
): Promise<Order> {
  const { context, user_id: userId, paid_at: paidAt } = order;
  if (!isMembershipContext(context) || !context.accessWaiting) return order;
  if (order.payment_status !== "paid" || !userId || !paidAt) return order;

  const [own, free] = await Promise.all([
    admin
      .from("membership_periods")
      .select("starts_at, ends_at")
      .eq("order_id", order.id)
      .maybeSingle(),
    // A free period names no order, so the ones written since the payment count.
    admin
      .from("membership_periods")
      .select("starts_at, ends_at")
      .eq("user_id", userId)
      .eq("plan", "comp")
      .is("revoked_at", null)
      .gte("created_at", paidAt)
      .order("starts_at")
      .order("id")
      .limit(100),
  ]);
  if (own.error || free.error) {
    console.error("[orders] given access read failed", order.id, own.error ?? free.error);
    return order;
  }
  if (own.data) {
    return {
      ...order,
      context: {
        ...context,
        accessWaiting: false,
        windowStartsAt: own.data.starts_at,
        windowEndsAt: own.data.ends_at,
      },
    };
  }
  // Time added later joins on. After a gap only the last run is named.
  const run = (free.data ?? []).reduce<{ starts_at: string; ends_at: string } | null>(
    (last, p) =>
      last && Date.parse(p.starts_at) <= Date.parse(last.ends_at)
        ? { ...last, ends_at: p.ends_at }
        : p,
    null,
  );
  if (!run) return order;
  return {
    ...order,
    // Free access never renews, whatever the order was going to do.
    context: {
      ...context,
      accessWaiting: false,
      windowStartsAt: run.starts_at,
      windowEndsAt: run.ends_at,
      autoRenew: false,
      renewsAt: null,
      renewalCents: null,
      seasonStop: null,
    },
  };
}
