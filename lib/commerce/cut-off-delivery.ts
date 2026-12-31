/**
 * What an earlier delivery of a Stripe event left undone when the server stopped
 * partway. The money is saved first, so the next delivery finds it recorded; what can
 * be missing is the timeline row and the emails after it.
 *
 * The orders webhook calls these only for an event its ledger already holds
 * unfinished. "recent" means the earlier delivery may still be running, so missing
 * work is thrown and Stripe sends the event again later. "dead" means it is over, and
 * the work is done here.
 *
 * The missing work can also belong to someone else who is still running: another
 * event, the order page check or the hourly job. Each saves the order first, so an
 * order saved within the same limit is treated as "recent" too. Two late deliveries at
 * the same moment, on an order nobody has saved lately, can still both do it.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { formatMoney } from "./constants";
import type { CommerceSettings } from "./default-settings";
import { notifyOrderPaid } from "./notify";
import { emailCustomer, insertEvent, readOrder } from "./orders";
import type { EventKind, Order } from "./types";

type Client = SupabaseClient<Database>;

export type EarlierDelivery = "none" | "recent" | "dead";
type FollowUp = () => Promise<void>;

/** The webhook's maxDuration (app/api/orders/webhook/route.ts), in milliseconds. */
const RUN_LIMIT_MS = 300_000;

/** Whether work that last showed a sign of life at this time must be over. */
export function mustBeOver(iso: string | null | undefined): boolean {
  return Date.now() - Date.parse(iso ?? "") > RUN_LIMIT_MS;
}

/** Pass the order as read before this delivery's own writes to it. */
function mayRepair(earlier: EarlierDelivery, order: Pick<Order, "updated_at">): void {
  if (earlier === "recent" || !mustBeOver(order.updated_at)) {
    throw new Error("The rest of this order's work may still be running. Try again.");
  }
}

/** Whether the row an earlier delivery should have written has to be written now. */
export async function rowIsMissing(
  admin: Client,
  earlier: EarlierDelivery,
  order: Pick<Order, "id" | "updated_at">,
  kind: EventKind,
  paymentIntentId?: string,
): Promise<boolean> {
  if (earlier === "none") return false;
  let query = admin.from("order_events").select("id").eq("order_id", order.id).eq("kind", kind);
  if (paymentIntentId) query = query.eq("data->>paymentIntentId", paymentIntentId);
  const { data, error } = await query.limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  if (data) return false;
  mayRepair(earlier, order);
  return true;
}

/**
 * The "Payment received" row and the owner's notice. The receipt has a status of its
 * own and the hourly job sends it, so no attempt at one is the sign that the emails
 * after the payment never started.
 */
export async function finishPaid(
  admin: Client,
  order: Order,
  settings: CommerceSettings,
  earlier: EarlierDelivery,
): Promise<FollowUp | null> {
  if (earlier === "none") return null;
  const noRow = await rowIsMissing(admin, earlier, order, "paid");
  const noEmails = order.payment_status === "paid" && order.receipt_email_attempts === 0;
  if (!noRow && !noEmails) return null;
  mayRepair(earlier, order);
  if (noRow) {
    await insertEvent(admin, {
      orderId: order.id,
      kind: "paid",
      actor: "system",
      title: "Payment received",
      data: { via: "stripe" },
    });
  }
  return noEmails ? () => notifyOrderPaid(admin, order.id, settings) : null;
}

/**
 * The refund row and the customer's email, for a refund whose total is the order's
 * total now. A refund the admin typed in, or a lost chargeback, sends no email.
 */
export async function finishRefund(
  admin: Client,
  order: Order,
  refundedAtIso: string,
  earlier: EarlierDelivery,
): Promise<FollowUp | null> {
  const totalCents = order.refunded_cents;
  if (earlier === "none" || totalCents <= 0) return null;

  const { data: last, error } = await admin
    .from("order_events")
    .select("actor, visible_to_customer, data")
    .eq("order_id", order.id)
    .eq("kind", "refunded")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const said = (last?.data ?? {}) as { deltaCents?: number; totalCents?: number };
  const written = said.totalCents ?? 0;
  if (written > totalCents) return null;

  let deltaCents = totalCents - written;
  if (deltaCents === 0) {
    if (last?.actor !== "system" || !last.visible_to_customer) return null;
    const { data: emails, error: emailsError } = await admin
      .from("order_events")
      .select("data")
      .eq("order_id", order.id)
      .eq("kind", "email_sent")
      .eq("data->>template", "E8")
      .limit(100);
    if (emailsError) throw new Error(emailsError.message);
    const told = (emails ?? []).some(
      ({ data }) =>
        (data as { extra?: { refundTotalCents?: number } } | null)?.extra?.refundTotalCents ===
        totalCents,
    );
    if (told) return null;
    deltaCents = said.deltaCents ?? totalCents;
    mayRepair(earlier, order);
  } else {
    mayRepair(earlier, order);
    await insertEvent(admin, {
      orderId: order.id,
      kind: "refunded",
      actor: "system",
      title: totalCents >= order.amount_cents ? "Refunded" : "Partly refunded",
      body: `${formatMoney(deltaCents)} refunded to the original payment method`,
      data: { deltaCents, totalCents },
    });
  }
  return async () => {
    const fresh = (await readOrder(admin, order.id)) ?? order;
    await emailCustomer(admin, fresh, "E8", {
      refundDeltaCents: deltaCents,
      refundTotalCents: totalCents,
      refundedAtIso,
    });
  };
}
