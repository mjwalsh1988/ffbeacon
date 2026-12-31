import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { verifyStripeSignature } from "@/lib/donate/webhook-signature";
import { redactStripeEvent } from "@/lib/donate/redact";
import { loadCommerceSettings, type CommerceSettings } from "@/lib/commerce/settings";
import {
  applyDisputeEvent,
  DISPUTE_EVENTS,
  type DisputeEventType,
  type StripeDispute,
} from "@/lib/commerce/disputes";
import {
  finishPaid,
  finishRefund,
  mustBeOver,
  rowIsMissing,
  type EarlierDelivery,
} from "@/lib/commerce/cut-off-delivery";
import { recordEarlierRefund } from "@/lib/commerce/earlier-refund";
import {
  emailCustomer,
  insertEvent,
  markPaidIfWon,
  newRefundCents,
  readOrder,
  readOrderStrict,
  recordRefund,
} from "@/lib/commerce/orders";
import {
  amountMatches,
  expireStripeOrder,
  paymentIntentIdOf,
  recordMismatch,
} from "@/lib/commerce/reconcile";
import { handleRenewalEvent, RENEWAL_EVENTS } from "@/lib/membership/renewals";
import { followCustomerDefaultCard } from "@/lib/membership/stripe";
import { stripeDashboardUrl } from "@/lib/commerce/stripe";
import { formatMoney } from "@/lib/commerce/constants";
import { adminEmailFor, notifyDuplicatePayment, notifyRefundFailed } from "@/lib/commerce/notify";
import { recordDonationDispute, recordDonationRefund } from "@/lib/donate/money-events";
import type { Order } from "@/lib/commerce/types";
import { retrievePaymentIntent } from "@/lib/stripe/client";

/**
 * POST /api/orders/webhook
 *
 * Stripe tells us what happened to an order's money. Its own endpoint with its own
 * signing secret, so a mistake here cannot stop donation receipts.
 *
 * THE SIGNATURE IS CHECKED FIRST, on the raw body, and fails closed without the
 * secret. See lib/donate/webhook-signature.ts.
 *
 * EVERY EVENT IS RECORDED BY ID BEFORE IT IS ACTED ON (payment_webhook_events), so
 * a redelivery writes no second timeline row. A row with a null `completed_at` is
 * an earlier delivery that is in flight or died, and it is processed again: every
 * write below is idempotent on its own. When the money was saved and the delivery
 * died before the timeline row or the emails, the repeat does the rest
 * (lib/commerce/cut-off-delivery.ts).
 *
 * THE AMOUNT IS CHECKED BEFORE ANY PAID TRANSITION. A session whose amount or
 * currency differs from the order is recorded and reported, and the admin decides.
 *
 * WHAT THE CODES MEAN. Stripe retries every non-2xx with backoff for three days. 400
 * says this request was never valid, 500 says try us again and is used for work that
 * must be retried, a failed database read included, and 200 says we are finished
 * with this event. Anything answered 200 is never retried, so a 200 must never hide
 * work that could still be recovered: "no-order" means the read worked and found none.
 *
 * A refund or dispute that matches no order may belong to a donation. It is then
 * stamped on the donation ledger (lib/donate/money-events.ts) and a new dispute
 * is emailed to the owner. One that names a card order of ours still waiting for its
 * payment came first, and is answered 500 until the payment is recorded.
 *
 * THE EVENT TYPES THE STRIPE ENDPOINT MUST SEND (15; any other is ignored):
 *   checkout.session.completed
 *   checkout.session.async_payment_succeeded
 *   checkout.session.async_payment_failed
 *   checkout.session.expired
 *   charge.refunded
 *   refund.failed
 *   charge.dispute.created
 *   charge.dispute.closed
 *   charge.dispute.funds_withdrawn
 *   charge.dispute.funds_reinstated
 *   invoice.paid
 *   invoice.payment_failed
 *   customer.subscription.updated
 *   customer.subscription.deleted
 *   customer.updated
 */

// The signature is over the raw body, so this must run on Node with the body read
// as text. Parsing and re-serializing the JSON changes the bytes.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/**
 * Seconds. A delivery that started longer ago than this is over, finished or not.
 * RUN_LIMIT_MS in lib/commerce/cut-off-delivery.ts is the same limit: change both.
 */
export const maxDuration = 300;

const SESSION_EVENTS = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
]);

const HANDLED_EVENTS = new Set<string>([
  ...SESSION_EVENTS,
  "charge.refunded",
  "refund.failed",
  ...DISPUTE_EVENTS,
  ...RENEWAL_EVENTS,
  "customer.updated",
]);

const RENEWALS = new Set<string>(RENEWAL_EVENTS);

const UUID = /^[0-9a-f-]{36}$/;

type StripeSession = {
  id?: string;
  amount_total?: number | null;
  currency?: string | null;
  payment_status?: string | null;
  status?: string | null;
  payment_intent?: string | { id?: string } | null;
  metadata?: Record<string, string> | null;
};

type StripeCharge = {
  id?: string;
  payment_intent?: string | { id?: string } | null;
  amount?: number;
  amount_refunded?: number;
  metadata?: Record<string, string> | null;
};

type StripeRefund = {
  id?: string;
  payment_intent?: string | { id?: string } | null;
  amount?: number;
  failure_reason?: string | null;
};

type StripeEvent = {
  id?: string;
  type?: string;
  created?: number;
  livemode?: boolean;
  data?: { object?: unknown };
};

type Admin = ReturnType<typeof createAdminClient>;

type Handled = { handled: boolean; reason?: string; orderId?: string | null };

/** The dedupe ledger. A response means stop here; otherwise what came before this. */
async function claimEvent(
  admin: Admin,
  event: StripeEvent & { id: string; type: string },
): Promise<NextResponse | EarlierDelivery> {
  const { error } = await admin.from("payment_webhook_events").insert({
    provider: "stripe",
    event_id: event.id,
    endpoint: "orders",
    event_type: event.type,
    livemode: event.livemode ?? null,
  });
  if (!error) return "none";
  if (error.code !== "23505") {
    console.error("[orders] could not record the event", error.message);
    return NextResponse.json({ received: false }, { status: 500 });
  }

  const { data } = await admin
    .from("payment_webhook_events")
    .select("completed_at, received_at")
    .eq("provider", "stripe")
    .eq("event_id", event.id)
    .maybeSingle();
  if (data?.completed_at) {
    return NextResponse.json({ received: true, handled: false, reason: "duplicate-event" });
  }
  return mustBeOver(data?.received_at) ? "dead" : "recent";
}

async function finish(admin: Admin, eventId: string, result: Handled): Promise<NextResponse> {
  const { error } = await admin
    .from("payment_webhook_events")
    .update({
      completed_at: new Date().toISOString(),
      outcome: (result.reason ?? (result.handled ? "handled" : "ignored")).slice(0, 80),
      order_id: result.orderId ?? null,
    })
    .eq("provider", "stripe")
    .eq("event_id", eventId);
  if (error) console.error("[orders] could not stamp the event", eventId, error.message);
  const { orderId: _orderId, ...body } = result;
  void _orderId;
  return NextResponse.json({ received: true, ...body });
}

/** Throws when a read fails, because "no such order" is answered 200 and never retried. */
async function findOrderForSession(admin: Admin, session: StripeSession): Promise<Order | null> {
  const { data, error } = await admin
    .from("orders")
    .select("*")
    .eq("stripe_session_id", session.id as string)
    .maybeSingle();
  if (error) throw new Error(`The order lookup failed: ${error.message}`);
  if (data) return data as unknown as Order;

  // A retried session: the stored id has moved on. Checked as a uuid before it
  // goes anywhere near a query, because the metadata is a free-form map.
  const fallback = session.metadata?.order_id;
  if (typeof fallback === "string" && UUID.test(fallback)) {
    return readOrderStrict(admin, fallback);
  }
  return null;
}

/** Throws when a read fails, for the same reason. */
async function findOrderByIntent(
  admin: Admin,
  paymentIntentId: string,
): Promise<{ order: Order; target: "primary" | "duplicate" } | null> {
  const primary = await admin
    .from("orders")
    .select("*")
    .eq("stripe_payment_intent_id", paymentIntentId)
    .limit(1)
    .maybeSingle();
  if (primary.error) throw new Error(`The order lookup failed: ${primary.error.message}`);
  if (primary.data) return { order: primary.data as unknown as Order, target: "primary" };

  const duplicate = await admin
    .from("orders")
    .select("*")
    .eq("duplicate_payment_intent_id", paymentIntentId)
    .limit(1)
    .maybeSingle();
  if (duplicate.error) throw new Error(`The order lookup failed: ${duplicate.error.message}`);
  if (duplicate.data) return { order: duplicate.data as unknown as Order, target: "duplicate" };
  return null;
}

/**
 * Whether a payment no order holds is for one of our card orders that has yet to
 * record it. Read from the payment's own tags, because donations share the account.
 * A wrong amount and a canceled order are never recorded as paid, so they do not
 * count: Stripe would send the event for days.
 */
async function isAheadOfItsOrder(
  admin: Admin,
  paymentIntentId: string,
  metadata: Record<string, string> | null | undefined,
): Promise<boolean> {
  const orderId = metadata?.order_id;
  if (metadata?.product !== "ffbeacon_order" || !orderId || !UUID.test(orderId)) return false;
  const order = await readOrderStrict(admin, orderId);
  if (!order) return false;
  // Recorded since the lookup, so the next delivery finds it.
  if (
    order.stripe_payment_intent_id === paymentIntentId ||
    order.duplicate_payment_intent_id === paymentIntentId
  ) {
    return true;
  }
  const waiting = order.payment_status === "unpaid" || order.payment_status === "expired";
  return waiting && order.mismatch_amount_cents == null;
}

const TOO_EARLY = "The payment is not on its order yet.";

function eventIso(event: StripeEvent): string {
  return typeof event.created === "number"
    ? new Date(event.created * 1000).toISOString()
    : new Date().toISOString();
}

/** The paid path. Amount first, then the one transition, then the second-payment check. */
async function handlePaidSession(
  admin: Admin,
  event: StripeEvent,
  session: StripeSession & { id: string },
  order: Order,
  settings: CommerceSettings,
  earlier: EarlierDelivery,
): Promise<Handled> {
  const livemode = event.livemode ?? null;
  const paymentIntentId = paymentIntentIdOf(session.payment_intent);

  if (!amountMatches(order, session)) {
    await recordMismatch(admin, order, settings, session, livemode);
    return { handled: true, reason: "amount-mismatch", orderId: order.id };
  }

  const marked = await markPaidIfWon(admin, order, settings, {
    paidVia: "stripe-webhook",
    paidAtIso: eventIso(event),
    paymentIntentId,
    livemode,
    metadata: redactStripeEvent(event),
    actor: "system",
    title: "Payment received",
    via: "stripe",
  });
  if (marked.won) {
    after(marked.followUp);
    // The payment is recorded and its emails go out once. The retry asks again.
    if (marked.refundUnread) throw new Error("Stripe did not say whether the payment was refunded.");
    return { handled: true, orderId: order.id };
  }
  if (marked.error) throw new Error(marked.error);

  // A failed read must not fall back to the older copy: it has no payment id yet, and
  // this same payment would be reported as a second one.
  const fresh = (await readOrderStrict(admin, order.id)) ?? order;

  // The admin confirmed this card order by hand before the event landed. This is
  // that same payment, and the id is what a later refund or chargeback is found by.
  if (
    fresh.payment_status === "paid" &&
    fresh.payment_method === "stripe" &&
    !fresh.stripe_payment_intent_id &&
    paymentIntentId
  ) {
    const { error } = await admin
      .from("orders")
      .update({ stripe_payment_intent_id: paymentIntentId, livemode })
      .eq("id", fresh.id);
    if (error) throw new Error(error.message);
    fresh.stripe_payment_intent_id = paymentIntentId;
    fresh.livemode = livemode;
  }

  if (paymentIntentId && paymentIntentId === fresh.stripe_payment_intent_id) {
    const refund = await recordEarlierRefund(admin, fresh);
    if (refund) after(refund.email);
    if (refund?.full) fresh.payment_status = "refunded";
    const finished = await finishPaid(admin, fresh, settings, earlier);
    if (finished) after(finished);
    return { handled: false, reason: "already-paid", orderId: order.id };
  }

  const isSecondPayment =
    paymentIntentId != null &&
    paymentIntentId !== fresh.stripe_payment_intent_id &&
    paymentIntentId !== fresh.duplicate_payment_intent_id;
  const unreported =
    paymentIntentId != null &&
    !isSecondPayment &&
    !fresh.duplicate_resolved_at &&
    (await rowIsMissing(admin, earlier, fresh, "duplicate_payment", paymentIntentId));
  if (isSecondPayment || unreported) {
    if (isSecondPayment) {
      const { error } = await admin
        .from("orders")
        // An earlier extra payment may be settled. This one is not.
        .update({ duplicate_payment_intent_id: paymentIntentId, duplicate_resolved_at: null })
        .eq("id", fresh.id);
      if (error) throw new Error(error.message);
    }
    await insertEvent(admin, {
      orderId: fresh.id,
      kind: "duplicate_payment",
      actor: "system",
      visible: false,
      title: "A second payment arrived for this order",
      data: { paymentIntentId, amount: session.amount_total ?? null },
    });
    after(() =>
      notifyDuplicatePayment(admin, fresh, settings, {
        firstUrl: fresh.stripe_payment_intent_id
          ? stripeDashboardUrl(fresh.stripe_payment_intent_id, livemode)
          : "No first payment on record",
        secondUrl: stripeDashboardUrl(paymentIntentId, livemode),
        amountCents: session.amount_total ?? 0,
      }),
    );
    return { handled: true, reason: "duplicate-payment", orderId: order.id };
  }
  return { handled: false, reason: "already-paid", orderId: order.id };
}

async function handleSessionEvent(
  admin: Admin,
  event: StripeEvent & { type: string },
  settings: CommerceSettings,
  earlier: EarlierDelivery,
): Promise<Handled> {
  const session = (event.data?.object ?? {}) as StripeSession;
  if (session.metadata?.product !== "ffbeacon_order") {
    return { handled: false, reason: "not-an-order" };
  }
  if (!session.id || typeof session.id !== "string") {
    console.warn("[orders] webhook event carried no session id");
    return { handled: false, reason: "no-session" };
  }
  const order = await findOrderForSession(admin, session);
  if (!order) {
    // A 500 would retry forever on an order that was deleted by hand.
    console.warn("[orders] no order for session", session.id);
    return { handled: false, reason: "no-order" };
  }
  const known = session as StripeSession & { id: string };

  if (event.type === "checkout.session.expired") {
    if (order.payment_status === "unpaid" && order.stripe_session_id === session.id) {
      await expireStripeOrder(admin, order);
      return { handled: true, reason: "expired", orderId: order.id };
    }
    return { handled: false, reason: "not-current", orderId: order.id };
  }

  if (event.type === "checkout.session.async_payment_failed") {
    // Expired too: a delayed payment can still be settling on an expired order.
    if (order.payment_status !== "unpaid" && order.payment_status !== "expired") {
      return { handled: false, reason: "not-unpaid", orderId: order.id };
    }
    // An old page's failure says nothing about the one the order holds now. No
    // session at all still notifies: an earlier delivery may have cleared it and died.
    if (order.stripe_session_id && order.stripe_session_id !== known.id) {
      return { handled: false, reason: "not-current", orderId: order.id };
    }
    // Stripe leaves this session complete and unpaid for good, which reads as
    // still settling (closeOpenSession). Taking it off the order is what lets the
    // customer pay again, switch or cancel. Matched on the session, so a page
    // opened since the read is never cleared. The event and email below do not
    // depend on a match: a delivery that died after this write must still send them.
    const { error } = await admin
      .from("orders")
      .update({ stripe_session_id: null, stripe_session_expires_at: null })
      .eq("id", order.id)
      .eq("stripe_session_id", known.id)
      .in("payment_status", ["unpaid", "expired"]);
    if (error) throw new Error(error.message);
    // One notice and one email for each failed page, however often it is reported.
    const { data: noted, error: notedError } = await admin
      .from("order_events")
      .select("id")
      .eq("order_id", order.id)
      .eq("kind", "payment_not_found")
      .eq("data->>sessionId", known.id)
      .limit(1)
      .maybeSingle();
    if (notedError) throw new Error(notedError.message);
    if (noted) return { handled: false, reason: "already-noted", orderId: order.id };
    await insertEvent(admin, {
      orderId: order.id,
      kind: "payment_not_found",
      actor: "system",
      title: "The payment did not go through",
      // The order no longer holds it, and this is where to look it up in Stripe.
      data: { sessionId: known.id },
    });
    after(async () => {
      await emailCustomer(admin, order, "E7", { failure: "card" });
    });
    return { handled: true, reason: "async-failed", orderId: order.id };
  }

  if (session.payment_status === "paid" || session.payment_status === "no_payment_required") {
    return handlePaidSession(admin, event, known, order, settings, earlier);
  }

  // A delayed method: Checkout finished and the money has not arrived. A late copy
  // for a session that has since failed or been replaced says nothing about now.
  const waiting = order.payment_status === "unpaid" || order.payment_status === "expired";
  if (!waiting || order.stripe_session_id !== session.id) {
    return { handled: false, reason: "not-current", orderId: order.id };
  }
  const { data: latest, error: latestError } = await admin
    .from("order_events")
    .select("kind, body")
    .eq("order_id", order.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestError) throw new Error(latestError.message);
  const body = "Your bank is still confirming the payment.";
  if (!(latest?.kind === "payment_pending" && latest?.body === body)) {
    await insertEvent(admin, {
      orderId: order.id,
      kind: "payment_pending",
      actor: "system",
      title: "Payment in progress",
      body,
    });
  }
  return { handled: true, reason: "delayed", orderId: order.id };
}

async function handleRefund(
  admin: Admin,
  event: StripeEvent,
  earlier: EarlierDelivery,
): Promise<Handled> {
  const charge = (event.data?.object ?? {}) as StripeCharge;
  const paymentIntentId = paymentIntentIdOf(charge.payment_intent);
  if (!paymentIntentId) return { handled: false, reason: "no-payment-intent" };

  const found = await findOrderByIntent(admin, paymentIntentId);
  if (!found) {
    const donation = await recordDonationRefund(admin, {
      paymentIntentId,
      refundedCents: charge.amount_refunded ?? 0,
      atIso: eventIso(event),
      product: charge.metadata?.product ?? null,
    });
    if (donation) return donation;
    // Stripe copies the payment's tags to its charge.
    if (await isAheadOfItsOrder(admin, paymentIntentId, charge.metadata)) throw new Error(TOO_EARLY);
    return { handled: false, reason: "no-order" };
  }
  const { order, target } = found;

  if (target === "duplicate") {
    // Against the charge itself: the order does not hold the second payment's amount.
    const returned = charge.amount_refunded ?? 0;
    if (charge.amount == null || returned < charge.amount) {
      if (!order.duplicate_resolved_at) {
        await insertEvent(admin, {
          orderId: order.id,
          kind: "note",
          actor: "system",
          visible: false,
          title: "Duplicate payment partly refunded in Stripe",
          body: `${formatMoney(returned)} has gone back so far. The rest still has to be refunded.`,
        });
      }
      return { handled: true, reason: "duplicate-partly-refunded", orderId: order.id };
    }
    if (!order.duplicate_resolved_at) {
      const { error } = await admin
        .from("orders")
        .update({ duplicate_resolved_at: eventIso(event) })
        .eq("id", order.id)
        // A third payment may have taken its place since the read.
        .eq("duplicate_payment_intent_id", paymentIntentId);
      if (error) throw new Error(error.message);
      await insertEvent(admin, {
        orderId: order.id,
        kind: "note",
        actor: "system",
        visible: false,
        title: "Duplicate payment refunded in Stripe",
      });
    }
    return { handled: true, reason: "duplicate-refunded", orderId: order.id };
  }

  const refundedAtIso = eventIso(event);
  const deltaCents = newRefundCents(order, charge.amount_refunded ?? 0);
  const result = await recordRefund(admin, order, {
    deltaCents,
    note: null,
    refundedAtIso,
    actor: "system",
    visibleToCustomer: true,
  });
  if (!result.applied) {
    if (result.error) throw new Error(result.error);
    // recordRefund has taken a membership's access back again, in case the delivery
    // that recorded this refund died before it could.
    if (deltaCents === 0) {
      const finished = await finishRefund(admin, order, refundedAtIso, earlier);
      if (finished) after(finished);
    }
    return { handled: false, reason: "refund-already-recorded", orderId: order.id };
  }
  after(async () => {
    const fresh = (await readOrder(admin, order.id)) ?? order;
    await emailCustomer(admin, fresh, "E8", {
      refundDeltaCents: result.deltaCents,
      refundTotalCents: result.totalCents,
      refundedAtIso,
    });
  });
  return { handled: true, reason: result.full ? "refunded" : "partly-refunded", orderId: order.id };
}

/**
 * Stripe took a refund and could not pay it out, for example to a closed account. The
 * order is left as it is: the admin is told and decides.
 */
async function handleRefundFailed(
  admin: Admin,
  event: StripeEvent,
  settings: CommerceSettings,
): Promise<Handled> {
  const refund = (event.data?.object ?? {}) as StripeRefund;
  const paymentIntentId = paymentIntentIdOf(refund.payment_intent);
  if (!paymentIntentId || !refund.id) return { handled: false, reason: "no-payment-intent" };
  const found = await findOrderByIntent(admin, paymentIntentId);
  if (!found) return { handled: false, reason: "no-order" };
  const { order, target } = found;

  const { data: noted, error } = await admin
    .from("order_events")
    .select("id")
    .eq("order_id", order.id)
    .eq("kind", "note")
    .eq("data->>failedRefundId", refund.id)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (noted) return { handled: false, reason: "already-noted", orderId: order.id };

  const amountCents = refund.amount ?? 0;
  const reason = (refund.failure_reason ?? "unknown").replace(/_/g, " ");
  const secondPayment = target === "duplicate";
  const written = await insertEvent(admin, {
    orderId: order.id,
    kind: "note",
    actor: "system",
    visible: false,
    title: secondPayment ? "A refund of the duplicate payment failed" : "A refund failed in Stripe",
    body: `${formatMoney(amountCents)} did not reach the customer. Reason: ${reason}.`,
    data: { failedRefundId: refund.id, paymentIntentId, amount: amountCents },
  });
  if (!written) throw new Error("The failed refund could not be added to the order's timeline.");
  after(() =>
    notifyRefundFailed(admin, order, settings, {
      amountCents,
      reason,
      paymentUrl: stripeDashboardUrl(paymentIntentId, event.livemode ?? null),
      secondPayment,
    }),
  );
  return { handled: true, reason: "refund-failed", orderId: order.id };
}

async function handleDispute(
  admin: Admin,
  event: StripeEvent & { type: string },
  settings: CommerceSettings,
): Promise<Handled> {
  const dispute = (event.data?.object ?? {}) as StripeDispute;
  const paymentIntentId = paymentIntentIdOf(dispute.payment_intent);
  if (!paymentIntentId) return { handled: false, reason: "no-payment-intent" };

  const found = await findOrderByIntent(admin, paymentIntentId);
  if (!found) {
    const donation = await recordDonationDispute(admin, {
      eventType: event.type,
      paymentIntentId,
      disputeId: dispute.id ?? null,
      status: dispute.status ?? null,
      amountCents: dispute.amount ?? 0,
      dueBy: dispute.evidence_details?.due_by ?? null,
      atIso: eventIso(event),
      livemode: event.livemode ?? null,
      to: adminEmailFor(settings),
      dashboardUrl: stripeDashboardUrl(paymentIntentId, event.livemode ?? null),
    });
    if (donation) return donation;
    // A dispute does not carry the payment's tags, so the payment is asked.
    const intent = await retrievePaymentIntent(paymentIntentId);
    if (!intent.ok) throw new Error("The disputed payment could not be read from Stripe.");
    if (await isAheadOfItsOrder(admin, paymentIntentId, intent.data.metadata)) {
      throw new Error(TOO_EARLY);
    }
    return { handled: false, reason: "no-order" };
  }

  const notice = await applyDisputeEvent(
    admin,
    found.order,
    event.type as DisputeEventType,
    dispute,
    found.target,
    eventIso(event),
    settings,
  );
  if (notice) after(notice);
  return { handled: true, reason: event.type, orderId: found.order.id };
}

/** A new default card on the customer: the renewal charges it from now on. */
async function handleCustomerUpdated(admin: Admin, event: StripeEvent): Promise<Handled> {
  const customer = (event.data?.object ?? {}) as { id?: unknown };
  if (typeof customer.id !== "string" || !customer.id) {
    return { handled: false, reason: "no-customer" };
  }
  const outcome = await followCustomerDefaultCard(admin, customer.id);
  return { handled: outcome === "updated", reason: `customer-card-${outcome}` };
}

export async function POST(req: Request) {
  // 1. RAW BODY FIRST, and never req.json().
  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json({ received: false }, { status: 400 });
  }

  // 2. VERIFY BEFORE ANYTHING ELSE.
  const verified = verifyStripeSignature({
    rawBody,
    header: req.headers.get("stripe-signature"),
    secret: process.env.STRIPE_ORDERS_WEBHOOK_SECRET,
  });
  if (!verified.ok) {
    if (verified.reason === "no-secret") {
      console.error(
        "[orders] STRIPE_ORDERS_WEBHOOK_SECRET is not set, so card orders cannot be " +
          "confirmed by webhook. Every webhook will be refused until it is configured.",
      );
    } else {
      console.warn("[orders] rejected an unverified webhook:", verified.reason);
    }
    return NextResponse.json({ received: false }, { status: 400 });
  }

  let event: StripeEvent;
  try {
    event = JSON.parse(rawBody) as StripeEvent;
  } catch {
    return NextResponse.json({ received: false }, { status: 400 });
  }

  // 3. Anything we do not handle is acknowledged and dropped.
  if (!event.type || !HANDLED_EVENTS.has(event.type) || !event.id) {
    return NextResponse.json({ received: true, handled: false });
  }
  const known = event as StripeEvent & { id: string; type: string };

  const admin = createAdminClient();

  // 4. THE LEDGER, before any other read.
  const earlier = await claimEvent(admin, known);
  if (typeof earlier !== "string") return earlier;

  try {
    const settings = await loadCommerceSettings(admin);
    let result: Handled;
    if (SESSION_EVENTS.has(known.type)) {
      result = await handleSessionEvent(admin, known, settings, earlier);
    } else if (known.type === "charge.refunded") {
      result = await handleRefund(admin, known, earlier);
    } else if (known.type === "refund.failed") {
      result = await handleRefundFailed(admin, known, settings);
    } else if (known.type === "customer.updated") {
      result = await handleCustomerUpdated(admin, known);
    } else if (RENEWALS.has(known.type)) {
      const { followUp, retry, ...renewal } = await handleRenewalEvent(
        admin,
        known,
        settings,
        redactStripeEvent(known),
      );
      if (followUp) after(followUp);
      // The payment is recorded and its emails go out once. The rest is retried.
      if (retry) throw new Error("A renewal was recorded but its subscription was not updated.");
      result = renewal;
    } else {
      result = await handleDispute(admin, known, settings);
    }
    return await finish(admin, known.id, result);
  } catch (err) {
    console.error("[orders] webhook write failed", known.id, err);
    // completed_at stays null, so the retry is processed again.
    return NextResponse.json({ received: false }, { status: 500 });
  }
}
