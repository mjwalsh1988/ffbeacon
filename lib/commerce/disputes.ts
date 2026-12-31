/**
 * Chargebacks. Screens say chargeback, Stripe says dispute.
 *
 * Four events, each found by the payment intent. No customer email on any of them:
 * the conversation is between the cardholder, their bank and Stripe, and every
 * timeline row here is internal. The fulfillment status is left alone, because the
 * admin decides and a delivered review is not undelivered.
 *
 * EVENTS CAN ARRIVE OUT OF ORDER. A "created" event that Stripe retries after the
 * dispute closed adds its timeline row and never reopens it. A payment can also be
 * disputed twice: the order keeps the newest one, and the result of an earlier one
 * is a timeline row that leaves it open. If that earlier one was lost, its money is
 * still recorded as gone. When the newest closes without a loss first, the order goes
 * back to the earlier one and stays open. Once any of them is lost, no later close
 * shows the order as anything but lost.
 *
 * The order holds one dispute, so the timeline rows are the record of the others: a
 * row that cannot be written is an error, and Stripe sends the event again. Two
 * events handled at once are each checked against the other after their writes.
 *
 * A chargeback on a SECOND payment for an order leaves the order and its money alone.
 * It is an internal note and an email to the owner, and the duplicate stays flagged:
 * only a full refund or the admin's button settles it.
 *
 * A chargeback on a membership payment also holds the account's card renewal while it
 * is open (lib/membership/chargeback-hold.ts). The order says whether it is open, so a
 * hold that could not be settled here is settled by the hourly run.
 *
 * `disputeOutcome` is the pure decision; `applyDisputeEvent` makes the writes.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { stripeMode } from "@/lib/stripe/client";
import { endChargebackHolds, settleChargebackHolds } from "@/lib/membership/chargeback-hold";
import { formatMoney } from "./constants";
import type { CommerceSettings } from "./default-settings";
import { CHARGEBACK_NOTE, insertEvent, recordRefund } from "./orders";
import { notifyDisputeClosed, notifyDisputeOpened } from "./notify";
import { closeOpenSession, stripeDisputeUrl } from "./stripe";
import type { DisputeStatus, Order, OrderEvent } from "./types";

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

const ANOTHER_OPEN = "Another one on this payment is still open";
const ANOTHER_LOST = "Another one on this payment was lost, so the order stays lost";

function closedWord(status: DisputeStatus): "won" | "lost" | "closed" {
  return status === "won" || status === "lost" ? status : "closed";
}

export type DisputeTarget = "primary" | "duplicate";

export type DisputeOutcome = {
  /** What the row gets before anything else. */
  columns: Partial<Pick<Order, "dispute_id" | "dispute_status" | "disputed_at">>;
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

/** What the timeline says of every dispute on the payment. */
export type DisputeHistory = {
  /** Oldest first. `at` is when Stripe opened it. */
  opened: { id: string; at: string }[];
  closed: ReadonlySet<string>;
  lost: ReadonlySet<string>;
};

const NO_HISTORY: DisputeHistory = { opened: [], closed: new Set(), lost: new Set() };

/** A second payment's disputes are notes, and only a closed one's has a result. */
const HISTORY_KINDS: Record<DisputeTarget, OrderEvent["kind"][]> = {
  primary: ["dispute_opened", "dispute_closed"],
  duplicate: ["note"],
};

async function readHistory(
  admin: Client,
  orderId: string,
  target: DisputeTarget = "primary",
): Promise<DisputeHistory> {
  const { data, error } = await admin
    .from("order_events")
    .select("id, kind, data, created_at")
    .eq("order_id", orderId)
    .in("kind", HISTORY_KINDS[target])
    .order("created_at")
    .order("id")
    .limit(1000);
  if (error) throw new Error(error.message);
  const opened: DisputeHistory["opened"] = [];
  const closed = new Set<string>();
  const lost = new Set<string>();
  for (const row of data ?? []) {
    const { disputeId, at, result } = (row.data ?? {}) as {
      disputeId?: string | null;
      at?: string;
      result?: string | null;
    };
    if (!disputeId) continue;
    if (row.kind === "dispute_closed" || (row.kind === "note" && result)) {
      closed.add(disputeId);
      if (result === "lost") lost.add(disputeId);
    } else opened.push({ id: disputeId, at: at ?? row.created_at });
  }
  return { opened, closed, lost };
}

/** The newest dispute other than this one that opened and has not closed. */
function stillOpen(history: DisputeHistory, dispute: StripeDispute) {
  return (
    history.opened
      .filter(({ id }) => id !== dispute.id && !history.closed.has(id))
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
      .at(-1) ?? null
  );
}

/** Whether the order has a different dispute open than the one this event names. */
function anotherOpen(
  order: Pick<Order, "dispute_id" | "dispute_status">,
  dispute: StripeDispute,
  history: DisputeHistory,
): boolean {
  return (
    order.dispute_status === "open" &&
    !!order.dispute_id &&
    !!dispute.id &&
    order.dispute_id !== dispute.id &&
    !history.closed.has(order.dispute_id)
  );
}

/** An event on the second payment. The order's own columns and money are never touched. */
function duplicateOutcome(
  type: DisputeEventType,
  dispute: StripeDispute,
  history: DisputeHistory,
): DisputeOutcome {
  const said = (title: string, notify: DisputeOutcome["notify"]): DisputeOutcome => ({
    columns: {},
    event: { kind: "note", title },
    refundCents: 0,
    notify,
  });
  switch (type) {
    case "charge.dispute.created":
      return dispute.id && history.closed.has(dispute.id)
        ? said("Chargeback opened on the duplicate payment (this notice arrived after it closed)", null)
        : said("Chargeback opened on the duplicate payment", "opened");
    case "charge.dispute.funds_withdrawn":
      return said("Stripe withdrew the disputed funds of the duplicate payment", null);
    case "charge.dispute.funds_reinstated":
      return said("Stripe returned the disputed funds of the duplicate payment", null);
    case "charge.dispute.closed":
      return said(
        `Chargeback on the duplicate payment closed: ${closedWord(closedStatus(dispute.status))}`,
        "closed",
      );
  }
}

/** What the closed email says of a second payment, and what is left to do. */
function duplicateRecorded(order: Order, dispute: StripeDispute): string {
  const where = "It was on the second payment for this order. The first payment and the order have not changed.";
  const lost = closedStatus(dispute.status) === "lost";
  const back = lost ? ` ${formatMoney(dispute.amount ?? 0)} went back to the customer.` : "";
  if (order.duplicate_resolved_at) return `${where}${back}`;
  return lost
    ? `${where}${back} Press Mark duplicate refunded on the order if that was all of it.`
    : `${where} Refund it in Stripe, then press Mark duplicate refunded on the order.`;
}

/** The decision for one event. Pure. */
export function disputeOutcome(
  type: DisputeEventType,
  dispute: StripeDispute,
  target: DisputeTarget,
  eventIso: string,
  order: Pick<Order, "dispute_id" | "dispute_status"> & Partial<Pick<Order, "disputed_at">>,
  history: DisputeHistory = NO_HISTORY,
): DisputeOutcome {
  if (target === "duplicate") return duplicateOutcome(type, dispute, history);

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
      // Closed while the order held a different one, so only the timeline knows.
      if (dispute.id && history.closed.has(dispute.id)) {
        return {
          columns: {},
          event: {
            kind: "dispute_opened",
            title: "An earlier chargeback opened (this notice arrived after it closed)",
          },
          refundCents: 0,
          notify: null,
        };
      }
      if (
        anotherOpen(order, dispute, history) &&
        order.disputed_at &&
        Date.parse(eventIso) < Date.parse(order.disputed_at)
      ) {
        return {
          columns: {},
          event: {
            kind: "dispute_opened",
            title: "An earlier chargeback opened (this notice arrived late)",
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
      if (anotherOpen(order, dispute, history)) {
        return {
          columns: {},
          event: {
            kind: "dispute_closed",
            title: `An earlier chargeback closed: ${closedWord(status)}. A newer one is still open`,
          },
          refundCents: status === "lost" ? (dispute.amount ?? 0) : 0,
          notify: status === "lost" ? "closed" : null,
        };
      }
      const other = status === "lost" ? null : stillOpen(history, dispute);
      if (other) {
        return {
          columns: { dispute_id: other.id, dispute_status: "open", disputed_at: other.at },
          event: {
            kind: "dispute_closed",
            title: `Chargeback closed: ${closedWord(status)}. ${ANOTHER_OPEN}`,
          },
          refundCents: 0,
          notify: "closed",
        };
      }
      const shown = order.dispute_status === "lost" && order.dispute_id !== dispute.id;
      const lostId = [...history.lost].find((id) => id !== dispute.id);
      if (status !== "lost" && (shown || lostId)) {
        return {
          columns: shown ? {} : { dispute_id: lostId, dispute_status: "lost" },
          event: {
            kind: "dispute_closed",
            title: `Chargeback closed: ${closedWord(status)}. ${ANOTHER_LOST}`,
          },
          refundCents: 0,
          notify: "closed",
        };
      }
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
 * The renewal emails a settled hold sends. Never throws: the order already says what
 * the hourly run needs to finish the work.
 */
async function settleRenewal(admin: Client, order: Order): Promise<DisputeNotice[]> {
  // A second try at once, because the renewal's date can come before the next hour.
  for (let tries = 0; tries < 2; tries += 1) {
    try {
      return await settleChargebackHolds(admin, order.user_id as string);
    } catch (err) {
      console.error("[orders] renewal not settled", order.id, err instanceof Error ? err.message : err);
    }
  }
  return [];
}

/**
 * A lost chargeback turns card payments off, so a card page the account still has
 * open for a membership is closed. Never throws: what is paid on a page that could
 * not be closed is noted on its order (markPaidIfWon).
 */
async function closeCardPages(admin: Client, userId: string): Promise<void> {
  const { data, error } = await admin
    .from("orders")
    .select("id, stripe_session_id, payment_status")
    .eq("user_id", userId)
    .eq("context->>kind", "membership")
    .eq("payment_status", "unpaid")
    .not("stripe_session_id", "is", null)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(20);
  if (error) console.error("[orders] open card pages not read", userId, error.message);
  for (const order of data ?? []) {
    const closed = await closeOpenSession(order as Pick<Order, "stripe_session_id" | "payment_status">)
      // A call that throws is the same as an answer nobody can use.
      .catch(() => "failed" as const);
    if (closed !== "proceed") console.error("[orders] card page not closed", order.id, closed);
  }
}

const MOVED = "The chargeback status changed. Try again.";

/**
 * Whether another event on this payment was handled between the reads and the writes
 * here. Each side writes before it looks, so one of the two always sees the other.
 * Thrown, so Stripe sends this event again and it is decided from what is now true.
 */
async function checkMeanwhile(
  admin: Client,
  order: Order,
  type: DisputeEventType,
  dispute: StripeDispute,
  { columns }: DisputeOutcome,
): Promise<void> {
  if (Object.keys(columns).length === 0) {
    const { data, error } = await admin
      .from("orders")
      .select("dispute_id, dispute_status")
      .eq("id", order.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (
      data &&
      (data.dispute_id !== order.dispute_id || data.dispute_status !== order.dispute_status)
    ) {
      throw new Error(MOVED);
    }
    return;
  }
  if (type === "charge.dispute.created" || closedStatus(dispute.status) === "lost") return;
  const other = stillOpen(await readHistory(admin, order.id), dispute)?.id ?? null;
  const kept = columns.dispute_status === "open" ? columns.dispute_id : null;
  if (other !== kept) throw new Error(MOVED);
}

/** One notice that runs them all: a failed one does not stop the next. */
function together(notices: DisputeNotice[]): DisputeNotice | null {
  if (notices.length === 0) return null;
  return async () => {
    for (const notice of notices) {
      try {
        await notice();
      } catch (err) {
        console.error("[orders] chargeback notice failed", err instanceof Error ? err.message : err);
      }
    }
  };
}

/**
 * Apply one event to one order. Returns the notice for the caller to run in
 * `after()`, or null. The webhook ledger stops a repeat of a finished event, but one
 * cut off partway runs again from the start. It cannot double a refund: `recordRefund`
 * keeps the dispute's id with its money and counts each dispute once.
 *
 * A dispute of the other Stripe mode is recorded on its order and never touches the
 * account's renewals, which belong to the mode of the key in use.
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
  const decides = type === "charge.dispute.created" || type === "charge.dispute.closed";
  const history = decides ? await readHistory(admin, order.id, target) : NO_HISTORY;
  const outcome = disputeOutcome(type, dispute, target, eventIso, order, history);
  const renews =
    target === "primary" &&
    order.user_id !== null &&
    order.context?.kind === "membership" &&
    stripeMode(order.livemode) !== "other";
  const closedAs = type === "charge.dispute.closed" ? closedStatus(dispute.status) : null;
  if (renews && closedAs === "lost" && !alreadyClosed(order, dispute)) {
    await endChargebackHolds(admin, order.user_id as string, order.id);
  }

  if (Object.keys(outcome.columns).length > 0) {
    // Conditional on the dispute and status the decision was made from, so an event
    // handled at the same moment is not overwritten. Thrown, so Stripe sends it again.
    const write = admin.from("orders").update(outcome.columns).eq("id", order.id);
    const same = order.dispute_status
      ? write.eq("dispute_status", order.dispute_status)
      : write.is("dispute_status", null);
    const { data, error } = await (
      order.dispute_id ? same.eq("dispute_id", order.dispute_id) : same.is("dispute_id", null)
    )
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error(MOVED);
  }

  const noted = await insertEvent(admin, {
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
      at: eventIso,
      result: closedAs,
    },
  });
  if (!noted) throw new Error("The chargeback could not be added to the order's timeline.");
  if (target === "primary" && decides) await checkMeanwhile(admin, order, type, dispute, outcome);

  let recorded = "Nothing else was recorded.";
  if (target === "duplicate") recorded = duplicateRecorded(order, dispute);
  if (outcome.event.title.endsWith(ANOTHER_OPEN)) recorded = `${ANOTHER_OPEN}.`;
  if (outcome.event.title.endsWith(ANOTHER_LOST)) recorded = `${ANOTHER_LOST}.`;
  if (outcome.refundCents > 0) {
    const result = await recordRefund(admin, order, {
      deltaCents: outcome.refundCents,
      note: CHARGEBACK_NOTE,
      refundedAtIso: eventIso,
      actor: "system",
      visibleToCustomer: false,
      disputeId: dispute.id ?? null,
    });
    if (result.applied) {
      recorded = `${formatMoney(result.deltaCents)} recorded as money gone.`;
    } else if (result.error) {
      throw new Error(result.error);
    } else if (result.counted) {
      recorded = "Its money was already recorded as gone.";
    }
  }

  // After the loss is on the order, so no new page can be opened behind this.
  if (renews && closedAs === "lost") await closeCardPages(admin, order.user_id as string);

  const settles = outcome.notify === "opened" || (closedAs !== null && closedAs !== "lost");
  const notices = renews && settles ? await settleRenewal(admin, order) : [];

  const secondPayment = target === "duplicate";
  const paymentIntent = secondPayment
    ? order.duplicate_payment_intent_id
    : order.stripe_payment_intent_id;
  if (outcome.notify === "opened") {
    notices.push(() =>
      notifyDisputeOpened(admin, order, settings, {
        amountCents: dispute.amount ?? 0,
        reason: dispute.reason ?? null,
        dueByIso: dueByIso(dispute),
        disputeUrl: paymentIntent ? stripeDisputeUrl(paymentIntent, order.livemode) : null,
        fulfillment: order.fulfillment_status,
        ...(secondPayment ? { secondPayment } : {}),
      }),
    );
  }
  if (outcome.notify === "closed") {
    const status = closedStatus(dispute.status);
    notices.push(() =>
      notifyDisputeClosed(admin, order, settings, { outcome: closedWord(status), recorded }),
    );
  }
  return together(notices);
}
