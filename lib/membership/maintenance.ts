import "server-only";

/**
 * The hourly Beacon Plus housekeeping, run by the order-maintenance cron. Eight
 * steps over memberships, never leagues. Each is safe to run again, capped per
 * run and oldest first. A row or a step that fails does not stop the next one;
 * the run reports the failures at the end.
 *
 *   1. Finish a paid order that is missing its period, review code or renewal, or
 *      whose last fulfillment failed.
 *   2. Email an included review code whose own email never went out.
 *   3. Remind a member whose access ends and will not renew
 *      (membership_periods.reminders_sent).
 *   4. Remind a season or yearly member before the card is charged again
 *      (membership_subscriptions.renewal_reminder_sent_for).
 *   5. Record a renewal Stripe charged and never told us about.
 *   6. End a declined renewal whose grace days have run out. After step 5, so one
 *      that was paid is not ended.
 *   7. Try again to cancel a renewal Stripe could not cancel.
 *   8. Set up the renewal of a season pass that waited for monthly to stop.
 *
 * Orders and subscriptions of the other Stripe mode are left alone (stripeMode):
 * the live site never works on a test purchase, nor a test server on a real one.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { DEFAULT_COMMERCE_SETTINGS } from "@/lib/commerce/default-settings";
import { customerEmailFor, sendPerkCodeEmail } from "@/lib/commerce/orders";
import { loadCommerceSettings } from "@/lib/commerce/settings";
import { isMembershipContext, type Order } from "@/lib/commerce/types";
import { redactStripeEvent } from "@/lib/donate/redact";
import {
  buildExpiryReminderEmail,
  buildRenewalReminderEmail,
} from "@/lib/email/membership-reminder-emails";
import type { BuiltEmail } from "@/lib/email/order-emails";
import { sendEmail } from "@/lib/email/send";
import { stripeMode } from "@/lib/stripe/client";
import { graceEndsAt } from "./access";
import type { MembershipSettings } from "./default-settings";
import { insertMembershipEvent } from "./events";
import { fulfillMembershipOrder } from "./fulfill";
import { coverageEnd, effectiveEnd } from "./periods";
import { resendMissedPerkCodeEmails } from "./perk-email";
import { perkProductSlug } from "./perks";
import { handleRenewalEvent } from "./renewals";
import { seasonWindow } from "./seasons";
import { loadMembershipSettingsStrict } from "./settings";
import { loadLiveSubscription, loadPeriods } from "./store";
import {
  CANCEL_REASONS,
  cancelSubscriptionNow,
  createSubscriptionForOrder,
  cycleInvoices,
  RENEWAL_WAITING,
  type CancelReason,
  type SubscriptionRow,
} from "./stripe";
import type { MembershipPeriod } from "./types";

type Client = SupabaseClient<Database>;
type PeriodRow = Database["public"]["Tables"]["membership_periods"]["Row"];

const DAY_MS = 86_400_000;
const PAGE = 500;
/** Orders looked at together, so no `.in()` list grows past this. */
const ORDER_PAGE = 100;
const LOOK_BACK_DAYS = 30;
/** A payment this fresh is still being fulfilled by the request that took it. */
const SETTLE_MS = 10 * 60 * 1000;
const HOUR_MS = 3_600_000;
/** Stripe charges about an hour after the renewal date, and then sends the event. */
const MISSED_AFTER_MS = 3 * HOUR_MS;

export const MAINTENANCE_CAPS = {
  fulfill: 10,
  codeEmails: 20,
  expiryReminders: 40,
  renewalReminders: 40,
  missedRenewals: 20,
  graceEnded: 20,
  cancelRetries: 10,
  waitingRenewals: 20,
};

export type MembershipMaintenanceResult = {
  fulfilled: number;
  /** Review code emails tried again. */
  codeEmails: number;
  expiryReminders: number;
  renewalReminders: number;
  /** Renewal payments recorded without their event. */
  renewalsFound: number;
  graceEnded: number;
  cancelsRetried: number;
  /** Season pass renewals set up after monthly stopped. */
  waitingRenewals: number;
  /** True when the deadline stopped a step before its rows ran out. */
  partial: boolean;
};

interface Run {
  admin: Client;
  now: Date;
  outOfTime: () => boolean;
  /** One row's failure: recorded, and the step goes on. */
  attempt: (id: string, work: () => Promise<void>) => Promise<void>;
}

const ofThisMode = (row: { livemode?: boolean | null }) => stripeMode(row.livemode) !== "other";

/**
 * A different slice first each hour, for a list longer than its cap, so rows that
 * keep failing or have nothing to do cannot hold every slot.
 */
function rotated<T>(rows: T[], cap: number, now: Date): T[] {
  const start = rows.length > cap ? (Math.floor(now.getTime() / HOUR_MS) * cap) % rows.length : 0;
  return [...rows.slice(start), ...rows.slice(0, start)];
}

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Every row of a read, a page at a time. The query must have a stable order. */
async function readAll<T>(query: (from: number, to: number) => Page<T>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}

/* -------------------------------------------------------------------------- */
/* Fulfillment                                                                 */
/* -------------------------------------------------------------------------- */

interface Repair {
  orderId: string;
  userId: string | null;
  /** Its last run failed at some step, and none has completed since. */
  failedBefore: boolean;
}

/** Which of a page of paid orders still miss something a rerun can give them. */
async function missingFrom(
  { admin }: Run,
  orders: Order[],
  sellable: (order: Order) => boolean,
): Promise<Repair[]> {
  const ids = orders.map((o) => o.id);
  const [periods, coupons, subscriptions, events] = await Promise.all([
    readAll((from, to) =>
      admin
        .from("membership_periods")
        .select("order_id, revoked_at")
        .in("order_id", ids)
        .order("id")
        .range(from, to),
    ),
    readAll((from, to) =>
      admin
        .from("coupons")
        .select("source_order_id")
        .in("source_order_id", ids)
        .order("id")
        .range(from, to),
    ),
    readAll((from, to) =>
      admin
        .from("membership_subscriptions")
        .select("origin_order_id, status")
        .in("origin_order_id", ids)
        .order("id")
        .range(from, to),
    ),
    readAll((from, to) =>
      admin
        .from("membership_events")
        .select("order_id, kind, created_at")
        .in("order_id", ids)
        .in("kind", [
          "credit_conflict",
          "code_not_issued",
          "renewal_no_card",
          "renewal_date_passed",
          "renewal_superseded",
          RENEWAL_WAITING,
          "fulfillment_failed",
          "fulfillment_completed",
        ])
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
  ]);

  const seen = new Set(events.map((e) => `${e.order_id}:${e.kind}`));
  // A failed code swap or a failed write of the granted dates leaves nothing
  // missing below, so the failure itself is what brings such an order back.
  const unfinished = new Set<string>();
  for (const { order_id, kind } of events) {
    if (!order_id) continue;
    if (kind === "fulfillment_failed") unfinished.add(order_id);
    if (kind === "fulfillment_completed") unfinished.delete(order_id);
  }
  return orders.flatMap((order) => {
    const context = order.context;
    const has = (kind: string) => seen.has(`${order.id}:${kind}`);
    // A credit conflict waits for the admin.
    if (!isMembershipContext(context) || has("credit_conflict")) return [];
    const period = periods.find((p) => p.order_id === order.id);
    // Access that was ended on purpose gets nothing more.
    if (period?.revoked_at) return [];

    const noCode =
      context.includedReview !== null &&
      !coupons.some((c) => c.source_order_id === order.id) &&
      // A review that is off sale was already reported once.
      (!has("code_not_issued") || sellable(order));
    const subscription = subscriptions.find((s) => s.origin_order_id === order.id);
    const noRenewal =
      order.payment_method === "stripe" &&
      context.autoRenew &&
      // A renewal payment already belongs to a subscription.
      !context.renewal &&
      // A pending row is a renewal Stripe never confirmed.
      (subscription ? subscription.status === "pending" : !order.subscription_id) &&
      !has("renewal_no_card") &&
      !has("renewal_date_passed") &&
      !has("renewal_superseded") &&
      // Step 8 has it.
      !has(RENEWAL_WAITING);

    const failedBefore = unfinished.has(order.id);
    if (period && !noCode && !noRenewal && !failedBefore) return [];
    return [{ orderId: order.id, userId: order.user_id, failedBefore }];
  });
}

async function repairFulfillment(
  run: Run,
  settings: MembershipSettings,
  count: () => void,
): Promise<void> {
  const { admin, now } = run;
  const { data: products, error } = await admin
    .from("products")
    .select("slug")
    .in("slug", [settings.perks.season, settings.perks.yearly])
    .eq("is_active", true);
  if (error) throw new Error(error.message);
  const onSale = new Set((products ?? []).map((p) => p.slug));
  const sellable = (order: Order) =>
    isMembershipContext(order.context) &&
    order.context.includedReview !== null &&
    onSale.has(perkProductSlug(order.context.includedReview, settings));

  const read = (await readAll((from, to) =>
    admin
      .from("orders")
      .select("*")
      .eq("payment_status", "paid")
      .eq("context->>kind", "membership")
      .gte("paid_at", new Date(now.getTime() - LOOK_BACK_DAYS * DAY_MS).toISOString())
      .lte("paid_at", new Date(now.getTime() - SETTLE_MS).toISOString())
      .order("paid_at")
      .order("id")
      .range(from, to),
  )) as unknown as Order[];
  const paid = read.filter(ofThisMode);

  const missing: Repair[] = [];
  for (let from = 0; from < paid.length; from += ORDER_PAGE) {
    if (run.outOfTime()) break;
    missing.push(...(await missingFrom(run, paid.slice(from, from + ORDER_PAGE), sellable)));
  }
  // Ones that keep failing go last, so they cannot hold every slot.
  missing.sort((a, b) => Number(a.failedBefore) - Number(b.failedBefore));

  for (const { orderId, userId, failedBefore } of missing.slice(0, MAINTENANCE_CAPS.fulfill)) {
    if (run.outOfTime()) return;
    await run.attempt(orderId, async () => {
      const result = await fulfillMembershipOrder(admin, orderId);
      if (!result) return;
      // The receipt has its own retry in the order housekeeping.
      if (result.perkCode?.created) await sendPerkCodeEmail(admin, orderId, result.perkCode);
      if (result.failed.length > 0) return;
      if (failedBefore) {
        await insertMembershipEvent(admin, {
          userId,
          kind: "fulfillment_completed",
          orderId,
          title: "Finished after an earlier failure",
        });
      }
      count();
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Reminders                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Send and record a reminder already claimed. False when the send failed and is
 * worth another try, so the caller gives the claim back.
 */
async function deliver(
  admin: Client,
  args: {
    userId: string;
    template: "expiry_reminder" | "renewal_reminder";
    email: BuiltEmail;
    periodId?: string;
    subscriptionId?: string;
  },
): Promise<boolean> {
  const { subject, html, text } = args.email;
  const to = await customerEmailFor(admin, args.userId);
  let status: "sent" | "failed" | "skipped" = "failed";
  let error: string | null = "No email address on the account";
  if (to) {
    const sent = await sendEmail({ to, subject, html, text });
    status = sent.ok ? "sent" : sent.skipped ? "skipped" : "failed";
    error = sent.ok ? null : sent.skipped ? "RESEND_API_KEY is not configured" : sent.error;
  }
  await insertMembershipEvent(admin, {
    userId: args.userId,
    kind: "email_sent",
    periodId: args.periodId,
    subscriptionId: args.subscriptionId,
    title: `Email ${status}: ${subject}`,
    data: { template: args.template, status, error },
  });
  return !(to && status === "failed");
}

/** The reminder due now: the smallest day count the remaining time fits in. */
function dueDay(days: number[], remainingMs: number): number | null {
  const fits = days.filter((d) => remainingMs <= d * DAY_MS);
  return fits.length ? Math.min(...fits) : null;
}

function reminderDays(period: PeriodRow, settings: MembershipSettings): number[] {
  const oneMonth =
    period.plan === "monthly" ||
    (period.plan === "comp" &&
      Date.parse(period.ends_at) - Date.parse(period.starts_at) <= 32 * DAY_MS);
  return oneMonth ? settings.reminders.monthlyExpiryDays : settings.reminders.expiryDays;
}

/** True when this period is where the account's access really stops. */
function isLastCoverage(row: PeriodRow, periods: MembershipPeriod[], now: Date): boolean {
  const end = coverageEnd(periods, now);
  const ends = Date.parse(row.ends_at);
  if (!end || end.getTime() !== ends) return false;
  // A later period already paid for, even after a gap, needs no reminder.
  return !periods.some((p) => !p.revokedAt && effectiveEnd(p).getTime() > ends);
}

async function expiryReminders(
  run: Run,
  settings: MembershipSettings,
  count: () => void,
): Promise<void> {
  const { admin, now } = run;
  const longest = Math.max(
    0,
    ...settings.reminders.expiryDays,
    ...settings.reminders.monthlyExpiryDays,
  );
  const ending = await readAll((from, to) =>
    admin
      .from("membership_periods")
      .select("*")
      .is("revoked_at", null)
      .gt("ends_at", now.toISOString())
      .lte("ends_at", new Date(now.getTime() + longest * DAY_MS).toISOString())
      .order("ends_at")
      .order("id")
      .range(from, to),
  );

  let claimed = 0;
  // Two periods can end at the same moment; the account gets one email.
  const done = new Set<string>();
  for (const row of ending) {
    if (claimed >= MAINTENANCE_CAPS.expiryReminders || run.outOfTime()) return;
    const due = dueDay(reminderDays(row, settings), Date.parse(row.ends_at) - now.getTime());
    if (due === null || done.has(row.user_id)) continue;
    const key = `expiry-${due}`;
    const already = row.reminders_sent ?? [];
    if (already.includes(key)) {
      done.add(row.user_id);
      continue;
    }

    await run.attempt(row.id, async () => {
      if (!isLastCoverage(row, await loadPeriods(admin, row.user_id), now)) return;
      const renewal = await loadLiveSubscription(admin, row.user_id);
      if (renewal && !renewal.cancelAtPeriodEnd) return;
      // Only an active renewal still ahead can be turned back on.
      const next = renewal?.status === "active" ? renewal.currentPeriodEnd : null;
      const canceledRenewal = next && Date.parse(next) > now.getTime() ? next : null;

      // Claimed before the send, so a second run cannot remind twice.
      const claim = await admin
        .from("membership_periods")
        .update({ reminders_sent: [...already, key] })
        .eq("id", row.id)
        .eq("updated_at", row.updated_at)
        .select("id")
        .maybeSingle();
      if (claim.error) throw new Error(claim.error.message);
      if (!claim.data) return;
      claimed += 1;
      done.add(row.user_id);

      const delivered = await deliver(admin, {
        userId: row.user_id,
        periodId: row.id,
        template: "expiry_reminder",
        email: buildExpiryReminderEmail(row.ends_at, canceledRenewal),
      });
      if (delivered) return count();
      const back = await admin
        .from("membership_periods")
        .update({ reminders_sent: already })
        .eq("id", row.id);
      if (back.error) throw new Error(back.error.message);
    });
  }
}

async function renewalReminders(
  run: Run,
  settings: MembershipSettings,
  count: () => void,
): Promise<void> {
  const { admin, now } = run;
  const horizon = new Date(now.getTime() + settings.reminders.renewalDays * DAY_MS);
  const renewing = await readAll((from, to) =>
    admin
      .from("membership_subscriptions")
      .select("*")
      .eq("status", "active")
      .eq("cancel_at_period_end", false)
      .in("plan", ["season", "yearly"])
      .gt("current_period_end", now.toISOString())
      .lte("current_period_end", horizon.toISOString())
      .order("current_period_end")
      .order("id")
      .range(from, to),
  );

  let claimed = 0;
  for (const row of renewing.filter(ofThisMode)) {
    if (claimed >= MAINTENANCE_CAPS.renewalReminders || run.outOfTime()) return;
    const renewsAt = row.current_period_end as string;
    const before = row.renewal_reminder_sent_for;
    if (before && Date.parse(before) === Date.parse(renewsAt)) continue;

    await run.attempt(row.id, async () => {
      const update = admin
        .from("membership_subscriptions")
        .update({ renewal_reminder_sent_for: renewsAt })
        .eq("id", row.id);
      const claim = await (
        before
          ? update.eq("renewal_reminder_sent_for", before)
          : update.is("renewal_reminder_sent_for", null)
      )
        .select("id")
        .maybeSingle();
      if (claim.error) throw new Error(claim.error.message);
      if (!claim.data) return;
      claimed += 1;

      const delivered = await deliver(admin, {
        userId: row.user_id,
        subscriptionId: row.id,
        template: "renewal_reminder",
        email: buildRenewalReminderEmail({
          plan: row.plan as "season" | "yearly",
          renewsAtIso: renewsAt,
          amountCents: row.renewal_amount_cents,
        }),
      });
      if (delivered) return count();
      const back = await admin
        .from("membership_subscriptions")
        .update({ renewal_reminder_sent_for: before })
        .eq("id", row.id);
      if (back.error) throw new Error(back.error.message);
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Renewals nobody told us about                                               */
/* -------------------------------------------------------------------------- */

/** When the next charge was due, going by what the renewal has paid for so far. */
function chargeDueAt(
  row: SubscriptionRow,
  periods: PeriodRow[],
  settings: MembershipSettings,
): number | null {
  const linked = periods.filter(
    (p) =>
      p.subscription_id === row.id || (p.order_id !== null && p.order_id === row.origin_order_id),
  );
  if (linked.length === 0) return null;
  const newest = linked.reduce((a, b) => (Date.parse(b.ends_at) > Date.parse(a.ends_at) ? b : a));
  // A season is over months before the next one is charged.
  if (newest.plan === "season" && newest.season_year !== null) {
    return seasonWindow(newest.season_year + 1, settings).startsAt.getTime();
  }
  // Another plan that has moved to the season pass waits for current_period_end.
  return row.plan === "season" ? null : Date.parse(newest.ends_at);
}

/** Hand every paid renewal invoice with no paid order to the webhook's own handler. */
async function recordPaidInvoices(admin: Client, row: SubscriptionRow): Promise<number> {
  const paid = (await cycleInvoices(row.stripe_subscription_id as string))
    .filter((invoice) => invoice.status === "paid")
    .sort((a, b) => a.created - b.created);
  if (paid.length === 0) return 0;
  const { data, error } = await admin
    .from("orders")
    .select("stripe_invoice_id, payment_status")
    .in(
      "stripe_invoice_id",
      paid.map((invoice) => invoice.id),
    );
  if (error) throw new Error(error.message);
  const recorded = new Set(
    (data ?? []).filter((o) => o.payment_status !== "unpaid").map((o) => o.stripe_invoice_id),
  );

  let found = 0;
  for (const invoice of paid) {
    if (recorded.has(invoice.id)) continue;
    const event = {
      type: "invoice.paid",
      created: invoice.status_transitions?.paid_at ?? invoice.created,
      livemode: invoice.livemode,
      data: { object: invoice },
    };
    const settings = await loadCommerceSettings(admin);
    const record = () => handleRenewalEvent(admin, event, settings, redactStripeEvent(event));
    const handled = await record();
    if (!handled.handled) {
      throw new Error(`A paid renewal was not recorded: ${handled.reason ?? "unknown"}`);
    }
    await insertMembershipEvent(admin, {
      userId: row.user_id,
      kind: "renewal_found",
      subscriptionId: row.id,
      orderId: handled.orderId,
      title: "A renewal payment was found at Stripe without its event",
      note: "Check that the Stripe webhook is delivering renewal events.",
      data: { invoiceId: invoice.id },
    });
    found += 1;
    await handled.followUp?.();
    // The payment is recorded but the row was not brought in line with Stripe.
    if (handled.retry && (await record()).retry) {
      throw new Error("A renewal was recorded and its subscription was not updated.");
    }
  }
  return found;
}

async function findMissedRenewals(
  run: Run,
  settings: MembershipSettings,
  count: () => void,
): Promise<void> {
  const { admin, now } = run;
  const rows = (
    (await readAll((from, to) =>
      admin
        .from("membership_subscriptions")
        .select("*")
        .in("status", ["active", "past_due"])
        .order("id")
        .range(from, to),
    )) as SubscriptionRow[]
  ).filter((row) => row.stripe_subscription_id && ofThisMode(row));

  const before = now.getTime() - MISSED_AFTER_MS;
  const late: SubscriptionRow[] = [];
  for (let from = 0; from < rows.length; from += ORDER_PAGE) {
    if (run.outOfTime()) return;
    const page = rows.slice(from, from + ORDER_PAGE);
    const periods = await readAll((a, b) =>
      admin
        .from("membership_periods")
        .select("*")
        .in(
          "user_id",
          page.map((row) => row.user_id),
        )
        .is("revoked_at", null)
        .order("id")
        .range(a, b),
    );
    for (const row of page) {
      const due = [chargeDueAt(row, periods, settings)];
      // Stripe's "updated" event moves this on, so it alone would miss a payment.
      if (row.current_period_end) due.push(Date.parse(row.current_period_end));
      if (due.some((at) => at !== null && at < before)) late.push(row);
    }
  }

  const cap = MAINTENANCE_CAPS.missedRenewals;
  for (const row of rotated(late, cap, now).slice(0, cap)) {
    if (run.outOfTime()) return;
    await run.attempt(row.id, async () => {
      const found = await recordPaidInvoices(admin, row);
      for (let i = 0; i < found; i += 1) count();
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Renewals that have to stop                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Cancel at Stripe, then hand renewals.ts the event Stripe will also send, so
 * the ending is recorded and emailed its way, once.
 */
async function endGrace(
  run: Run,
  settings: MembershipSettings,
  count: () => void,
): Promise<void> {
  const { admin, now } = run;
  const late = await readAll((from, to) =>
    admin
      .from("membership_subscriptions")
      .select("*")
      .eq("status", "past_due")
      .order("past_due_since")
      .order("id")
      .range(from, to),
  );

  const ours = (late as SubscriptionRow[]).filter(ofThisMode);
  let tried = 0;
  for (const row of rotated(ours, MAINTENANCE_CAPS.graceEnded, now)) {
    if (tried >= MAINTENANCE_CAPS.graceEnded || run.outOfTime()) return;
    await run.attempt(row.id, async () => {
      if (!row.past_due_since) {
        // The decline itself was never recorded. Going by the last period alone
        // could end it with no grace days, so they are counted from now.
        const { error } = await admin
          .from("membership_subscriptions")
          .update({ past_due_since: now.toISOString() })
          .eq("id", row.id)
          .eq("status", "past_due")
          .is("past_due_since", null);
        if (error) throw new Error(error.message);
        return;
      }
      const end = graceEndsAt(
        { id: row.id, originOrderId: row.origin_order_id, pastDueSince: row.past_due_since },
        await loadPeriods(admin, row.user_id),
        settings.graceDays,
      );
      if (!end || now < end) return;
      tried += 1;
      if (!(await cancelSubscriptionNow(admin, row, "payment_failed"))) {
        throw new Error("The renewal could not be canceled after its grace days.");
      }
      count();
      if (!row.stripe_subscription_id) return;
      const handled = await handleRenewalEvent(
        admin,
        {
          type: "customer.subscription.deleted",
          data: {
            object: {
              id: row.stripe_subscription_id,
              metadata: { product: "ffbeacon_membership" },
            },
          },
        },
        DEFAULT_COMMERCE_SETTINGS,
        {},
      );
      await handled.followUp?.();
    });
  }
}

interface FailedCancel {
  at: number;
  reason: CancelReason;
}

/** The latest failed cancel of each subscription, oldest first. */
async function failedCancels(admin: Client): Promise<Map<string, FailedCancel>> {
  const events = await readAll((from, to) =>
    admin
      .from("membership_events")
      .select("subscription_id, order_id, data, created_at")
      .eq("kind", "subscription_cancel_failed")
      .order("created_at")
      .order("id")
      .range(from, to),
  );

  // An event written when the renewal could not even be read has only its order.
  const byOrder = new Map<string, string>();
  const orderIds = [
    ...new Set(events.flatMap((e) => (!e.subscription_id && e.order_id ? [e.order_id] : []))),
  ];
  for (let from = 0; from < orderIds.length; from += ORDER_PAGE) {
    const ids = orderIds.slice(from, from + ORDER_PAGE);
    const [orders, started] = await Promise.all([
      admin.from("orders").select("id, subscription_id").in("id", ids),
      admin
        .from("membership_subscriptions")
        .select("id, origin_order_id")
        .in("origin_order_id", ids),
    ]);
    if (orders.error) throw new Error(orders.error.message);
    if (started.error) throw new Error(started.error.message);
    for (const o of orders.data ?? []) if (o.subscription_id) byOrder.set(o.id, o.subscription_id);
    for (const s of started.data ?? []) if (s.origin_order_id) byOrder.set(s.origin_order_id, s.id);
  }

  const failed = new Map<string, FailedCancel>();
  for (const event of events) {
    const id = event.subscription_id ?? (event.order_id ? byOrder.get(event.order_id) : null);
    if (!id) continue;
    const stored = (event.data as { reason?: unknown } | null)?.reason;
    // Events from before the reason was stored were all written by a refund.
    const reason = CANCEL_REASONS.find((r) => r === stored) ?? "refund";
    failed.set(id, { at: Date.parse(event.created_at), reason });
  }
  return failed;
}

/**
 * A live renewal with a failed cancel is canceled again. So is a canceled one
 * whose failure came after it: something of it is still running at Stripe.
 */
async function retryCancels(run: Run, count: () => void): Promise<void> {
  const { admin, now } = run;
  const failed = await failedCancels(admin);
  const ids = rotated([...failed.keys()], MAINTENANCE_CAPS.cancelRetries, now);

  let tried = 0;
  for (let from = 0; from < ids.length; from += ORDER_PAGE) {
    const page = ids.slice(from, from + ORDER_PAGE);
    const { data, error } = await admin
      .from("membership_subscriptions")
      .select("*")
      .in("id", page)
      .order("created_at")
      .order("id");
    if (error) throw new Error(error.message);
    const done = await readAll((a, b) =>
      admin
        .from("membership_events")
        .select("subscription_id, created_at")
        .eq("kind", "subscription_canceled")
        .in("subscription_id", page)
        .order("created_at")
        .order("id")
        .range(a, b),
    );
    const doneAt = new Map(done.map((e) => [e.subscription_id, Date.parse(e.created_at)]));

    // Back in the rotated order, which the read does not keep.
    const rows = ((data ?? []) as SubscriptionRow[])
      .filter(ofThisMode)
      .sort((a, b) => page.indexOf(a.id) - page.indexOf(b.id));
    for (const row of rows) {
      const { at, reason } = failed.get(row.id) as FailedCancel;
      if (row.status === "canceled" && (doneAt.get(row.id) ?? -Infinity) >= at) continue;
      if (tried >= MAINTENANCE_CAPS.cancelRetries || run.outOfTime()) return;
      tried += 1;
      await run.attempt(row.id, async () => {
        if (!(await cancelSubscriptionNow(admin, row, reason))) {
          throw new Error("Stripe still could not cancel the renewal.");
        }
        count();
      });
    }
  }
}

const WAIT_OVER = "renewal_wait_over";

/**
 * A season pass bought with monthly kept until its season. An account has one
 * live renewal, so the pass's own is made once monthly has gone, a year or so
 * before its first charge. createSubscriptionForOrder says when it is time, and
 * ends a monthly renewal that should have stopped and did not.
 */
async function startWaitingRenewals(run: Run, count: () => void): Promise<void> {
  const { admin } = run;
  const events = await readAll((from, to) =>
    admin
      .from("membership_events")
      .select("order_id, user_id, kind")
      .in("kind", [RENEWAL_WAITING, WAIT_OVER])
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  const waiting = new Map<string, string | null>();
  for (const { order_id, user_id, kind } of events) {
    if (order_id && kind === RENEWAL_WAITING) waiting.set(order_id, user_id);
  }
  for (const { order_id, kind } of events) if (order_id && kind === WAIT_OVER) waiting.delete(order_id);

  // Ones still waiting are only a few database reads, so they use no slot.
  let started = 0;
  for (const [orderId, userId] of waiting) {
    if (started >= MAINTENANCE_CAPS.waitingRenewals || run.outOfTime()) return;
    await run.attempt(orderId, async () => {
      const { data, error } = await admin
        .from("orders")
        .select("livemode")
        .eq("id", orderId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (data && !ofThisMode(data)) return;
      const result = await createSubscriptionForOrder(admin, { id: orderId });
      if (result === "waiting") return;
      started += 1;
      await insertMembershipEvent(admin, {
        userId,
        kind: WAIT_OVER,
        orderId,
        title: "Monthly has stopped, and the season pass renewal was looked at",
        data: { result },
      });
      if (result === "created") count();
    });
  }
}

/**
 * `deadlineMs` is a wall clock instant (Date.now() based, not `now`), after which
 * no loop starts another row. The next hourly run picks up where this stopped.
 */
export async function runMembershipMaintenance(
  admin: Client,
  now: Date = new Date(),
  deadlineMs: number = Date.now() + 45_000,
): Promise<MembershipMaintenanceResult> {
  const result: MembershipMaintenanceResult = {
    fulfilled: 0,
    codeEmails: 0,
    expiryReminders: 0,
    renewalReminders: 0,
    renewalsFound: 0,
    graceEnded: 0,
    cancelsRetried: 0,
    waitingRenewals: 0,
    partial: false,
  };
  const failures: string[] = [];
  const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
  const outOfTime = () => {
    if (Date.now() < deadlineMs) return false;
    result.partial = true;
    return true;
  };

  const step = async (name: string, work: (run: Run) => Promise<void>) => {
    if (outOfTime()) return;
    const attempt: Run["attempt"] = async (id, job) => {
      try {
        await job();
      } catch (err) {
        console.error(`[membership] ${name} failed`, id, message(err));
        failures.push(`membership ${name} ${id}: ${message(err)}`);
      }
    };
    try {
      await work({ admin, now, outOfTime, attempt });
    } catch (err) {
      console.error(`[membership] ${name} step failed`, message(err));
      failures.push(`membership ${name}: ${message(err)}`);
    }
  };
  type Counter = Exclude<keyof MembershipMaintenanceResult, "partial">;
  const count = (key: Counter) => () => {
    result[key] += 1;
  };
  // Strict: defaults could remind or end on the wrong days, so a bad read skips the step.
  const settings = () => loadMembershipSettingsStrict(admin);

  await step("fulfillment", async (run) =>
    repairFulfillment(run, await settings(), count("fulfilled")),
  );
  await step("review code emails", async (run) => {
    result.codeEmails = await resendMissedPerkCodeEmails(admin, {
      now,
      cap: MAINTENANCE_CAPS.codeEmails,
      outOfTime: run.outOfTime,
    });
  });
  await step("expiry reminders", async (run) =>
    expiryReminders(run, await settings(), count("expiryReminders")),
  );
  await step("renewal reminders", async (run) =>
    renewalReminders(run, await settings(), count("renewalReminders")),
  );
  await step("missed renewals", async (run) =>
    findMissedRenewals(run, await settings(), count("renewalsFound")),
  );
  await step("grace end", async (run) =>
    endGrace(run, await settings(), count("graceEnded")),
  );
  await step("cancel retry", (run) => retryCancels(run, count("cancelsRetried")));
  await step("waiting renewals", (run) => startWaitingRenewals(run, count("waitingRenewals")));

  if (failures.length > 0) throw new Error(failures.join("; ").slice(0, 2000));
  return result;
}
