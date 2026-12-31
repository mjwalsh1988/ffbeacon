/**
 * A refund made before its payment was recorded. The refund's own event may have
 * found no order, so Stripe is asked once the payment is on the order. Shared by the
 * first payment (markPaidIfWon, the webhook) and by a renewal's.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { stripeMode, stripeRequest } from "@/lib/stripe/client";
import { emailCustomer, newRefundCents, readOrder, recordRefund } from "./orders";
import type { Order } from "./types";

type Client = SupabaseClient<Database>;

/** What Stripe has already given back of a payment, and when it last did. */
async function refundedAtStripe(
  paymentIntentId: string,
): Promise<{ cents: number; atIso: string } | null> {
  const list = await stripeRequest<{
    data?: Array<{ amount?: number; status?: string | null; created?: number }>;
  }>(`/refunds?payment_intent=${encodeURIComponent(paymentIntentId)}&limit=100`, {
    method: "GET",
  });
  if (!list.ok) throw new Error("Stripe could not list the refunds of a payment.");
  const refunds = (list.data.data ?? []).filter(
    (r) => r.status !== "failed" && r.status !== "canceled",
  );
  const cents = refunds.reduce((sum, r) => sum + (r.amount ?? 0), 0);
  if (cents <= 0) return null;
  const last = Math.max(...refunds.map((r) => r.created ?? 0));
  return { cents, atIso: new Date(last > 0 ? last * 1000 : Date.now()).toISOString() };
}

export type EarlierRefund = { full: boolean; email: () => Promise<void> };

/**
 * Pass the order as read AFTER its payment was recorded: a refund made from then on
 * finds the order by itself. Null when there is nothing new. Throws when Stripe or
 * the write gave no answer, and never touches the recorded payment.
 */
export async function recordEarlierRefund(
  admin: Client,
  order: Order | null,
): Promise<EarlierRefund | null> {
  if (!order?.stripe_payment_intent_id || order.payment_status !== "paid") return null;
  // A payment of the other Stripe mode does not exist for this key.
  if (stripeMode(order.livemode) === "other") return null;
  const refunded = await refundedAtStripe(order.stripe_payment_intent_id);
  if (!refunded) return null;
  const result = await recordRefund(admin, order, {
    deltaCents: newRefundCents(order, refunded.cents),
    note: null,
    refundedAtIso: refunded.atIso,
    actor: "system",
    visibleToCustomer: true,
  });
  if (!result.applied) {
    if (result.error) throw new Error(result.error);
    return null;
  }
  return {
    full: result.full,
    email: async () => {
      const fresh = (await readOrder(admin, order.id)) ?? order;
      await emailCustomer(admin, fresh, "E8", {
        refundDeltaCents: result.deltaCents,
        refundTotalCents: result.totalCents,
        refundedAtIso: refunded.atIso,
      });
    },
  };
}
