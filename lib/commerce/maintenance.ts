/**
 * The hourly order housekeeping. Seven bounded steps over orders, never leagues, and
 * nothing recomputed. A step that fails does not stop the next one; the run reports
 * the failure at the end.
 *
 * A REPORTED manual payment is never expired here: it stays in Needs attention until
 * the admin decides. A customer who says they paid is owed a person's answer.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { CommerceSettings } from "./default-settings";
import { clearAbandonedUploads } from "./deliverables";
import { notifyOrderDue } from "./notify";
import { emailCustomer, insertEvent, markPaidIfWon, readOrderStrict, sendReceipt } from "./orders";
import { amountMatches, expireStripeOrder, paymentIntentIdOf, recordMismatch } from "./reconcile";
import { redactStripeEvent } from "@/lib/donate/redact";
import { retrieveCheckoutSession, type CheckoutSession } from "@/lib/stripe/client";
import { checkoutOutcome } from "@/lib/stripe/outcome";
import type { Order } from "./types";

type Client = SupabaseClient<Database>;

const DAY_MS = 24 * 60 * 60 * 1000;

export type MaintenanceResult = {
  reminders: number;
  expiredManual: number;
  expiredStripe: number;
  /** Card payments whose Stripe event never arrived, recorded by this run. */
  paymentsRecovered: number;
  receiptsRetried: number;
  /** Emails to the owner about work near or past its due date. */
  dueAlerts: number;
  uploadsCleared: number;
  eventsPruned: number;
  /** True when the deadline stopped a step before its rows ran out. */
  partial: boolean;
};

/** The wall clock budget. Every per-row loop asks before each row. */
type Clock = { outOfTime: () => boolean };

/** The run's own budget, inside the route's 60 second maxDuration. */
export const MAINTENANCE_BUDGET_MS = 45_000;

async function sendReminders(
  admin: Client,
  settings: CommerceSettings,
  now: Date,
  clock: Clock,
): Promise<number> {
  // Keyed on the payment window rather than on created_at, so an order whose window
  // was restarted (Not received, or a switch from card to PayPal on day four) gets
  // its reminder on day three of the NEW window, not within the hour.
  const daysBeforeClose = settings.payments.manualExpiryDays - settings.payments.manualReminderDay;
  const threshold = new Date(now.getTime() + daysBeforeClose * DAY_MS).toISOString();
  const { data, error } = await admin
    .from("orders")
    .select("*")
    .eq("payment_status", "awaiting_confirmation")
    .is("customer_reported_paid_at", null)
    .is("reminder_sent_at", null)
    .lt("expires_at", threshold)
    .limit(50);
  if (error) throw new Error(error.message);

  let sent = 0;
  for (const row of (data ?? []) as unknown as Order[]) {
    if (clock.outOfTime()) break;
    // Claimed before the send, so a retried run cannot remind twice.
    const { data: claimed, error: claimError } = await admin
      .from("orders")
      .update({ reminder_sent_at: now.toISOString() })
      .eq("id", row.id)
      .is("reminder_sent_at", null)
      .select("id")
      .maybeSingle();
    if (claimError) throw new Error(claimError.message);
    if (!claimed) continue;

    const result = await emailCustomer(admin, row, "E6");
    // The customer-visible note says the reminder went out only when it did; a
    // failed send is already on the timeline as an internal row with a Resend.
    if (result.status === "sent") {
      await insertEvent(admin, {
        orderId: row.id,
        kind: "note",
        actor: "system",
        title: "Reminder email sent",
      });
    }
    sent += 1;
  }
  return sent;
}

async function expireManual(admin: Client, now: Date, clock: Clock): Promise<number> {
  const { data, error } = await admin
    .from("orders")
    .select("*")
    .eq("payment_status", "awaiting_confirmation")
    .is("customer_reported_paid_at", null)
    .lt("expires_at", now.toISOString())
    .limit(100);
  if (error) throw new Error(error.message);

  let expired = 0;
  for (const row of (data ?? []) as unknown as Order[]) {
    if (clock.outOfTime()) break;
    const { data: won, error: writeError } = await admin
      .from("orders")
      .update({ payment_status: "expired", fulfillment_status: "cancelled" })
      .eq("id", row.id)
      .eq("payment_status", "awaiting_confirmation")
      .is("customer_reported_paid_at", null)
      .select("id")
      .maybeSingle();
    if (writeError) throw new Error(writeError.message);
    if (!won) continue;

    await insertEvent(admin, {
      orderId: row.id,
      kind: "payment_expired",
      actor: "system",
      title: "This order closed because no payment arrived",
    });
    await emailCustomer(admin, row, "E10");
    expired += 1;
  }
  return expired;
}

/**
 * Record a payment Stripe took and never managed to tell us about. The same path as
 * the webhook: amount first, then the one transition, whose winner sends the receipt.
 */
async function recordMissedPayment(
  admin: Client,
  settings: CommerceSettings,
  orderId: string,
  session: CheckoutSession,
): Promise<boolean> {
  const order = await readOrderStrict(admin, orderId);
  if (!order || order.payment_status !== "unpaid") return false;

  const livemode = typeof session.livemode === "boolean" ? session.livemode : null;
  if (!amountMatches(order, session)) {
    // Already recorded means already reported; the admin has been told.
    if (order.mismatch_amount_cents == null) {
      await recordMismatch(admin, order, settings, session, livemode);
    }
    return false;
  }
  const marked = await markPaidIfWon(admin, order, settings, {
    paidVia: "stripe-reconcile",
    paymentIntentId: paymentIntentIdOf(session.payment_intent),
    livemode,
    metadata: redactStripeEvent({
      id: null,
      type: "reconcile",
      livemode,
      data: { object: session },
    }),
    actor: "system",
    title: "Payment received",
    via: "stripe",
  });
  if (!marked.won) {
    if (marked.error) throw new Error(marked.error);
    return false;
  }
  await marked.followUp();
  return true;
}

/** Normally finds nothing: Stripe's own events get there first. */
async function settleStripe(
  admin: Client,
  settings: CommerceSettings,
  now: Date,
  clock: Clock,
  tally: { recovered: number },
): Promise<number> {
  const { data, error } = await admin
    .from("orders")
    .select("id, stripe_session_id")
    .eq("payment_method", "stripe")
    .eq("payment_status", "unpaid")
    .lt("expires_at", now.toISOString())
    .order("expires_at")
    .order("id")
    .limit(100);
  if (error) throw new Error(error.message);

  let expired = 0;
  for (const row of data ?? []) {
    if (clock.outOfTime()) break;
    // A complete session with no payment yet is a delayed method still settling, and
    // a failed read says nothing. Either way the order stays open.
    if (row.stripe_session_id) {
      const session = await retrieveCheckoutSession(row.stripe_session_id);
      if (!session.ok) continue;
      if (checkoutOutcome(session.data) === "paid") {
        if (await recordMissedPayment(admin, settings, row.id, session.data)) tally.recovered += 1;
        continue;
      }
      if (session.data.status !== "expired") continue;
    }
    if (await expireStripeOrder(admin, row)) expired += 1;
  }
  return expired;
}

/** The status row is the whole guard; no event is read. `skipped` is retried too. */
async function retryReceipts(
  admin: Client,
  settings: CommerceSettings,
  now: Date,
  clock: Clock,
): Promise<number> {
  const cutoff = new Date(
    now.getTime() - settings.emails.receiptRetryAfterMinutes * 60 * 1000,
  ).toISOString();
  const { data, error } = await admin
    .from("orders")
    .select("id")
    .eq("payment_status", "paid")
    .in("receipt_email_status", ["pending", "failed", "skipped"])
    .lt("paid_at", cutoff)
    .lt("receipt_email_attempts", settings.emails.receiptRetryMax)
    .limit(50);
  if (error) throw new Error(error.message);

  let retried = 0;
  for (const row of data ?? []) {
    if (clock.outOfTime()) break;
    await sendReceipt(admin, row.id);
    retried += 1;
  }
  return retried;
}

/** Internal notes on the order. Each one is also the record that its email was sent. */
const DUE_SOON_NOTE = "Due date alert for you: less than a day left";
const PAST_DUE_NOTE = "Due date alert for you: past due";

/**
 * Tells the owner once when unfinished work is near its due date, and once when
 * that date passes. Near is within a day, or within half the time from payment to
 * the due date when that is shorter, so a one day review is not "near" as soon as
 * it is paid. Work first seen already late gets the second alone.
 */
async function alertDueOrders(
  admin: Client,
  settings: CommerceSettings,
  now: Date,
  clock: Clock,
): Promise<number> {
  const { data, error } = await admin
    .from("orders")
    .select("*")
    .in("fulfillment_status", ["queued", "in_progress"])
    .lt("due_at", new Date(now.getTime() + DAY_MS).toISOString())
    .order("due_at")
    .order("id")
    .limit(100);
  if (error) throw new Error(error.message);
  const orders = (data ?? []) as unknown as Order[];
  if (orders.length === 0) return 0;

  // At most two rows for each order.
  const { data: notes, error: notesError } = await admin
    .from("order_events")
    .select("order_id, title")
    .in("order_id", orders.map((order) => order.id))
    .eq("kind", "note")
    .eq("visible_to_customer", false)
    .in("title", [DUE_SOON_NOTE, PAST_DUE_NOTE]);
  if (notesError) throw new Error(notesError.message);
  const told = new Set((notes ?? []).map((note) => `${note.order_id} ${note.title}`));

  let sent = 0;
  for (const order of orders) {
    if (clock.outOfTime()) break;
    const due = new Date(order.due_at as string).getTime();
    const late = due < now.getTime();
    const window = order.paid_at
      ? Math.min(DAY_MS, (due - new Date(order.paid_at).getTime()) / 2)
      : DAY_MS;
    if (!late && due - now.getTime() >= window) continue;
    const title = late ? PAST_DUE_NOTE : DUE_SOON_NOTE;
    if (told.has(`${order.id} ${title}`)) continue;
    // Written before the send: without it the email would repeat every hour.
    const claimed = await insertEvent(admin, {
      orderId: order.id,
      kind: "note",
      actor: "system",
      visible: false,
      title,
    });
    if (!claimed) throw new Error("the alert could not be recorded, so it was not sent");
    await notifyOrderDue(admin, order, settings, late);
    sent += 1;
  }
  return sent;
}

async function pruneLedger(admin: Client, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - 90 * DAY_MS).toISOString();
  const { count, error } = await admin
    .from("payment_webhook_events")
    .delete({ count: "exact" })
    .lt("received_at", cutoff);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/**
 * `deadlineMs` is a wall clock instant (Date.now() based, not `now`), after which
 * no per-row loop starts another row. After an email or webhook outage the
 * row loops could otherwise queue about 1,500 round trips and 200 outbound calls
 * behind a 60 second function limit, get killed mid-run, and never reach the
 * prune. The next hourly tick picks up where this one stopped: every row is
 * claimed before its send, so nothing is done twice.
 */
export async function runOrderMaintenance(
  admin: Client,
  settings: CommerceSettings,
  now: Date = new Date(),
  deadlineMs: number = Date.now() + MAINTENANCE_BUDGET_MS,
): Promise<MaintenanceResult> {
  const failures: string[] = [];
  let partial = false;
  const clock: Clock = {
    outOfTime: () => {
      if (Date.now() < deadlineMs) return false;
      partial = true;
      return true;
    },
  };
  const step = async (name: string, work: () => Promise<number>): Promise<number> => {
    try {
      return await work();
    } catch (err) {
      failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
      return 0;
    }
  };

  const tally = { recovered: 0 };
  const result: MaintenanceResult = {
    reminders: await step("reminders", () => sendReminders(admin, settings, now, clock)),
    expiredManual: await step("manual expiry", () => expireManual(admin, now, clock)),
    expiredStripe: await step("stripe expiry", () =>
      settleStripe(admin, settings, now, clock, tally),
    ),
    // Read after the step above, which is what fills it.
    paymentsRecovered: tally.recovered,
    receiptsRetried: await step("receipts", () => retryReceipts(admin, settings, now, clock)),
    dueAlerts: await step("due date alerts", () => alertDueOrders(admin, settings, now, clock)),
    uploadsCleared: await step("uploads", () => clearAbandonedUploads(admin, now)),
    eventsPruned: await step("ledger", () => pruneLedger(admin, now)),
    partial: false,
  };
  result.partial = partial;

  if (failures.length > 0) throw new Error(failures.join("; "));
  return result;
}
