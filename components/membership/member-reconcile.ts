/**
 * A card payment can land the buyer on the membership page before the webhook
 * has recorded it, so the page asks Stripe, as the order page does.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { loadOrderForOwner } from "@/lib/commerce/orders";
import { canReconcile, reconcileStripeOrder } from "@/lib/commerce/reconcile";
import { loadCommerceSettings } from "@/lib/commerce/settings";
import type { Database } from "@/lib/database.types";

type Client = SupabaseClient<Database>;

/**
 * Confirm the account's newest unpaid membership card order, if Stripe has been
 * paid for it. The order is found by the signed-in account, never by anything in
 * the address. A failure leaves the page saying the payment is going through.
 */
export async function confirmNewestCardOrder(
  session: Client,
  admin: Client,
  userId: string,
): Promise<void> {
  try {
    const { data, error } = await session
      .from("orders")
      .select("id")
      .eq("user_id", userId)
      .eq("product_snapshot->>intake_form", "membership")
      .eq("payment_method", "stripe")
      .eq("payment_status", "unpaid")
      .order("created_at", { ascending: false })
      .order("id")
      .limit(1);
    if (error) throw new Error(error.message);
    const id = data?.[0]?.id;
    if (!id) return;
    const detail = await loadOrderForOwner(session, id);
    if (!detail || !canReconcile(detail.order, new Date())) return;
    await reconcileStripeOrder(admin, detail.order, await loadCommerceSettings(admin));
  } catch (err) {
    console.error("[membership] payment check failed", err instanceof Error ? err.message : err);
  }
}
