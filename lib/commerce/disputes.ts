/**
 * Chargebacks. Screens say chargeback, Stripe says dispute.
 *
 * Four events, each found by the payment intent. No customer email on any of them:
 * the conversation is between the cardholder, their bank and Stripe, and every
 * timeline row here is internal. The fulfillment status is left alone, because the
 * admin decides and a delivered review is not undelivered.
 *
 * EVENTS CAN ARRIVE OUT OF ORDER. A "created" event that Stripe retries after the
 * dispute closed adds its timeline row and never reopens it.
 *
 * `disputeOutcome` is the pure decision; `applyDisputeEvent` makes the writes.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { formatMoney } from "./constants";
import type { CommerceSettings } from "./default-settings";
import { CHARGEBACK_NOTE, insertEvent, recordRefund } from "./orders";
import { notifyDisputeClosed, notifyDisputeOpened } from "./notify";
import { stripeDisputeUrl } from "./stripe";
import type { DisputeStatus, Order } from "./types";

type Client = SupabaseClient<Database>;

export const DISPUTE_EVENTS = [
  "charge.dispute.created",
  "charge.dispute.closed",
  "charge.dispute.funds_withdrawn",
  "charge.dispute.funds_reinstated",
] as const;

export type DisputeEventType = (typeof DISPUTE_EVENTS)[number];

export type StripeDispute = {
  id?: string;
  amount?: number;
  payment_intent?: string | { id?: string } | null;
  reason?: string | null;
  status?: string | null;
  evidence_details?: { due_by?: number | null } | null;
};

export function closedStatus(status: string | null | undefined): DisputeStatus {
  if (status === "won" || status === "lost" || status === "warning_closed") return status;
  return "warning_closed";
}

function closedWord(status: DisputeStatus): "won" | "lost" | "closed" {
  return status === "won" || status === "lost" ? status : "closed";
}

export type DisputeTarget = "primary" | "duplicate";

export type DisputeOutcome = {
  /** What the row gets before anything else. */
  columns: Partial<Pick<Order, "dispute_id" | "dispute_status" | "disputed_at" | "duplicate_resolved_at">>;
  event: { kind: "dispute_opened" | "dispute_updated" | "dispute_closed" | "note"; title: string };
  /** Cents to record as gone. */
  refundCents: number;
  notify: "opened" | "closed" | null;
};

/** Whether the order already holds the result of this dispute. */
function alreadyClosed(
  order: Pick<Order, "dispute_id" | "dispute_status">,
  dispute: StripeDispute,
): boolean {
  if (!order.dispute_status || order.dispute_status === "open") return false;
  // A result with no id was stored by a closed event that came first.
  return !order.dispute_id || order.dispute_id === dispute.id;
}

/** The decision for one event. Pure. */
export function disputeOutcome(
  type: DisputeEventType,
  dispute: StripeDispute,
  target: DisputeTarget,
  eventIso: string,
  order: Pick<Order, "dispute_id" | "dispute_status">,
): DisputeOutcome {
  if (target === "duplicate") {
    return {
      columns: { duplicate_resolved_at: eventIso },
      event: { kind: "note", title: "A chargeback landed on the duplicate payment" },
      refundCents: 0,
      notify: null,
    };
  }

  switch (type) {
    case "charge.dispute.created":
      if (alreadyClosed(order, dispute)) {
        return {
          columns: { disputed_at: eventIso },
          event: {
            kind: "dispute_opened",
            title: "Chargeback opened (this notice arrived after it closed)",
          },
          refundCents: 0,
          notify: null,
        };
      }
      return {
        columns: {
          dispute_id: dispute.id ?? null,
          dispute_status: "open",
          disputed_at: eventIso,
        },
        event: { kind: "dispute_opened", title: "Chargeback opened" },
        refundCents: 0,
        notify: "opened",
      };
    case "charge.dispute.funds_withdrawn":
      return {
        columns: {},
        event: { kind: "dispute_updated", title: "Stripe withdrew the disputed funds" },
        refundCents: 0,
        notify: null,
      };
    case "charge.dispute.funds_reinstated":
      return {
        columns: {},
        event: { kind: "dispute_updated", title: "Stripe returned the disputed funds" },
        refundCents: 0,
        notify: null,
      };
    case "charge.dispute.closed": {
      const status = closedStatus(dispute.status);
      return {
        // The id is what a late "created" event is matched against.
        columns: { ...(dispute.id ? { dispute_id: dispute.id } : {}), dispute_status: status },
        event: { kind: "dispute_closed", title: `Chargeback closed: ${closedWord(status)}` },
        refundCents: status === "lost" ? (dispute.amount ?? 0) : 0,
        notify: "closed",
      };
    }
  }
}

function dueByIso(dispute: StripeDispute): string | null {
  const due = dispute.evidence_details?.due_by;
  return typeof due === "number" ? new Date(due * 1000).toISOString() : null;
}

export type DisputeNotice = () => Promise<void>;

/**
 * Apply one event to one order. Returns the notice for the caller to run in
 * `after()`, or null. A redelivered event cannot double a refund: `recordRefund`
 * stops at the amount paid and the webhook ledger stops the delivery first.
 */
export async function applyDisputeEvent(
  admin: Client,
  order: Order,
  type: DisputeEventType,
  dispute: StripeDispute,
  target: DisputeTarget,
  eventIso: string,
  settings: CommerceSettings,
): Promise<DisputeNotice | null> {
  const outcome = disputeOutcome(type, dispute, target, eventIso, order);

  if (Object.keys(outcome.columns).length > 0) {
    const write = admin.from("orders").update(outcome.columns).eq("id", order.id);
    // Conditional on the status the decision was made from, so a closed event handled
    // at the same moment is not overwritten. Thrown, so Stripe sends this one again.
    const { data, error } = await (
      order.dispute_status
        ? write.eq("dispute_status", order.dispute_status)
        : write.is("dispute_status", null)
    )
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("The chargeback status changed. Try again.");
  }

  await insertEvent(admin, {
    orderId: order.id,
    kind: outcome.event.kind,
    actor: "system",
    visible: false,
    title: outcome.event.title,
    data: {
      disputeId: dispute.id ?? null,
      amount: dispute.amount ?? null,
      reason: dispute.reason ?? null,
      dueBy: dispute.evidence_details?.due_by ?? null,
    },
  });

  let recorded = "Nothing else was recorded.";
  if (outcome.refundCents > 0) {
    const result = await recordRefund(admin, order, {
      deltaCents: outcome.refundCents,
      note: CHARGEBACK_NOTE,
      refundedAtIso: eventIso,
      actor: "system",
      visibleToCustomer: false,
    });
    if (result.applied) {
      recorded = `${formatMoney(result.deltaCents)} recorded as money gone.`;
    } else if (result.error) {
      throw new Error(result.error);
    }
  }

  const paymentIntent = order.stripe_payment_intent_id;
  if (outcome.notify === "opened") {
    return () =>
      notifyDisputeOpened(admin, order, settings, {
        amountCents: dispute.amount ?? 0,
        reason: dispute.reason ?? null,
        dueByIso: dueByIso(dispute),
        disputeUrl: paymentIntent ? stripeDisputeUrl(paymentIntent, order.livemode) : null,
        fulfillment: order.fulfillment_status,
      });
  }
  if (outcome.notify === "closed") {
    const status = closedStatus(dispute.status);
    return () =>
      notifyDisputeClosed(admin, order, settings, { outcome: closedWord(status), recorded });
  }
  return null;
}
