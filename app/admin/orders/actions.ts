"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import { bustMemo } from "@/lib/memo-ttl";
import { createAdminClient } from "@/lib/supabase/server";
import { loadSleeperHandleForUser } from "@/lib/sleeper-handle/resolve";
import { loadRosters } from "@/lib/power-pulse/load";
import { fetchOwnedRosters } from "@/lib/owned-rosters";
import { buildTeamReviewContext, readLeagueRow } from "@/lib/commerce/context";
import {
  saveOrderBlueprintView,
  saveOrderChoicesForCustomer,
} from "@/lib/commerce/order-snapshot";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { couponInputSchema, saveCoupon } from "@/lib/commerce/coupons";
import { lookupCustomers, lookupCustomersStrict, searchCustomers } from "@/lib/commerce/customers";
import {
  beginAttachment,
  deleteDeliverable,
  finalizeAttachment,
  listDeliverables,
  publishAll,
  retryAttachment,
  saveSection,
} from "@/lib/commerce/deliverables";
import { OFFER_MEMO_KEY } from "@/lib/commerce/offer";
import {
  createOrder,
  emailCustomer,
  insertEvent,
  markPaidIfWon,
  readOrder,
  recordRefund,
  sendReceipt,
} from "@/lib/commerce/orders";
import { reconcileStripeOrder } from "@/lib/commerce/reconcile";
import {
  loadActiveProducts,
  MEMBERSHIP_FAMILY,
  priceCentsFromText,
  productInputSchema,
  saveProduct,
  snapshotProduct,
} from "@/lib/commerce/products";
import {
  COMMERCE_SETTINGS_MEMO_KEY,
  loadCommerceSettings,
  saveCommerceSettings,
  validateCommerceSettings,
} from "@/lib/commerce/settings";
import { closeOpenSession } from "@/lib/commerce/stripe";
import {
  canTransitionFulfillment,
  canTransitionPayment,
  FULFILLMENT_LABEL,
} from "@/lib/commerce/transitions";
import {
  isMembershipContext,
  type FulfillmentStatus,
  type Order,
  type OrderDeliverable,
} from "@/lib/commerce/types";
import { buildLatePaymentEmail } from "@/lib/email/membership-late-payment-email";
import type { OrderEmailExtra, OrderEmailTemplate } from "@/lib/email/order-emails";
import { sendEmail } from "@/lib/email/send";
import { formatEasternDate } from "@/lib/datetime";
import type { JsonColumn } from "@/lib/json-column";
import { checkOrderCredit, type CreditCheck } from "@/lib/membership/disputed-credit";
import { insertMembershipEvent } from "@/lib/membership/events";
import { manualDeadlineAfterNotFound } from "@/lib/membership/order-age";
import { stripeMode } from "@/lib/stripe/client";
import { SEARCH_FAILED } from "./customer-orders";
import {
  LATE_PAYMENT_EMAIL_KIND,
  loadCreditAlreadyGiven,
  loadOrderPeriod,
} from "./membership-order-reads";

/**
 * Every admin action. Each calls requireAdmin first, then validates, then writes.
 * Admin actions are not metered: requireAdmin is the door.
 *
 * Refunds are RECORDED here and never performed: the money moves in the processor,
 * and nothing in this file can send it anywhere.
 */

const BASE = "/admin/orders";
const UUID = /^[0-9a-f-]{36}$/;

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

const NOT_FOUND: ActionResult = { ok: false, error: "That order was not found." };

function orderPage(orderId: string): string {
  return `${BASE}/${orderId}`;
}

function refresh(orderId: string): void {
  revalidatePath(orderPage(orderId));
  revalidatePath(BASE);
  revalidatePath(`/my-beacon/orders/${orderId}`);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export async function setFulfillmentStatusAction(
  orderId: unknown,
  to: unknown,
  note: unknown,
  notify: unknown,
): Promise<ActionResult> {
  const { userId } = await requireAdmin(BASE);
  if (!isUuid(orderId)) return NOT_FOUND;
  const text = typeof note === "string" ? note.trim() : "";
  if (text.length > 1000) return { ok: false, error: "Keep the note under 1000 characters." };
  if (notify === true && !text) return { ok: false, error: "Type a note to email the customer." };

  const admin = createAdminClient();
  const order = await readOrder(admin, orderId);
  if (!order) return NOT_FOUND;
  // A membership has no work to move through; it is complete the moment it is paid.
  if (isMembershipContext(order.context)) {
    return { ok: false, error: "A membership order has no status to change." };
  }
  const target = to as FulfillmentStatus;
  if (!(target in FULFILLMENT_LABEL) || !canTransitionFulfillment(order.fulfillment_status, target)) {
    return { ok: false, error: "That status change is not allowed from here." };
  }
  // Delivery is publishDeliveryAction, which publishes and sends the email, and
  // paid is the payment's to set. An unpaid order is cancelled from the Payment
  // panel, which also closes its Stripe session.
  if (target === "delivered" || order.fulfillment_status === "pending_payment") {
    return { ok: false, error: "That status change is not allowed from here." };
  }
  const reopening = order.fulfillment_status === "cancelled";
  if (reopening && order.payment_status !== "paid") {
    return { ok: false, error: "Only a paid order can go back in the queue." };
  }

  const now = new Date().toISOString();
  let write = admin
    .from("orders")
    .update({
      fulfillment_status: target,
      ...(target === "in_progress" && !order.started_at ? { started_at: now } : {}),
    })
    .eq("id", order.id)
    .eq("fulfillment_status", order.fulfillment_status);
  // A refund that landed since the read must not put the order back in the queue.
  if (reopening) write = write.eq("payment_status", "paid");
  const { data, error } = await write.select("id").maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "The status changed under you. Refresh and try again." };

  await insertEvent(admin, {
    orderId: order.id,
    kind: "status_changed",
    actor: "admin",
    actorUserId: userId,
    title:
      target === "in_progress"
        ? "We started on your review"
        : `Status changed to ${FULFILLMENT_LABEL[target].word}`,
    body: text || null,
    data: { from: order.fulfillment_status, to: target },
  });

  if (notify === true) {
    after(async () => {
      await emailCustomer(admin, order, "E4", { note: text, toStatus: target }, "admin", userId);
    });
  }
  refresh(order.id);
  return { ok: true, message: `Status updated to ${FULFILLMENT_LABEL[target].word}.` };
}

/**
 * Whether a card order is real money, for one Stripe never reported to us. Test
 * payments are left out of every figure by this. The session id names the mode it
 * was opened in; without one, the key in use decides.
 */
function cardLivemode(order: Order): boolean | null {
  if (order.livemode != null) return order.livemode;
  if (order.stripe_session_id?.startsWith("cs_test_")) return false;
  if (order.stripe_session_id?.startsWith("cs_live_")) return true;
  return keyLivemode();
}

/** The mode of the Stripe key in use, null with no key. */
function keyLivemode(): boolean | null {
  const live = stripeMode(true);
  return live === "unknown" ? null : live === "same";
}

/** What the admin hears after a payment is recorded: whether it gave access too. */
async function paymentMessage(
  admin: ReturnType<typeof createAdminClient>,
  order: Order,
  message: string,
): Promise<string> {
  if (!isMembershipContext(order.context)) return message;
  try {
    const period = await loadOrderPeriod(admin, order.id);
    // Bought for the time before a season, and paid for once the season had begun.
    const season = order.context.seasonStop?.seasonStartsAt;
    if (period && season && Date.parse(period.starts_at) >= Date.parse(season)) {
      return `${message} It was bought for the weeks before a season that has already started, so this month starts on ${formatEasternDate(period.starts_at)}. It does not renew.`;
    }
    if (period) return message;
  } catch (err) {
    console.error("[orders] access read failed", order.id, err);
    return `${message} We could not check that access was given. Reload the page and check.`;
  }
  return `${message} It gave no access. The Membership section of this page says what to do.`;
}

/** Why an order whose credit no longer stands cannot be confirmed, or null. */
function creditRefusal(
  credit: CreditCheck,
): { title: string; note: string | null; error: string } | null {
  const named = (numbers: string[]) => `order ${numbers.join(" and order ")}`;
  const startOver = "return the money, cancel this order and ask the member to order again";
  if (credit.lost.length > 0) {
    return {
      title: "Payment not confirmed: its credit comes from a payment that lost a chargeback",
      note: `The chargeback was on ${named(credit.lost)}.`,
      error: `This order used credit from ${named(credit.lost)}, which lost a chargeback. Please ${startOver}.`,
    };
  }
  if (credit.ended) {
    return {
      title: "Payment not confirmed: the membership it replaces has already ended",
      note: null,
      error: `The membership this order was priced to replace has already ended, by a refund or by another order. Please ${startOver}.`,
    };
  }
  if (credit.open.length > 0) {
    return {
      title: "Payment not confirmed: its credit comes from a payment with an open chargeback",
      note: `The chargeback is on ${named(credit.open)}.`,
      error: `This order used credit from ${named(credit.open)}, which has an open chargeback. Wait for it to close. If it closes without a loss, confirm this then. Or ${startOver} without the credit.`,
    };
  }
  return null;
}

export async function confirmManualPaymentAction(
  orderId: unknown,
  reference: unknown,
  paidAtIso?: unknown,
): Promise<ActionResult> {
  const { userId } = await requireAdmin(BASE);
  if (!isUuid(orderId)) return NOT_FOUND;
  const ref = typeof reference === "string" ? reference.trim() : "";
  if (ref.length > 120) return { ok: false, error: "Keep the reference under 120 characters." };
  const now = Date.now();
  const typed = typeof paidAtIso === "string" && paidAtIso ? Date.parse(paidAtIso) : NaN;
  // A minute of slack for an admin's clock that runs ahead of the server's.
  if (typed > now + 60_000) {
    return { ok: false, error: "The payment date is in the future. Enter when it arrived." };
  }
  const paidAt = new Date(Number.isNaN(typed) ? now : Math.min(typed, now)).toISOString();

  const admin = createAdminClient();
  const order = await readOrder(admin, orderId);
  if (!order) return NOT_FOUND;
  const settings = await loadCommerceSettings(admin);

  // Confirming a card order must not leave its page payable. A mismatch is already
  // a completed session, and confirming it anyway is the point of that button.
  if (order.payment_method === "stripe" && order.mismatch_amount_cents == null) {
    const closed = await closeOpenSession(order);
    if (closed === "paid") {
      const result = await reconcileStripeOrder(admin, order, settings);
      if (result === "paid") {
        refresh(order.id);
        return {
          ok: true,
          message: await paymentMessage(admin, order, "Stripe had this payment. Recorded."),
        };
      }
      // Stripe says the session is paid but the read-back declined (outside its
      // window, or throttled). The admin is looking at the payment, so the manual
      // confirm below records it rather than reporting a write that never happened.
    }
    if (closed === "pending") {
      return { ok: false, error: "Stripe is still confirming this payment. Wait for it." };
    }
    if (closed === "failed") {
      return { ok: false, error: "We could not reset the payment page. Try again in a minute." };
    }
  }

  // Money recorded now would give no access: its credit comes from a payment the
  // bank may take back or has taken back, or from time that has ended.
  try {
    const refusal = creditRefusal(await checkOrderCredit(admin, order));
    if (refusal) {
      await insertMembershipEvent(admin, {
        userId: order.user_id,
        kind: "payment_confirm_refused",
        actor: "admin",
        actorUserId: userId,
        orderId: order.id,
        title: refusal.title,
        note: refusal.note,
      });
      return { ok: false, error: `Not confirmed, and nothing was changed. ${refusal.error}` };
    }
  } catch (err) {
    console.error("[orders] credit check failed", order.id, err instanceof Error ? err.message : err);
    return { ok: false, error: "We could not check this order's credit, so nothing was changed. Try again." };
  }

  // Written before the payment, which the receipt and the grant read after. Access
  // starts at this confirmation, never at an earlier typed date, and a grant that
  // is retried reads the same instant. A card membership confirmed by hand saved no
  // card here, so it cannot renew.
  const context = order.context;
  const membership = isMembershipContext(context) ? context : null;
  const stopRenewal =
    order.payment_method === "stripe" &&
    membership !== null &&
    !membership.renewal &&
    membership.autoRenew;
  if (membership) {
    const { error } = await admin
      .from("orders")
      .update({
        context: {
          ...membership,
          accessFrom: new Date().toISOString(),
          ...(stopRenewal ? { autoRenew: false, renewsAt: null, renewalCents: null } : {}),
        } as unknown as JsonColumn,
      })
      .eq("id", order.id)
      .in("payment_status", ["unpaid", "awaiting_confirmation", "expired"]);
    if (error) return { ok: false, error: error.message };
  }

  const marked = await markPaidIfWon(admin, order, settings, {
    paidVia: "manual",
    reference: ref || null,
    paidAtIso: paidAt,
    // A card order confirmed by hand still needs its intent, or a later refund or
    // chargeback could not find the order.
    paymentIntentId: ref.startsWith("pi_") ? ref : null,
    // PayPal and Venmo have no test mode. A free order takes the key's.
    livemode:
      order.payment_method === "stripe" || order.payment_method === "complimentary"
        ? cardLivemode(order)
        : null,
    actor: "admin",
    actorUserId: userId,
    title: "Payment confirmed",
    via: order.payment_method,
  });
  if (!marked.won) {
    if (membership) {
      // Nothing was paid, so the order goes back to how it was placed.
      const { error } = await admin
        .from("orders")
        .update({ context: context as unknown as JsonColumn })
        .eq("id", order.id)
        .in("payment_status", ["unpaid", "awaiting_confirmation", "expired"]);
      if (error) console.error("[orders] context restore failed", order.id, error.message);
    }
    return {
      ok: false,
      error: marked.error ?? "This order is not waiting for a payment. Refresh the page.",
    };
  }
  after(marked.followUp);
  refresh(order.id);
  return {
    ok: true,
    message: await paymentMessage(
      admin,
      order,
      stopRenewal
        ? "Payment confirmed. No card was saved, so this membership does not renew."
        : "Payment confirmed.",
    ),
  };
}

export async function markPaymentNotFoundAction(
  orderId: unknown,
  note: unknown,
  notify: unknown,
): Promise<ActionResult> {
  const { userId } = await requireAdmin(BASE);
  if (!isUuid(orderId)) return NOT_FOUND;
  const text = typeof note === "string" ? note.trim() : "";
  if (text.length > 1000) return { ok: false, error: "Keep the note under 1000 characters." };

  const admin = createAdminClient();
  const order = await readOrder(admin, orderId);
  if (!order) return NOT_FOUND;
  if (order.payment_status !== "awaiting_confirmation") {
    return { ok: false, error: "This order is not waiting for a confirmation." };
  }

  // The customer gets a fresh window: the cron must not close this order an hour
  // after the email asking them to check the payment.
  const settings = await loadCommerceSettings(admin);
  const expiresAt = manualDeadlineAfterNotFound(
    order,
    new Date(),
    settings.payments.manualExpiryDays,
  ).toISOString();
  const { data: moved, error } = await admin
    .from("orders")
    .update({ customer_reported_paid_at: null, expires_at: expiresAt, reminder_sent_at: null })
    .eq("id", order.id)
    .eq("payment_status", "awaiting_confirmation")
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  // Another admin confirmed or cancelled it between the page load and this press.
  // Writing the event and the email now would tell a paid customer we lost their money.
  if (!moved) return { ok: false, error: "The order changed under you. Refresh and try again." };

  await insertEvent(admin, {
    orderId: order.id,
    kind: "payment_not_found",
    actor: "admin",
    actorUserId: userId,
    title: "We could not find this payment yet",
    body: text || null,
  });
  if (notify === true) {
    after(async () => {
      await emailCustomer(admin, order, "E7", { failure: "not-found", note: text }, "admin", userId);
    });
  }
  refresh(order.id);
  return { ok: true, message: "Marked as not received." };
}

export async function cancelOrderAction(
  orderId: unknown,
  note: unknown,
  notify: unknown,
): Promise<ActionResult> {
  const { userId } = await requireAdmin(BASE);
  if (!isUuid(orderId)) return NOT_FOUND;
  const text = typeof note === "string" ? note.trim() : "";
  if (text.length > 1000) return { ok: false, error: "Keep the note under 1000 characters." };

  const admin = createAdminClient();
  const order = await readOrder(admin, orderId);
  if (!order) return NOT_FOUND;
  if (!canTransitionPayment(order.payment_status, "cancelled")) {
    return { ok: false, error: "A paid order cannot be canceled. Record a refund instead." };
  }
  // Stripe already charged for this one. Canceled, its payment would never be
  // recorded and its access never given. The customer's own cancel refuses it too.
  if (isMembershipContext(order.context) && order.context.renewal) {
    return {
      ok: false,
      error:
        "This order is a card renewal, and the card may already have been charged, so it cannot be canceled. The hourly check records the payment. To stop later renewals, turn the renewal off on the member's page.",
    };
  }

  if (order.payment_method === "stripe") {
    const closed = await closeOpenSession(order);
    if (closed === "paid") {
      await reconcileStripeOrder(admin, order, await loadCommerceSettings(admin));
      refresh(order.id);
      return { ok: false, error: "This order has just been paid. Refresh the page." };
    }
    if (closed === "pending") {
      return { ok: false, error: "Stripe is still confirming this payment. Wait for it." };
    }
    if (closed === "failed") {
      return { ok: false, error: "We could not reset the payment page. Try again in a minute." };
    }
  }

  const { data, error } = await admin
    .from("orders")
    .update({
      payment_status: "cancelled",
      fulfillment_status: "cancelled",
      cancelled_at: new Date().toISOString(),
      mismatch_amount_cents: null,
    })
    .eq("id", order.id)
    // A card page the customer opened since the read is not canceled under them.
    .eq("stripe_session_attempts", order.stripe_session_attempts)
    .in("payment_status", ["unpaid", "awaiting_confirmation", "expired"])
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "The order changed under you. Refresh and try again." };

  await insertEvent(admin, {
    orderId: order.id,
    kind: "payment_cancelled",
    actor: "admin",
    actorUserId: userId,
    title: "Order canceled",
    body: text || null,
  });
  if (notify === true) {
    after(async () => {
      await emailCustomer(admin, order, "E9", { note: text }, "admin", userId);
    });
  }
  refresh(order.id);
  return { ok: true, message: "Order canceled." };
}

export async function recordRefundAction(
  orderId: unknown,
  amountCents: unknown,
  note: unknown,
  notify: unknown,
  confirmCredit: unknown,
  /** The refunded total the form was drawn with. */
  seenRefundedCents: unknown,
): Promise<ActionResult> {
  const { userId } = await requireAdmin(BASE);
  if (!isUuid(orderId)) return NOT_FOUND;
  const text = typeof note === "string" ? note.trim() : "";
  if (text.length > 500) return { ok: false, error: "Keep the note under 500 characters." };

  const admin = createAdminClient();
  const order = await readOrder(admin, orderId);
  if (!order) return NOT_FOUND;
  // Stripe reports its own refunds, so a page opened earlier can be behind, and
  // the same money would be counted twice.
  if (seenRefundedCents !== order.refunded_cents) {
    return { ok: false, error: "A refund was recorded since you opened this page. Refresh and check." };
  }
  const left = order.amount_cents - order.refunded_cents;
  if (
    typeof amountCents !== "number" ||
    !Number.isInteger(amountCents) ||
    amountCents < 1 ||
    amountCents > left
  ) {
    return { ok: false, error: "Enter an amount between one cent and what is left to refund." };
  }

  // A full refund of time an upgrade already credited needs a second, explicit yes.
  if (amountCents === left && confirmCredit !== true && isMembershipContext(order.context)) {
    let given;
    try {
      given = await loadCreditAlreadyGiven(admin, order.id);
    } catch (err) {
      console.error("[orders] upgrade credit read failed", order.id, err);
      return { ok: false, error: "We could not check for upgrade credit. Try again." };
    }
    if (given) {
      return {
        ok: false,
        error: "An upgrade already credited this order. Tick the box to confirm the full refund.",
      };
    }
  }

  const refundedAtIso = new Date().toISOString();
  const result = await recordRefund(admin, order, {
    deltaCents: amountCents,
    note: text || null,
    refundedAtIso,
    actor: "admin",
    actorUserId: userId,
    visibleToCustomer: true,
  });
  if (!result.applied) {
    return { ok: false, error: result.error ?? "Nothing was recorded. Refresh and try again." };
  }
  if (notify === true) {
    after(async () => {
      const fresh = (await readOrder(admin, order.id)) ?? order;
      await emailCustomer(
        admin,
        fresh,
        "E8",
        {
          refundDeltaCents: result.deltaCents,
          refundTotalCents: result.totalCents,
          refundedAtIso,
        },
        "admin",
        userId,
      );
    });
  }
  refresh(order.id);
  return { ok: true, message: "Refund recorded." };
}

export async function resolveDuplicatePaymentAction(orderId: unknown): Promise<ActionResult> {
  const { userId } = await requireAdmin(BASE);
  if (!isUuid(orderId)) return NOT_FOUND;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("orders")
    .update({ duplicate_resolved_at: new Date().toISOString() })
    .eq("id", orderId)
    .not("duplicate_payment_intent_id", "is", null)
    .is("duplicate_resolved_at", null)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "There is no open duplicate on this order." };

  await insertEvent(admin, {
    orderId,
    kind: "note",
    actor: "admin",
    actorUserId: userId,
    visible: false,
    title: "Duplicate payment marked refunded",
  });
  refresh(orderId);
  return { ok: true, message: "Duplicate marked refunded." };
}

function receiptable(order: Pick<Order, "payment_status">): boolean {
  return order.payment_status === "paid" || order.payment_status === "refunded";
}

export async function resendReceiptAction(orderId: unknown): Promise<ActionResult> {
  await requireAdmin(BASE);
  if (!isUuid(orderId)) return NOT_FOUND;
  const admin = createAdminClient();
  const order = await readOrder(admin, orderId);
  if (!order) return NOT_FOUND;
  // A stale tab must not send "Payment received" to someone who has not paid.
  if (!receiptable(order)) return { ok: false, error: "This order has not been paid, so there is no receipt to send." };
  const status = await sendReceipt(admin, orderId);
  refresh(orderId);
  if (status === "sent") return { ok: true, message: "Receipt sent." };
  return { ok: false, error: `The receipt was not sent (${status ?? "no order"}).` };
}

export async function addInternalNoteAction(
  orderId: unknown,
  body: unknown,
): Promise<ActionResult> {
  const { userId } = await requireAdmin(BASE);
  if (!isUuid(orderId)) return NOT_FOUND;
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) return { ok: false, error: "Type a note first." };
  if (text.length > 5000) return { ok: false, error: "Keep the note under 5000 characters." };

  await insertEvent(createAdminClient(), {
    orderId,
    kind: "note",
    actor: "admin",
    actorUserId: userId,
    visible: false,
    title: "Internal note",
    body: text,
  });
  refresh(orderId);
  return { ok: true, message: "Note saved." };
}

const sectionSchema = z.object({
  id: z.string().regex(UUID).nullable(),
  orderId: z.string().regex(UUID),
  title: z.string().trim().min(1, "Give the section a title.").max(120),
  body: z.string().max(20_000),
  sortOrder: z.number().int().min(0).max(100_000),
});

export async function saveDeliverableSectionAction(raw: unknown): Promise<ActionResult> {
  await requireAdmin(BASE);
  const parsed = sectionSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the section." };
  }
  const result = await saveSection(createAdminClient(), parsed.data);
  if (!result.ok) return result;
  refresh(parsed.data.orderId);
  return { ok: true, message: "Section saved." };
}

/** One step up or down, by swapping sort orders with the neighbor. */
export async function moveDeliverableAction(
  orderId: unknown,
  deliverableId: unknown,
  direction: unknown,
): Promise<ActionResult> {
  await requireAdmin(BASE);
  if (!isUuid(orderId) || !isUuid(deliverableId)) return NOT_FOUND;
  const admin = createAdminClient();
  const rows = (await listDeliverables(admin, orderId)).filter((d) => d.kind === "section");
  const index = rows.findIndex((d) => d.id === deliverableId);
  const swapWith = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || swapWith < 0 || swapWith >= rows.length) return { ok: true };

  // Renumbered in full, so two sections that share a default order still move.
  const order = rows.map((d) => d.id);
  [order[index], order[swapWith]] = [order[swapWith], order[index]];
  for (let i = 0; i < order.length; i++) {
    const { error } = await admin
      .from("order_deliverables")
      .update({ sort_order: (i + 1) * 10 })
      .eq("id", order[i]);
    if (error) return { ok: false, error: error.message };
  }
  refresh(orderId);
  return { ok: true };
}

async function readDeliverable(id: string): Promise<OrderDeliverable | null> {
  const { data } = await createAdminClient()
    .from("order_deliverables")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  return (data as OrderDeliverable | null) ?? null;
}

export async function deleteDeliverableAction(deliverableId: unknown): Promise<ActionResult> {
  const { userId } = await requireAdmin(BASE);
  if (!isUuid(deliverableId)) return { ok: false, error: "That item was not found." };
  const row = await readDeliverable(deliverableId);
  if (!row) return { ok: false, error: "That item was not found." };
  const admin = createAdminClient();
  const result = await deleteDeliverable(admin, row);
  if (!result.ok) return result;
  const name = row.kind === "attachment" ? (row.file_name ?? row.title) : row.title;
  await insertEvent(admin, {
    orderId: row.order_id,
    kind: "note",
    actor: "admin",
    actorUserId: userId,
    visible: false,
    title: `Removed ${row.kind === "attachment" ? "file" : "section"}: ${name}`,
  });
  refresh(row.order_id);
  return { ok: true, message: `Removed ${name}.` };
}

export type UploadStart =
  | { ok: true; deliverableId: string; path: string; token: string }
  | { ok: false; error: string };

const uploadSchema = z.object({
  fileName: z.string().min(1).max(300),
  mimeType: z.string().min(1).max(100),
  size: z.number().int(),
});

export async function requestAttachmentUploadAction(
  orderId: unknown,
  raw: unknown,
): Promise<UploadStart> {
  await requireAdmin(BASE);
  if (!isUuid(orderId)) return { ok: false, error: "That order was not found." };
  const parsed = uploadSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "That file type or size is not allowed." };
  const admin = createAdminClient();
  if (!(await readOrder(admin, orderId))) return { ok: false, error: "That order was not found." };
  return beginAttachment(admin, { orderId, ...parsed.data });
}

export async function retryAttachmentUploadAction(
  deliverableId: unknown,
  file: unknown,
): Promise<UploadStart> {
  await requireAdmin(BASE);
  if (!isUuid(deliverableId)) return { ok: false, error: "That file was not found." };
  const chosen = z
    .object({ fileName: z.string().max(500), mimeType: z.string().max(200) })
    .safeParse(file);
  if (!chosen.success) return { ok: false, error: "That file was not found." };
  const row = await readDeliverable(deliverableId);
  if (!row) return { ok: false, error: "That file was not found." };
  return retryAttachment(createAdminClient(), row, chosen.data);
}

export async function finalizeAttachmentAction(deliverableId: unknown): Promise<ActionResult> {
  const { userId } = await requireAdmin(BASE);
  if (!isUuid(deliverableId)) return { ok: false, error: "That file was not found." };
  const row = await readDeliverable(deliverableId);
  if (!row) return { ok: false, error: "That file was not found." };

  const admin = createAdminClient();
  const result = await finalizeAttachment(admin, row);
  if (!result.ok) return result;
  await insertEvent(admin, {
    orderId: row.order_id,
    kind: "attachment_added",
    actor: "admin",
    actorUserId: userId,
    visible: false,
    title: `Attached ${row.file_name ?? row.title}`,
  });
  refresh(row.order_id);
  return { ok: true, message: `Uploaded ${row.file_name ?? row.title}.` };
}

async function firstSectionText(orderId: string): Promise<string> {
  const rows = await listDeliverables(createAdminClient(), orderId);
  return rows.find((d) => d.kind === "section")?.body ?? "";
}

/** Whether the order's "delivered" event was ever saved. Null when it cannot be read. */
async function deliveryRecorded(
  admin: ReturnType<typeof createAdminClient>,
  orderId: string,
): Promise<boolean | null> {
  const { data, error } = await admin
    .from("order_events")
    .select("id")
    .eq("order_id", orderId)
    .eq("kind", "delivered")
    .limit(1);
  return error ? null : (data ?? []).length > 0;
}

const HISTORY_UNREAD = "The order's history could not be read. Try again.";

export async function publishDeliveryAction(
  orderId: unknown,
  options: unknown,
): Promise<ActionResult> {
  const { userId } = await requireAdmin(BASE);
  if (!isUuid(orderId)) return NOT_FOUND;
  const { acknowledgeChargeback, notify } = (options ?? {}) as {
    acknowledgeChargeback?: unknown;
    notify?: unknown;
  };

  const admin = createAdminClient();
  const order = await readOrder(admin, orderId);
  if (!order) return NOT_FOUND;
  if (isMembershipContext(order.context)) {
    return { ok: false, error: "A membership order has nothing to deliver." };
  }
  if (order.payment_status !== "paid") {
    return { ok: false, error: "Only a paid order can be delivered." };
  }
  if (order.dispute_status === "open" && acknowledgeChargeback !== true) {
    return { ok: false, error: "Tick the box to confirm you know a chargeback is open." };
  }

  const rows = await listDeliverables(admin, order.id);
  if (!rows.some((d) => d.kind === "section")) {
    return { ok: false, error: "Add at least one section first." };
  }
  if (rows.some((d) => d.upload_state === "pending")) {
    return { ok: false, error: "An upload did not finish. Retry or remove it first." };
  }

  const now = new Date().toISOString();
  // A publish that stopped half way leaves delivered_at set with no "delivered"
  // event. That is still the first delivery, so the email goes out.
  let firstDelivery = !order.delivered_at;
  if (order.delivered_at) {
    const recorded = await deliveryRecorded(admin, order.id);
    if (recorded === null) return { ok: false, error: HISTORY_UNREAD };
    firstDelivery = !recorded;
  }
  if (order.fulfillment_status !== "delivered") {
    if (!canTransitionFulfillment(order.fulfillment_status, "delivered")) {
      return { ok: false, error: "That order cannot be delivered from where it is." };
    }
    // Conditional on the status that was read, so two admins publishing at once
    // produce one delivery, one event and one email.
    let move = admin
      .from("orders")
      .update({
        fulfillment_status: "delivered",
        delivered_at: order.delivered_at ?? now,
        started_at: order.started_at ?? now,
      })
      .eq("id", order.id)
      .eq("fulfillment_status", order.fulfillment_status);
    if (!order.delivered_at) move = move.is("delivered_at", null);
    const { data: moved, error } = await move.select("id").maybeSingle();
    if (error) return { ok: false, error: error.message };
    if (!moved) return { ok: false, error: "The order changed under you. Refresh and try again." };
  }
  try {
    await publishAll(admin, order.id, now);
  } catch (err) {
    console.error("[orders] publish failed", order.id, err instanceof Error ? err.message : err);
    if (order.fulfillment_status === "delivered") {
      return { ok: false, error: "The changes could not be published. Try again." };
    }
    // The status goes back, so pressing publish again is still the first delivery
    // and sends the email. Conditional on what was just written.
    const { data: undone, error: undoError } = await admin
      .from("orders")
      .update({
        fulfillment_status: order.fulfillment_status,
        delivered_at: order.delivered_at,
        started_at: order.started_at,
      })
      .eq("id", order.id)
      .eq("fulfillment_status", "delivered")
      // A refund since the move leaves the work where the refund put it.
      .eq("payment_status", "paid")
      .eq("delivered_at", order.delivered_at ?? now)
      .select("id")
      .maybeSingle();
    refresh(order.id);
    if (undoError || !undone) {
      return {
        ok: false,
        error:
          "The review could not be published, and the order still reads delivered. Publish again.",
      };
    }
    // The sections may have saved with only the answer lost, so nothing is promised.
    return { ok: false, error: "The review may not have been published. Publish again." };
  }

  if (firstDelivery) {
    const recorded = await insertEvent(admin, {
      orderId: order.id,
      kind: "delivered",
      actor: "admin",
      actorUserId: userId,
      title: "Your review is ready",
    });
    // Without the event the next publish reads as the first and would send again.
    if (!recorded) {
      refresh(order.id);
      return {
        ok: false,
        error:
          "The review is published, but the delivery could not be recorded, so no email was sent. Publish again.",
      };
    }
    const first = rows.find((d) => d.kind === "section")?.body ?? "";
    after(async () => {
      await emailCustomer(admin, order, "E5", { firstSection: first.slice(0, 1300) }, "admin", userId);
    });
    refresh(order.id);
    return { ok: true, message: "Published and marked delivered." };
  }

  await insertEvent(admin, {
    orderId: order.id,
    kind: "delivery_updated",
    actor: "admin",
    actorUserId: userId,
    title: "We updated your review",
  });
  if (notify === true) {
    after(async () => {
      await emailCustomer(admin, order, "E12", {}, "admin", userId);
    });
  }
  refresh(order.id);
  return { ok: true, message: "Changes saved." };
}

export async function resendDeliveryEmailAction(orderId: unknown): Promise<ActionResult> {
  const { userId } = await requireAdmin(BASE);
  if (!isUuid(orderId)) return NOT_FOUND;
  const admin = createAdminClient();
  const order = await readOrder(admin, orderId);
  if (!order) return NOT_FOUND;
  if (isMembershipContext(order.context)) {
    return { ok: false, error: "A membership order has no delivery email." };
  }
  if (order.fulfillment_status !== "delivered") {
    return { ok: false, error: "This order has not been delivered." };
  }
  const recorded = await deliveryRecorded(admin, order.id);
  if (recorded === null) return { ok: false, error: HISTORY_UNREAD };
  if (!recorded) {
    return {
      ok: false,
      error: "This delivery was not finished. Publish the review, which also sends the email.",
    };
  }
  const first = await firstSectionText(order.id);
  const sent = await emailCustomer(admin, order, "E5", { firstSection: first.slice(0, 1300) }, "admin", userId);
  refresh(order.id);
  return sent.status === "sent"
    ? { ok: true, message: "Delivery email sent." }
    : { ok: false, error: sent.error ?? "The email was not sent." };
}

const STALE_EMAIL = "That email no longer matches this order, so it was not sent.";

/** Whether what a failed email says about the order is still true. */
function stillTrue(
  template: OrderEmailTemplate,
  extra: OrderEmailExtra | undefined,
  order: Order,
): boolean {
  const waiting =
    order.payment_status === "awaiting_confirmation" && !order.customer_reported_paid_at;
  switch (template) {
    case "E2":
      return order.payment_status === "awaiting_confirmation";
    case "E5":
      return order.fulfillment_status === "delivered";
    case "E6":
      return waiting;
    case "E7":
      return extra?.failure === "card" ? order.payment_status === "unpaid" : waiting;
    case "E9":
      return order.payment_status === "cancelled";
    case "E10":
      return order.payment_status === "expired";
    default:
      return true;
  }
}

/** jsonb hands keys back in its own order. */
const extraKey = (extra: OrderEmailExtra | undefined) =>
  JSON.stringify(Object.entries(extra ?? {}).sort(([a], [b]) => a.localeCompare(b)));

/**
 * After a resend went out: every failed event for this same email is marked, so it
 * loses its Resend button, and a typed message is marked sent, so the customer's
 * order page shows it. The original status stays on the event.
 */
async function recordResend(
  admin: ReturnType<typeof createAdminClient>,
  orderId: string,
  template: OrderEmailTemplate,
  extra: OrderEmailExtra | undefined,
  anyExtra: boolean,
): Promise<void> {
  const { data: rows, error } = await admin
    .from("order_events")
    .select("id, data")
    .eq("order_id", orderId)
    .eq("kind", "email_sent")
    .eq("data->>template", template);
  if (error) console.error("[orders] resend mark read failed", orderId, error.message);
  const resentAt = new Date().toISOString();
  for (const row of rows ?? []) {
    const data = row.data as { status?: string; extra?: OrderEmailExtra; resentAt?: string };
    if (data.status === "sent" || data.resentAt) continue;
    if (!anyExtra && extraKey(data.extra) !== extraKey(extra)) continue;
    const { error: writeError } = await admin
      .from("order_events")
      .update({ data: { ...data, resentAt } })
      .eq("id", row.id);
    if (writeError) console.error("[orders] resend mark write failed", orderId, writeError.message);
  }
  if (template !== "E11" || !extra?.subject || !extra.body) return;
  const { data: message, error: messageError } = await admin
    .from("order_messages")
    .select("id")
    .eq("order_id", orderId)
    .eq("subject", extra.subject)
    .eq("body_text", extra.body)
    .neq("status", "sent")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (messageError) console.error("[orders] message read failed", orderId, messageError.message);
  if (!message) return;
  const { error: sentError } = await admin
    .from("order_messages")
    .update({ status: "sent", error: null })
    .eq("id", message.id);
  if (sentError) console.error("[orders] message write failed", orderId, sentError.message);
}

/** Rebuild a failed email from what its event recorded. */
export async function resendEventEmailAction(eventId: unknown): Promise<ActionResult> {
  const { userId } = await requireAdmin(BASE);
  if (!isUuid(eventId)) return { ok: false, error: "That email was not found." };
  const admin = createAdminClient();
  const { data: event } = await admin
    .from("order_events")
    .select("order_id, kind, data")
    .eq("id", eventId)
    .maybeSingle();
  const data = event?.data as {
    template?: OrderEmailTemplate;
    extra?: OrderEmailExtra;
    resentAt?: string;
  } | null;
  if (!event || event.kind !== "email_sent" || !data?.template) {
    return { ok: false, error: "That email cannot be rebuilt." };
  }
  if (data.resentAt) return { ok: false, error: "That email has already been sent again." };
  const order = await readOrder(admin, event.order_id);
  if (!order) return NOT_FOUND;

  const receipt = data.template === "E1" || data.template === "E3" || data.template === "E13";
  if (receipt && !receiptable(order)) {
    return { ok: false, error: "This order has not been paid, so there is no receipt to send." };
  }
  if (!stillTrue(data.template, data.extra, order)) return { ok: false, error: STALE_EMAIL };
  const status = receipt
    ? await sendReceipt(admin, order.id, data.extra)
    : (await emailCustomer(admin, order, data.template, data.extra ?? {}, "admin", userId)).status;
  // There is one receipt per order, whatever each attempt recorded beside it.
  if (status === "sent") await recordResend(admin, order.id, data.template, data.extra, receipt);
  refresh(order.id);
  return status === "sent"
    ? { ok: true, message: "Email sent." }
    : { ok: false, error: `The email was not sent (${status ?? "no order"}).` };
}

export async function sendOrderEmailAction(
  orderId: unknown,
  subject: unknown,
  body: unknown,
): Promise<ActionResult> {
  const { userId } = await requireAdmin(BASE);
  if (!isUuid(orderId)) return NOT_FOUND;
  const subjectText = typeof subject === "string" ? subject.trim() : "";
  const bodyText = typeof body === "string" ? body.trim() : "";
  if (!subjectText || subjectText.length > 160) {
    return { ok: false, error: "A subject is 1 to 160 characters." };
  }
  if (!bodyText || bodyText.length > 8000) {
    return { ok: false, error: "A message is 1 to 8000 characters." };
  }

  const admin = createAdminClient();
  const order = await readOrder(admin, orderId);
  if (!order) return NOT_FOUND;

  const sent = await emailCustomer(
    admin,
    order,
    "E11",
    { subject: subjectText, body: bodyText },
    "admin",
    userId,
  );
  const { error } = await admin.from("order_messages").insert({
    order_id: order.id,
    subject: subjectText,
    body_text: bodyText,
    sent_by: userId,
    status: sent.status,
    resend_message_id: sent.resendId,
    error: sent.error,
  });
  if (error) console.error("[orders] message write failed", order.order_number, error.message);
  refresh(order.id);
  return sent.status === "sent"
    ? { ok: true, message: "Email sent." }
    : { ok: false, error: sent.error ?? "The email was not sent." };
}

/**
 * Decision B: tell the customer their season payment covers a later season than
 * the one they ordered. Sent only on the press, and once per order: the event is
 * written before the email as the claim, and a unique index lets one order have
 * only one. A send that fails gives the claim back.
 */
export async function sendLatePaymentEmailAction(orderId: unknown): Promise<ActionResult> {
  const { userId: adminId } = await requireAdmin(BASE);
  if (!isUuid(orderId)) return NOT_FOUND;
  const admin = createAdminClient();
  const order = await readOrder(admin, orderId);
  if (!order) return NOT_FOUND;

  const context = order.context;
  if (
    !isMembershipContext(context) ||
    order.payment_status !== "paid" ||
    context.movedFromSeasonYear == null ||
    context.seasonYear == null ||
    !context.windowStartsAt ||
    !context.windowEndsAt
  ) {
    return { ok: false, error: "This order has no late season payment to write about." };
  }

  const earlier = await admin
    .from("membership_events")
    .select("id")
    .eq("order_id", order.id)
    .eq("kind", LATE_PAYMENT_EMAIL_KIND)
    .limit(1);
  if (earlier.error) {
    return { ok: false, error: "We could not check whether it was already sent. Try again." };
  }
  if ((earlier.data ?? []).length > 0) {
    return { ok: false, error: "This email was already sent." };
  }

  let to: string | null;
  try {
    const customers = await lookupCustomersStrict(admin, [order.user_id]);
    to = (order.user_id && customers.get(order.user_id)?.email) || null;
  } catch {
    return { ok: false, error: "We could not read the account's email address. Try again." };
  }
  if (!to) return { ok: false, error: "There is no email address on the account." };
  const { subject, html, text } = buildLatePaymentEmail({
    orderId: order.id,
    orderNumber: order.order_number,
    fromSeasonYear: context.movedFromSeasonYear,
    alreadyHeld: context.movedReason === "held",
    toSeasonYear: context.seasonYear,
    startsAt: context.windowStartsAt,
    endsAt: context.windowEndsAt,
  });

  const claim = await admin
    .from("membership_events")
    .insert({
      user_id: order.user_id,
      order_id: order.id,
      kind: LATE_PAYMENT_EMAIL_KIND,
      actor: "admin",
      actor_user_id: adminId,
      title: "Late payment email sent",
    })
    .select("id")
    .maybeSingle();
  // Another tab or another admin has it.
  if (claim.error?.code === "23505") return { ok: false, error: "This email was already sent." };
  if (claim.error || !claim.data) {
    console.error("[orders] late payment record failed", order.id, claim.error?.message);
    return { ok: false, error: "We could not record the email, so nothing was sent. Try again." };
  }

  const sent = await sendEmail({ to, subject, html, text });
  if (!sent.ok) {
    const why = sent.skipped ? "Email is not configured, so nothing was sent." : sent.error;
    const { error } = await admin.from("membership_events").delete().eq("id", claim.data.id);
    if (!error) return { ok: false, error: why };
    console.error("[orders] late payment claim not given back", order.id, error.message);
    refresh(order.id);
    return {
      ok: false,
      error: `${why} This page now says it was sent, and it was not. Write to the customer with the email form on this page.`,
    };
  }
  refresh(order.id);
  return { ok: true, message: "Email sent." };
}

/** The product form posts dollars as text; the server turns them into cents once. */
function parseProduct(raw: unknown) {
  const body = (raw ?? {}) as Record<string, unknown>;
  const price = priceCentsFromText(typeof body.priceText === "string" ? body.priceText : "");
  if (!price.ok) return { ok: false as const, error: price.error };
  const parsed = productInputSchema.safeParse({ ...body, priceCents: price.cents });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false as const, error: `${issue?.path?.join(".") ?? "product"}: ${issue?.message ?? "invalid"}` };
  }
  return { ok: true as const, input: parsed.data };
}

function productsChanged(): void {
  bustMemo(OFFER_MEMO_KEY);
  revalidatePath(`${BASE}/products`);
}

export async function saveProductAction(raw: unknown): Promise<ActionResult> {
  await requireAdmin(`${BASE}/products`);
  const parsed = parseProduct(raw);
  if (!parsed.ok) return parsed;
  const result = await saveProduct(createAdminClient(), parsed.input);
  if (!result.ok) return result;
  productsChanged();
  return { ok: true, message: "Saved." };
}

export async function createProductAction(raw: unknown): Promise<ActionResult> {
  await requireAdmin(`${BASE}/products`);
  const parsed = parseProduct(raw);
  if (!parsed.ok) return parsed;
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("products")
    .select("id")
    .eq("slug", parsed.input.slug)
    .maybeSingle();
  if (existing) return { ok: false, error: "A product with that slug already exists." };
  const result = await saveProduct(admin, parsed.input);
  if (!result.ok) return result;
  productsChanged();
  return { ok: true, message: "Product added." };
}

/** The most accounts the search function returns. */
const SEARCH_CAP = 50;

/**
 * The one account with exactly this address, ignoring case. A failed search and
 * an address nobody has are different answers.
 */
async function findAccountByEmail(
  admin: ReturnType<typeof createAdminClient>,
  email: string,
): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  const { data, error } = await admin.rpc("search_order_customers", {
    p_query: email,
    p_limit: SEARCH_CAP,
  });
  if (error) {
    console.error("[orders] account lookup failed", error.message);
    return { ok: false, error: "The account lookup failed. Try again." };
  }
  const wanted = email.toLowerCase();
  const match = (data ?? []).find((row) => row.email.toLowerCase() === wanted);
  if (match) return { ok: true, userId: match.user_id };
  if ((data ?? []).length >= SEARCH_CAP) {
    return { ok: false, error: "Too many addresses contain that text to check them all." };
  }
  return { ok: false, error: "No account has that email address." };
}

const RECURRING_ONLY_MEMBERSHIP =
  "Every renewal too only works on a Beacon Plus membership. Choose First payment only.";

/** A coupon limited to reviews can never apply to a renewal. */
async function recurringRefusal(
  admin: ReturnType<typeof createAdminClient>,
  input: { productId: string | null; productFamily: string | null },
): Promise<string | null> {
  if (input.productFamily && input.productFamily !== MEMBERSHIP_FAMILY) {
    return RECURRING_ONLY_MEMBERSHIP;
  }
  if (!input.productId) return null;
  const { data, error } = await admin
    .from("products")
    .select("family")
    .eq("id", input.productId)
    .maybeSingle();
  if (error) return "We could not check the product. Try again.";
  return data?.family === MEMBERSHIP_FAMILY ? null : RECURRING_ONLY_MEMBERSHIP;
}

async function writeCoupon(raw: unknown): Promise<ActionResult> {
  const { userId } = await requireAdmin(`${BASE}/coupons`);
  const parsed = couponInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the coupon." };
  }
  const admin = createAdminClient();
  const email = parsed.data.lockedEmail;
  let lockedUserId: string | null | undefined;
  if (email !== undefined) {
    if (!email) {
      lockedUserId = null;
    } else {
      const found = await findAccountByEmail(admin, email);
      if (!found.ok) return found;
      lockedUserId = found.userId;
    }
  }
  if (parsed.data.appliesTo === "recurring") {
    const refused = await recurringRefusal(admin, parsed.data);
    if (refused) return { ok: false, error: refused };
  }
  const result = await saveCoupon(admin, parsed.data, userId, lockedUserId);
  if (!result.ok) return result;
  revalidatePath(`${BASE}/coupons`);
  return { ok: true, message: "Saved." };
}

export async function saveCouponAction(raw: unknown): Promise<ActionResult> {
  return writeCoupon(raw);
}

export async function createCouponAction(raw: unknown): Promise<ActionResult> {
  return writeCoupon({ ...(raw as object), id: null });
}

export type CustomerMatch = { userId: string; email: string; displayName: string };

export type CustomerSearch =
  | { ok: true; matches: CustomerMatch[] }
  | { ok: false; error: string };

export async function searchCustomersAction(q: unknown): Promise<CustomerSearch> {
  await requireAdmin(`${BASE}/new`);
  if (typeof q !== "string") return { ok: true, matches: [] };
  const admin = createAdminClient();
  let matches;
  try {
    matches = await searchCustomers(admin, q, 20);
  } catch {
    // Logged where it failed. A failed read is not "no such customer".
    return { ok: false, error: SEARCH_FAILED };
  }
  const customers = await lookupCustomers(admin, matches.map((m) => m.userId));
  return {
    ok: true,
    matches: matches.map((m) => ({
      userId: m.userId,
      email: m.email,
      displayName: customers.get(m.userId)?.displayName ?? m.email,
    })),
  };
}

export type LeagueTeams =
  | {
      ok: true;
      leagueName: string;
      teams: Array<{
        sleeperRosterId: number;
        rosterRowId: string;
        teamName: string;
        ownerHandle: string | null;
        record: { wins: number; losses: number; ties: number };
      }>;
      matchedRosterId: number | null;
    }
  | { ok: false; error: string };

/** Never syncs a league: the league must already have been opened in League Pulse. */
export async function loadLeagueTeamsAction(
  sleeperLeagueId: unknown,
  customerUserId: unknown,
): Promise<LeagueTeams> {
  await requireAdmin(`${BASE}/new`);
  if (typeof sleeperLeagueId !== "string" || !/^\d{1,20}$/.test(sleeperLeagueId)) {
    return { ok: false, error: "A Sleeper league id is digits only." };
  }
  const admin = createAdminClient();
  const league = await readLeagueRow(admin, sleeperLeagueId);
  if (!league) {
    return {
      ok: false,
      error: `That league has not been opened in League Pulse yet. Open it once at /leagues/${sleeperLeagueId}, then come back.`,
    };
  }
  const rosters = await loadRosters(admin, league.id);
  const handle = isUuid(customerUserId) ? await loadSleeperHandleForUser(admin, customerUserId) : null;
  // Owned or co-owned. This only preselects a team, so a failed read leaves the
  // list in place with nothing chosen.
  let matched: number | null = null;
  if (handle?.sleeperUserId) {
    try {
      const own = await fetchOwnedRosters(admin, {
        sleeperUserId: handle.sleeperUserId,
        leagueRowIds: [league.id],
        label: "order form team",
      });
      matched = own[0]?.sleeper_roster_id ?? null;
    } catch {
      console.error(`[admin/orders] team preselect read failed for league row ${league.id}`);
    }
  }
  return {
    ok: true,
    leagueName: league.name,
    matchedRosterId: matched,
    teams: rosters
      .map((r) => ({
        sleeperRosterId: r.sleeperRosterId,
        rosterRowId: r.id,
        teamName: r.teamName,
        ownerHandle: r.ownerHandle,
        record: { wins: r.wins, losses: r.losses, ties: r.ties },
      }))
      .sort((a, b) => a.sleeperRosterId - b.sleeperRosterId),
  };
}

const complimentarySchema = z.object({
  userId: z.string().regex(UUID),
  productSlug: z.string().min(1).max(60),
  sleeperLeagueId: z.string().regex(/^\d{1,20}$/),
  rosterId: z.number().int().min(1).max(99),
  customerNote: z.string().trim().max(1000),
  internalNote: z.string().trim().max(5000),
  /** Set after the owner was told a matching free order was just made. */
  confirmDuplicate: z.boolean().optional(),
});

export type CreateComplimentaryResult =
  | { ok: true; orderId: string }
  | { ok: false; error: string; duplicate?: boolean };

const DUPLICATE_WINDOW_MINUTES = 10;

export async function createComplimentaryOrderAction(
  raw: unknown,
): Promise<CreateComplimentaryResult> {
  const { userId: adminId } = await requireAdmin(`${BASE}/new`);
  const parsed = complimentarySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Check the form and try again." };
  const input = parsed.data;

  const admin = createAdminClient();
  let customers;
  try {
    customers = await lookupCustomersStrict(admin, [input.userId]);
  } catch {
    return { ok: false, error: "We could not read that customer's account. Try again." };
  }
  if (!customers.get(input.userId)?.email) {
    return { ok: false, error: "That customer was not found." };
  }

  const product = (await loadActiveProducts(admin)).find((p) => p.slug === input.productSlug);
  if (!product) return { ok: false, error: "That product is not active." };
  // The context built below is a team's; a trade product would store the wrong shape.
  if (product.intake_form !== "team-review") {
    return { ok: false, error: "Only a team review can be set up here." };
  }

  const league = await readLeagueRow(admin, input.sleeperLeagueId);
  if (!league) return { ok: false, error: "That league has not been opened in League Pulse yet." };
  const built = await buildTeamReviewContext(admin, league, input.rosterId, FFBEACON_SOURCE_SLUG);
  if (!built) return { ok: false, error: "That team is not in that league." };
  const { context, blueprintView } = built;

  // A first try whose answer was lost must not quietly become a second order.
  if (!input.confirmDuplicate) {
    const since = new Date(Date.now() - DUPLICATE_WINDOW_MINUTES * 60_000).toISOString();
    const { data: recent, error: recentError } = await admin
      .from("orders")
      .select("order_number")
      .eq("user_id", input.userId)
      .eq("product_id", product.id)
      .eq("payment_method", "complimentary")
      .eq("context->>sleeperLeagueId", input.sleeperLeagueId)
      .eq("context->>rosterId", String(input.rosterId))
      .neq("payment_status", "cancelled")
      .gte("created_at", since)
      .limit(1)
      .maybeSingle();
    if (recentError) {
      return { ok: false, error: "We could not check for an earlier order. Try again." };
    }
    if (recent) {
      return {
        ok: false,
        duplicate: true,
        error: `Order ${recent.order_number} was made for this customer and team in the last ${DUPLICATE_WINDOW_MINUTES} minutes. Open it from the order list, or create a second one.`,
      };
    }
  }

  // Capacity is not checked: the admin is choosing to do the work.
  const order = await createOrder(admin, {
    userId: input.userId,
    product,
    snapshot: snapshotProduct(product),
    origin: "admin",
    listPriceCents: product.price_cents,
    discountCents: product.price_cents,
    amountCents: 0,
    paymentMethod: "complimentary",
    paymentStatus: "unpaid",
    expiresAt: null,
    couponId: null,
    couponCode: null,
    context,
    intake: { direction: "unsure", questions: "", offLimits: "", contact: "email", providedBy: "admin" },
    createdActor: "admin",
    createdActorUserId: adminId,
    createdTitle: "We set up this order for you",
    // Kept from the start, so a receipt sent later still carries it.
    createdNote: input.customerNote || undefined,
  });
  if (!order) return { ok: false, error: "The order could not be created." };
  await saveOrderBlueprintView(admin, order.id, blueprintView);
  // The customer's own Game Plan choices for this team, so the review can honor them.
  await saveOrderChoicesForCustomer(admin, order.id, league, input.rosterId, input.userId);

  if (input.internalNote) {
    await insertEvent(admin, {
      orderId: order.id,
      kind: "note",
      actor: "admin",
      actorUserId: adminId,
      visible: false,
      title: "Internal note",
      body: input.internalNote,
    });
  }

  const settings = await loadCommerceSettings(admin);
  const marked = await markPaidIfWon(admin, order, settings, {
    paidVia: "complimentary",
    // No Stripe event names the mode of a free order, so the key in use does.
    livemode: keyLivemode(),
    actor: "admin",
    actorUserId: adminId,
    title: "Complimentary, no payment needed",
    via: "complimentary",
  });
  bustMemo(OFFER_MEMO_KEY);
  revalidatePath(BASE);
  if (!marked.won) {
    // The row exists but never reached paid, so the admin must hear it rather than
    // land on an order that says it is awaiting a payment nobody will make.
    return {
      ok: false,
      error: `Order ${order.order_number} was created but could not be marked paid. Open it from the list and confirm the payment by hand.`,
    };
  }
  // E13 only. The notice to the admin would be telling them what they just did.
  after(async () => {
    await sendReceipt(admin, order.id, { note: input.customerNote });
  });
  return { ok: true, orderId: order.id };
}

export async function saveCommerceSettingsAction(raw: unknown): Promise<ActionResult> {
  const { userId } = await requireAdmin(`${BASE}/settings`);
  const validated = validateCommerceSettings(raw);
  if (!validated.ok) return { ok: false, error: validated.error };

  const result = await saveCommerceSettings(createAdminClient(), validated.settings, userId);
  if (!result.ok) return result;

  // Drops this instance's copies; other instances age out inside a minute.
  bustMemo(COMMERCE_SETTINGS_MEMO_KEY);
  bustMemo(OFFER_MEMO_KEY);
  revalidatePath(`${BASE}/settings`);
  revalidatePath(BASE);
  return { ok: true };
}
