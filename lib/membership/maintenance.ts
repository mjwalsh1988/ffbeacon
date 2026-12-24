import "server-only";

/**
 * The hourly Beacon Plus housekeeping, run by the order-maintenance cron. Five
 * steps over memberships, never leagues. Each is safe to run again, capped per
 * run and oldest first. A row or a step that fails does not stop the next one;
 * the run reports the failures at the end.
 *
 *   1. Finish a paid order that is missing its period, review code or renewal.
 *   2. Remind a member whose access ends and will not renew
 *      (membership_periods.reminders_sent).
 *   3. Remind a season or yearly member before the card is charged again
 *      (membership_subscriptions.renewal_reminder_sent_for).
 *   4. End a declined renewal whose grace days have run out.
 *   5. Try again to cancel a renewal Stripe could not cancel.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { DEFAULT_COMMERCE_SETTINGS } from "@/lib/commerce/default-settings";
import { customerEmailFor, sendPerkCodeEmail } from "@/lib/commerce/orders";
import { isMembershipContext, type Order } from "@/lib/commerce/types";
import {
  buildExpiryReminderEmail,
  buildRenewalReminderEmail,
} from "@/lib/email/membership-reminder-emails";
import type { BuiltEmail } from "@/lib/email/order-emails";
import { sendEmail } from "@/lib/email/send";
import { graceEndsAt } from "./access";
import type { MembershipSettings } from "./default-settings";
import { insertMembershipEvent } from "./events";
import { fulfillMembershipOrder } from "./fulfill";
import { coverageEnd, effectiveEnd } from "./periods";
import { perkProductSlug } from "./perks";
import { handleRenewalEvent } from "./renewals";
import { loadMembershipSettingsStrict } from "./settings";
import { loadPeriods } from "./store";
import { cancelSubscriptionNow, type SubscriptionRow } from "./stripe";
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

export const MAINTENANCE_CAPS = {
  fulfill: 10,
  expiryReminders: 40,
  renewalReminders: 40,
  graceEnded: 20,
  cancelRetries: 10,
};

export type MembershipMaintenanceResult = {
  fulfilled: number;
  expiryReminders: number;
  renewalReminders: number;
  graceEnded: number;
  cancelsRetried: number;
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
/* 1. Fulfillment                                                              */
/* -------------------------------------------------------------------------- */

interface Repair {
  orderId: string;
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
        .select("order_id, kind")
        .in("order_id", ids)
        .in("kind", [
          "credit_conflict",
          "code_not_issued",
          "renewal_no_card",
          "renewal_date_passed",
          "renewal_superseded",
          "fulfillment_failed",
        ])
        .order("id")
        .range(from, to),
    ),
  ]);

  const seen = new Set(events.map((e) => `${e.order_id}:${e.kind}`));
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
      !has("renewal_superseded");

    if (period && !noCode && !noRenewal) return [];
    return [{ orderId: order.id, failedBefore: has("fulfillment_failed") }];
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

  const paid = (await readAll((from, to) =>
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

  const missing: Repair[] = [];
  for (let from = 0; from < paid.length; from += ORDER_PAGE) {
    if (run.outOfTime()) break;
    missing.push(...(await missingFrom(run, paid.slice(from, from + ORDER_PAGE), sellable)));
  }
  // Ones that keep failing go last, so they cannot hold every slot.
  missing.sort((a, b) => Number(a.failedBefore) - Number(b.failedBefore));

  for (const { orderId } of missing.slice(0, MAINTENANCE_CAPS.fulfill)) {
    if (run.outOfTime()) return;
    await run.attempt(orderId, async () => {
      const result = await fulfillMembershipOrder(admin, orderId);
      if (!result) return;
      // The receipt has its own retry in the order housekeeping.
      if (result.perkCode?.created) await sendPerkCodeEmail(admin, orderId, result.perkCode);
      if (result.renewal === "superseded") {
        await insertMembershipEvent(admin, {
          userId: null,
          kind: "renewal_superseded",
          orderId,
          title: "No renewal: a later purchase has its own",
        });
      }
      if (result.failed.length === 0) count();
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
      const renewing = await admin
        .from("membership_subscriptions")
        .select("id")
        .eq("user_id", row.user_id)
        .in("status", ["pending", "active", "past_due"])
        .eq("cancel_at_period_end", false)
        .limit(1);
      if (renewing.error) throw new Error(renewing.error.message);
      if (renewing.data?.length) return;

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
        email: buildExpiryReminderEmail(row.ends_at),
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
  for (const row of renewing) {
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

  let tried = 0;
  for (const row of late as SubscriptionRow[]) {
    if (tried >= MAINTENANCE_CAPS.graceEnded || run.outOfTime()) return;
    await run.attempt(row.id, async () => {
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

async function retryCancels(run: Run, count: () => void): Promise<void> {
  const { admin } = run;
  const failed = await readAll((from, to) =>
    admin
      .from("membership_events")
      .select("subscription_id")
      .eq("kind", "subscription_cancel_failed")
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  const ids = [...new Set(failed.flatMap((e) => (e.subscription_id ? [e.subscription_id] : [])))];

  let tried = 0;
  for (let from = 0; from < ids.length; from += ORDER_PAGE) {
    const { data, error } = await admin
      .from("membership_subscriptions")
      .select("*")
      .in("id", ids.slice(from, from + ORDER_PAGE))
      .in("status", ["pending", "active", "past_due"])
      .order("created_at")
      .order("id");
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as SubscriptionRow[]) {
      if (tried >= MAINTENANCE_CAPS.cancelRetries || run.outOfTime()) return;
      tried += 1;
      await run.attempt(row.id, async () => {
        if (!(await cancelSubscriptionNow(admin, row, "refund"))) {
          throw new Error("Stripe still could not cancel the renewal.");
        }
        count();
      });
    }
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
    expiryReminders: 0,
    renewalReminders: 0,
    graceEnded: 0,
    cancelsRetried: 0,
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
  await step("expiry reminders", async (run) =>
    expiryReminders(run, await settings(), count("expiryReminders")),
  );
  await step("renewal reminders", async (run) =>
    renewalReminders(run, await settings(), count("renewalReminders")),
  );
  await step("grace end", async (run) =>
    endGrace(run, await settings(), count("graceEnded")),
  );
  await step("cancel retry", (run) => retryCancels(run, count("cancelsRetried")));

  if (failures.length > 0) throw new Error(failures.join("; ").slice(0, 2000));
  return result;
}
