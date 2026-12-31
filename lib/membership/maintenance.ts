import "server-only";

/**
 * The hourly Beacon Plus housekeeping, run by the order-maintenance cron. Fourteen
 * steps over memberships, never leagues. Each is safe to run again, capped per
 * run and oldest first. A row or a step that fails does not stop the next one;
 * the run reports the failures at the end. What decides who has access and who is
 * charged comes first, so a long list of emails cannot take its time.
 *
 *   1. Stop the renewal of an account with an open chargeback, and turn it back on
 *      once the chargeback closes without a loss (chargeback-hold.ts).
 *   2. Finish a paid order that is missing its period, review code or renewal, or
 *      whose last fulfillment failed.
 *   3. Bring a renewal whose date has passed in line with Stripe: record a payment
 *      whose event never arrived, or a decline or an ending.
 *   4. End a declined renewal whose grace days have run out. After step 3, and Stripe
 *      is asked once more, so one that was paid is not ended.
 *   5. Try again to cancel a renewal Stripe could not cancel.
 *   6. Finish taking back a refunded membership.
 *   7. Set up the renewal of a season pass that waited for monthly to stop.
 *   8. Email an included review code whose own email never went out.
 *   9. Try the declined card and membership ended emails that failed again, and the
 *      ones that confirm a change the member made (change-emails.ts).
 *  10. The same for the email that a renewal stopped for a chargeback is back on
 *      (hold-emails.ts).
 *  11. Email the admin again about an alert whose email did not go out
 *      (admin-alerts.ts).
 *  12. Remind a member whose access ends and will not renew
 *      (membership_periods.reminders_sent).
 *  13. Remind a season or yearly member, and one moving to a smaller plan, before
 *      the card is charged (membership_subscriptions.renewal_reminder_sent_for).
 *
 * Orders and subscriptions of the other Stripe mode are left alone (stripeMode):
 * the live site never works on a test purchase, nor a test server on a real one.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { lookupCustomersStrict } from "@/lib/commerce/customers";
import { DEFAULT_COMMERCE_SETTINGS } from "@/lib/commerce/default-settings";
import { CHARGEBACK_NOTE, sendPerkCodeEmail } from "@/lib/commerce/orders";
import { manualMethodWords } from "@/lib/commerce/manual-methods";
import { loadCommerceSettings } from "@/lib/commerce/settings";
import { isMembershipContext, type Order } from "@/lib/commerce/types";
import { redactStripeEvent } from "@/lib/donate/redact";
import {
  buildExpiryReminderEmail,
  buildRenewalReminderEmail,
} from "@/lib/email/membership-reminder-emails";
import type { BuiltEmail } from "@/lib/email/order-emails";
import { sendEmail } from "@/lib/email/send";
import { retrieveSubscription, stripeMode, type SubscriptionInvoice } from "@/lib/stripe/client";
import { graceEndsAt } from "./access";
import {
  CODE_NOT_ISSUED_KIND,
  codeNotIssuedNotice,
  LEFT_RENEWAL_KIND,
  leftRenewalNotice,
  markAlert,
  sendAlert,
  UNRECOGNIZED_KIND,
  unrecognizedRenewalNotice,
} from "./admin-alerts";
import { resendChangeEmail } from "./change-emails";
import { accountsWithHolds, settleChargebackHolds } from "./chargeback-hold";
import { hasOpenChargeback, readCardBlock } from "./open-chargebacks";
import type { MembershipSettings } from "./default-settings";
import {
  cardRefused,
  insertMembershipEvent,
  KEPT_ON_KINDS,
  keptOnAt,
  keptOnSince,
  LOST_CHARGEBACK,
} from "./events";
import { resendHoldEmail, unsentHoldEmails } from "./hold-emails";
import { fulfillMembershipOrder } from "./fulfill";
import { issuePerkCodeForOrder } from "./perk-codes";
import { revokePeriodForOrder } from "./grants";
import { isChangeTemplate, unsentMembershipEmails } from "./notify";
import { accessOutline, coverageEnd, effectiveEnd } from "./periods";
import { resendMissedPerkCodeEmails } from "./perk-email";
import { perkProductSlug } from "./perks";
import { handleRenewalEvent, type RenewalEvent } from "./renewals";
import { scheduledEnd } from "./season-switch";
import { seasonWindow } from "./seasons";
import { loadMembershipSettingsStrict } from "./settings";
import { loadPeriods, toPeriod } from "./store";
import {
  CANCEL_REASONS,
  cancelSubscriptionNow,
  createSubscriptionForOrder,
  cycleInvoices,
  RENEWAL_WAITING,
  type CancelReason,
  type SubscriptionRow,
} from "./stripe";
import {
  PLAN_RANK,
  type MembershipContext,
  type MembershipPeriod,
  type MembershipPlan,
} from "./types";

type Client = SupabaseClient<Database>;
type PeriodRow = Database["public"]["Tables"]["membership_periods"]["Row"];

const DAY_MS = 86_400_000;
const PAGE = 500;
/** Orders or accounts looked at together, so no `.in()` list grows past this. */
const ORDER_PAGE = 100;
const LOOK_BACK_DAYS = 30;
/** A payment this fresh is still being fulfilled by the request that took it. */
const SETTLE_MS = 10 * 60 * 1000;
const HOUR_MS = 3_600_000;
/** Stripe charges about an hour after the renewal date, and then sends the event. */
const MISSED_AFTER_MS = 3 * HOUR_MS;

/** Fulfillment slots kept for orders that have their period and miss something else. */
const FULFILL_RESERVED = 2;
/** Written by grants.ts on a monthly charge inside a season pass: nothing was given. */
const INSIDE_SEASON = "monthly_inside_season";
/** Written by grants.ts on a paid upgrade that waits for a chargeback to close. */
const CREDIT_DISPUTED = "credit_disputed";
/** Longer than any month, and shorter than two. */
const BILLED_MONTH_MS = 40 * DAY_MS;
const LIVE = ["pending", "active", "past_due"];
/** How the handlers in renewals.ts know a subscription is ours. */
const OURS = { product: "ffbeacon_membership" };

export const MAINTENANCE_CAPS = {
  fulfill: 10,
  codeEmails: 20,
  memberEmails: 20,
  expiryReminders: 40,
  renewalReminders: 40,
  missedRenewals: 20,
  graceEnded: 20,
  cancelRetries: 10,
  chargebackHolds: 40,
  refunds: 10,
  waitingRenewals: 20,
  adminAlerts: 20,
  owedCodes: 20,
};

export type MembershipMaintenanceResult = {
  fulfilled: number;
  /** Review code emails tried again. */
  codeEmails: number;
  /** Declined card, membership ended and changed renewal emails tried again. */
  memberEmails: number;
  expiryReminders: number;
  renewalReminders: number;
  /** Renewal payments recorded without their event. */
  renewalsFound: number;
  /** Declined or ended renewals found at Stripe without their event. */
  renewalsCorrected: number;
  graceEnded: number;
  cancelsRetried: number;
  /** Refunded memberships whose access, code or renewal was still on. */
  refundsFinished: number;
  /** Season pass renewals set up after monthly stopped. */
  waitingRenewals: number;
  /** Alerts to the admin that went out on a later try. */
  adminAlerts: number;
  /** Review codes made for orders that were still owed one. */
  codesMade: number;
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

type PaidOrder = Pick<
  Order,
  | "id"
  | "user_id"
  | "context"
  | "payment_method"
  | "subscription_id"
  | "livemode"
  | "dispute_status"
>;

interface Repair {
  orderId: string;
  userId: string | null;
  /** Paid for, and no access at all yet. */
  noPeriod: boolean;
  /** Its last run failed at some step, and none has completed since. */
  failedBefore: boolean;
}

/**
 * Monthly charges inside a season pass that the admin has been emailed about. There
 * is nothing to give them while that pass stands.
 */
async function coveredByPass(
  admin: Client,
  events: { order_id: string | null; kind: string; period_id: string | null; data: unknown }[],
): Promise<Set<string>> {
  const told = events.filter(
    (e) =>
      e.kind === INSIDE_SEASON &&
      (e.data as { adminEmailed?: boolean } | null)?.adminEmailed === true,
  );
  if (told.length === 0) return new Set();
  const { data, error } = await admin
    .from("membership_periods")
    .select("id, revoked_at")
    .in(
      "id",
      told.flatMap((e) => e.period_id ?? []),
    );
  if (error) throw new Error(error.message);
  const standing = new Set((data ?? []).filter((p) => !p.revoked_at).map((p) => p.id));
  return new Set(
    told.flatMap((e) => (e.order_id && e.period_id && standing.has(e.period_id) ? e.order_id : [])),
  );
}

/** Which of a page of paid orders still miss something a rerun can give them. */
async function missingFrom(
  { admin }: Run,
  orders: PaidOrder[],
  sellable: (order: PaidOrder) => boolean,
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
        .select("order_id, kind, created_at, period_id, data")
        .in("order_id", ids)
        .in("kind", [
          "credit_conflict",
          CREDIT_DISPUTED,
          INSIDE_SEASON,
          "code_not_issued",
          "renewal_no_card",
          "renewal_date_passed",
          "renewal_too_far",
          "renewal_card_blocked",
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
    // A credit conflict is with the admin, who may settle it so that a rerun works,
    // and an open chargeback on the credited payment closes one day.
    if (["fulfillment_failed", "credit_conflict", CREDIT_DISPUTED].includes(kind)) {
      unfinished.add(order_id);
    }
    if (kind === "fulfillment_completed") unfinished.delete(order_id);
  }
  const settled = await coveredByPass(admin, events);
  return orders.flatMap((order) => {
    const context = order.context;
    const has = (kind: string) => seen.has(`${order.id}:${kind}`);
    if (!isMembershipContext(context)) return [];
    const period = periods.find((p) => p.order_id === order.id);
    // Access that was ended on purpose gets nothing more.
    if (period?.revoked_at) return [];
    if (!period && settled.has(order.id)) return [];

    // A renewal order has no dates until the last write of its grant.
    const noDates = context.renewal && !!period && context.windowStartsAt === null;
    const noCode =
      context.includedReview !== null &&
      // None is made while the payment is charged back (perk-codes.ts).
      order.dispute_status !== "open" &&
      order.dispute_status !== "lost" &&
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
      !has("renewal_too_far") &&
      !has("renewal_card_blocked") &&
      !has("renewal_superseded") &&
      // The waiting renewals step has it.
      !has(RENEWAL_WAITING);

    const failedBefore = unfinished.has(order.id);
    if (period && !noDates && !noCode && !noRenewal && !failedBefore) return [];
    return [{ orderId: order.id, userId: order.user_id, noPeriod: !period, failedBefore }];
  });
}

const PAID_ORDER_COLUMNS =
  "id, user_id, context, payment_method, subscription_id, livemode, dispute_status" as const;

/**
 * Paid orders that waited for a chargeback on the payment they were credited for,
 * however long ago they were paid: a bank can take months. One that turned into a
 * credit conflict is with the admin and is left to the look-back like any other,
 * unless the admin has not been emailed about it yet.
 */
async function waitingOnChargeback(admin: Client, already: PaidOrder[]): Promise<PaidOrder[]> {
  const events = await readAll((from, to) =>
    admin
      .from("membership_events")
      .select("order_id, kind, data")
      .in("kind", [CREDIT_DISPUTED, "credit_conflict"])
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  const skip = new Set<string | null>([null, ...already.map((o) => o.id)]);
  for (const e of events) {
    const owed = (e.data as { adminEmailed?: boolean } | null)?.adminEmailed === false;
    if (e.kind === "credit_conflict" && !owed) skip.add(e.order_id);
  }
  const ids = [...new Set(events.flatMap((e) => (skip.has(e.order_id) ? [] : (e.order_id ?? []))))];
  const orders: PaidOrder[] = [];
  for (let from = 0; from < ids.length; from += ORDER_PAGE) {
    const { data, error } = await admin
      .from("orders")
      .select(PAID_ORDER_COLUMNS)
      .eq("payment_status", "paid")
      .in("id", ids.slice(from, from + ORDER_PAGE));
    if (error) throw new Error(error.message);
    orders.push(...((data ?? []) as unknown as PaidOrder[]));
  }
  return orders;
}

/**
 * This run's repairs: orders with no access first, and first tries before repeats.
 * The repeats take turns, and a few slots are kept for the orders that do have
 * their period, so no group that keeps failing can hold every slot.
 */
function pickRepairs(missing: Repair[], now: Date): Repair[] {
  const cap = MAINTENANCE_CAPS.fulfill;
  const inTurn = (rows: Repair[], step: number) => [
    ...rows.filter((r) => !r.failedBefore),
    ...rotated(
      rows.filter((r) => r.failedBefore),
      step,
      now,
    ),
  ];
  const urgent = inTurn(
    missing.filter((r) => r.noPeriod),
    cap - FULFILL_RESERVED,
  );
  const rest = inTurn(
    missing.filter((r) => !r.noPeriod),
    FULFILL_RESERVED,
  );
  const first = cap - Math.min(FULFILL_RESERVED, rest.length);
  return [...urgent.slice(0, first), ...rest].slice(0, cap);
}

/** Whether the review an order includes can be given a code today. */
async function reviewsOnSale(
  admin: Client,
  settings: MembershipSettings,
): Promise<(order: Pick<Order, "context">) => boolean> {
  const { data, error } = await admin
    .from("products")
    .select("slug")
    .in("slug", [settings.perks.season, settings.perks.yearly])
    .eq("is_active", true);
  if (error) throw new Error(error.message);
  const onSale = new Set((data ?? []).map((p) => p.slug));
  return (order) =>
    isMembershipContext(order.context) &&
    order.context.includedReview !== null &&
    onSale.has(perkProductSlug(order.context.includedReview, settings));
}

async function repairFulfillment(
  run: Run,
  settings: MembershipSettings,
  count: () => void,
): Promise<void> {
  const { admin, now } = run;
  const sellable = await reviewsOnSale(admin, settings);

  const read = (await readAll((from, to) =>
    admin
      .from("orders")
      .select(PAID_ORDER_COLUMNS)
      .eq("payment_status", "paid")
      .eq("context->>kind", "membership")
      .gte("paid_at", new Date(now.getTime() - LOOK_BACK_DAYS * DAY_MS).toISOString())
      .lte("paid_at", new Date(now.getTime() - SETTLE_MS).toISOString())
      .order("paid_at")
      .order("id")
      .range(from, to),
  )) as unknown as PaidOrder[];
  const paid = [...read, ...(await waitingOnChargeback(admin, read))].filter(ofThisMode);

  const missing: Repair[] = [];
  for (let from = 0; from < paid.length; from += ORDER_PAGE) {
    if (run.outOfTime()) break;
    missing.push(...(await missingFrom(run, paid.slice(from, from + ORDER_PAGE), sellable)));
  }

  for (const { orderId, userId, failedBefore } of pickRepairs(missing, now)) {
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
/* Review codes still owed                                                     */
/* -------------------------------------------------------------------------- */

/** Paid, not disputed, of this mode, with an account: what a code may be made for. */
const mayHaveCode = (order: Order) =>
  order.payment_status === "paid" &&
  order.user_id !== null &&
  order.dispute_status !== "open" &&
  order.dispute_status !== "lost" &&
  ofThisMode(order);

/** An upgrade to a bigger review also switches off the codes it replaces. */
const swapsCodes = ({ context }: Order) =>
  isMembershipContext(context) &&
  context.includedReview === "premium" &&
  context.replacesPeriodIds.length > 0;

/** On an upgrade whose replaced codes are known to be off. */
const CODE_SWAP_DONE = "code_swap_done";

const OWED_COLUMNS = "id, user_id, context, payment_status, dispute_status, livemode" as const;

/** Whether the access an order gave still stands: never given, or ended, is no. */
async function accessStands(admin: Client, orderId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("membership_periods")
    .select("revoked_at")
    .eq("order_id", orderId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return !!data && !data.revoked_at;
}

/**
 * Make the review codes that were missed, however long ago the order was paid,
 * and finish switching off the codes an upgrade replaces. Only the code: an old
 * order's grant and renewal are not run again. The orders themselves are read, so
 * nothing depends on an event having been saved.
 */
async function makeOwedCodes(
  run: Run,
  settings: MembershipSettings,
  count: () => void,
): Promise<void> {
  const { admin, now } = run;
  const orders = (
    (await readAll((from, to) =>
      admin
        .from("orders")
        .select(OWED_COLUMNS)
        .eq("payment_status", "paid")
        .eq("context->>kind", "membership")
        .not("context->>includedReview", "is", null)
        .order("paid_at")
        .order("id")
        .range(from, to),
    )) as unknown as Order[]
  ).filter(mayHaveCode);
  if (orders.length === 0) return;
  const sellable = await reviewsOnSale(admin, settings);

  // Passes credited to an upgrade, which its code stands for even when they run on.
  const credited = new Set(
    orders.filter(swapsCodes).flatMap((o) => (o.context as MembershipContext).replacesPeriodIds),
  );
  const addOn = (order: Order) =>
    ((order.context as MembershipContext).reviewAddOnCents ?? 0) > 0;
  const pages: Order[][] = [];
  for (let from = 0; from < orders.length; from += ORDER_PAGE) {
    pages.push(orders.slice(from, from + ORDER_PAGE));
  }

  const make = (orderId: string) =>
    run.attempt(orderId, async () => {
      // Read again: a refund, a dispute or a removal can be newer than the page.
      const { data, error } = await admin.from("orders").select("*").eq("id", orderId).maybeSingle();
      if (error) throw new Error(error.message);
      const order = data as unknown as Order | null;
      if (!order || !mayHaveCode(order)) return;
      const existing = await admin
        .from("coupons")
        .select("id")
        .eq("source_order_id", orderId)
        .maybeSingle();
      if (existing.error) throw new Error(existing.error.message);
      if (!existing.data && !(await accessStands(admin, orderId))) return;
      const code = await issuePerkCodeForOrder(admin, order, settings, now);
      if (!code) return;
      if (code.created) {
        await sendPerkCodeEmail(admin, orderId, code);
        count();
      }
      if (code.swapError) throw new Error(`The replaced review codes are still on: ${code.swapError}`);
      if (swapsCodes(order) && !code.swapWaiting) {
        await insertMembershipEvent(admin, {
          userId: order.user_id,
          kind: CODE_SWAP_DONE,
          orderId,
          title: "The review codes this upgrade replaced are off",
        });
      }
    });

  // Codes are made page by page, and each hour starts on another page, so a run
  // the deadline cuts short still gets somewhere and every page is reached.
  let tried = 0;
  for (const page of rotated(pages, 1, now)) {
    if (tried >= MAINTENANCE_CAPS.owedCodes || run.outOfTime()) return;
    const ids = page.map((o) => o.id);
    const [codes, periods, swapped] = await Promise.all([
      admin.from("coupons").select("source_order_id").in("source_order_id", ids),
      admin.from("membership_periods").select("id, order_id, revoked_at").in("order_id", ids),
      readAll((a, b) =>
        admin
          .from("membership_events")
          .select("order_id")
          .eq("kind", CODE_SWAP_DONE)
          .in("order_id", ids)
          .order("id")
          .range(a, b),
      ),
    ]);
    if (codes.error) throw new Error(codes.error.message);
    if (periods.error) throw new Error(periods.error.message);
    const coded = new Set((codes.data ?? []).map((c) => c.source_order_id));
    const done = new Set(swapped.map((e) => e.order_id));
    const standing = new Map(
      (periods.data ?? []).flatMap((p) =>
        p.revoked_at || !p.order_id ? [] : [[p.order_id, p.id] as const],
      ),
    );
    const owed = page.filter((order) => {
      if (coded.has(order.id)) return swapsCodes(order) && !done.has(order.id);
      const periodId = standing.get(order.id);
      if (!periodId || (credited.has(periodId) && !addOn(order))) return false;
      return sellable(order);
    });
    for (const { id } of rotated(owed, MAINTENANCE_CAPS.owedCodes, now)) {
      if (tried >= MAINTENANCE_CAPS.owedCodes || run.outOfTime()) return;
      tried += 1;
      await make(id);
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Reminders                                                                   */
/* -------------------------------------------------------------------------- */

type Delivery = "sent" | "failed" | "skipped" | "no-address";

/** Send and record a reminder already claimed. `to` is read before the claim. */
async function deliver(
  admin: Client,
  args: {
    to: string | null;
    userId: string;
    template: "expiry_reminder" | "renewal_reminder";
    email: BuiltEmail;
    periodId?: string;
    subscriptionId?: string;
  },
): Promise<Delivery> {
  const { subject, html, text } = args.email;
  let delivery: Delivery = "no-address";
  let error: string | null = "No email address on the account";
  if (args.to) {
    const sent = await sendEmail({ to: args.to, subject, html, text });
    // Email is not set up on this server. sendEmail logs it, and an event here
    // would be written again every hour.
    if (!sent.ok && sent.skipped) return "skipped";
    delivery = sent.ok ? "sent" : "failed";
    error = sent.ok ? null : sent.error;
  }
  const status = delivery === "sent" ? "sent" : "failed";
  await insertMembershipEvent(admin, {
    userId: args.userId,
    kind: "email_sent",
    periodId: args.periodId,
    subscriptionId: args.subscriptionId,
    title: `Email ${status}: ${subject}`,
    data: { template: args.template, status, error },
  });
  return delivery;
}

/** The member's address. A failed read throws, so it is not taken for "no address". */
async function addressOf(admin: Client, userId: string): Promise<string | null> {
  return (await lookupCustomersStrict(admin, [userId])).get(userId)?.email ?? null;
}

/**
 * Send a claimed reminder, and give the claim back unless it went out. An account
 * with no address keeps its claim, so it is not asked about every hour. True only
 * when the email was sent.
 */
async function sendClaimed(
  send: () => Promise<Delivery>,
  giveBack: () => PromiseLike<{ error: { message: string } | null }>,
): Promise<boolean> {
  let delivery: Delivery = "failed";
  try {
    delivery = await send();
  } finally {
    if (delivery === "failed" || delivery === "skipped") {
      const { error } = await giveBack();
      if (error) console.error("[membership] reminder claim not given back", error.message);
    }
  }
  return delivery === "sent";
}

/** The standing periods of some accounts. At most ORDER_PAGE ids. */
function standingPeriods(admin: Client, userIds: string[]): Promise<PeriodRow[]> {
  return readAll((from, to) =>
    admin
      .from("membership_periods")
      .select("*")
      .in("user_id", userIds)
      .is("revoked_at", null)
      .order("id")
      .range(from, to),
  );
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

  // Two periods can end at the same moment; the account gets one email.
  const done = new Set<string>();
  const waiting: Array<{ row: PeriodRow; key: string }> = [];
  for (const row of ending) {
    const due = dueDay(reminderDays(row, settings), Date.parse(row.ends_at) - now.getTime());
    if (due === null) continue;
    const key = `expiry-${due}`;
    if (row.reminders_sent?.includes(key)) done.add(row.user_id);
    else waiting.push({ row, key });
  }

  let claimed = 0;
  // Most of these will renew. They are dropped a page of accounts at a time, since
  // every season pass ends on the same day.
  for (let from = 0; from < waiting.length; from += ORDER_PAGE) {
    if (claimed >= MAINTENANCE_CAPS.expiryReminders || run.outOfTime()) return;
    const page = waiting.slice(from, from + ORDER_PAGE);
    const { data, error } = await admin
      .from("membership_subscriptions")
      .select("user_id, status, cancel_at_period_end, current_period_end, renewal_held_at")
      .in(
        "user_id",
        page.map(({ row }) => row.user_id),
      )
      .in("status", LIVE);
    if (error) throw new Error(error.message);
    // An account has at most one live renewal.
    const renewals = new Map((data ?? []).map((s) => [s.user_id, s]));
    const ends = page.filter(({ row }) => {
      const renewal = renewals.get(row.user_id);
      return !done.has(row.user_id) && (!renewal || renewal.cancel_at_period_end);
    });
    if (ends.length === 0) continue;
    const periods = (
      await standingPeriods(
        admin,
        ends.map(({ row }) => row.user_id),
      )
    ).map(toPeriod);

    for (const { row, key } of ends) {
      if (claimed >= MAINTENANCE_CAPS.expiryReminders || run.outOfTime()) return;
      if (done.has(row.user_id)) continue;
      const own = periods.filter((p) => p.userId === row.user_id);
      if (!isLastCoverage(row, own, now)) continue;

      await run.attempt(row.id, async () => {
        const renewal = renewals.get(row.user_id);
        // Only an active renewal still ahead can be turned back on.
        const next = renewal?.status === "active" ? renewal.current_period_end : null;
        const canceledRenewal = next && Date.parse(next) > now.getTime() ? next : null;
        const to = await addressOf(admin, row.user_id);
        const disputeOpen = await hasOpenChargeback(admin, row.user_id);
        const { blocked: cardBlocked } = await readCardBlock(admin, row.user_id);
        // Checkout refuses the same plan again while its renewal is still there.
        const canPayByHand = (disputeOpen || cardBlocked) && !renewal && settings.sales.enabled;
        const manualMethods = canPayByHand
          ? manualMethodWords((await loadCommerceSettings(admin)).payments)
          : "";
        const already = row.reminders_sent ?? [];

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

        const sent = await sendClaimed(
          () =>
            deliver(admin, {
              to,
              userId: row.user_id,
              periodId: row.id,
              template: "expiry_reminder",
              email: buildExpiryReminderEmail(row.ends_at, canceledRenewal, {
                held: !!renewal?.renewal_held_at,
                disputeOpen,
                cardBlocked,
                manualMethods,
              }),
            }),
          () => admin.from("membership_periods").update({ reminders_sent: already }).eq("id", row.id),
        );
        if (sent) count();
      });
    }
  }
}

/** The latest standing period this renewal, or the order that began it, paid for. */
function newestPaid(row: SubscriptionRow, periods: PeriodRow[]): PeriodRow | null {
  const linked = periods.filter(
    (p) =>
      p.subscription_id === row.id || (p.order_id !== null && p.order_id === row.origin_order_id),
  );
  if (linked.length === 0) return null;
  return linked.reduce((a, b) => (Date.parse(b.ends_at) > Date.parse(a.ends_at) ? b : a));
}

/**
 * The bigger plan the member still has, when the next charge starts a smaller one.
 * The row holds the new plan from the day it was picked, so only the period says.
 */
function movingDownFrom(row: SubscriptionRow, newest: PeriodRow | null): MembershipPlan | null {
  if (!newest || newest.plan === "comp") return null;
  const from = newest.plan as MembershipPlan;
  return PLAN_RANK[from] > PLAN_RANK[row.plan as MembershipPlan] ? from : null;
}

async function renewalReminders(
  run: Run,
  settings: MembershipSettings,
  count: () => void,
): Promise<void> {
  const { admin, now } = run;
  const horizon = new Date(now.getTime() + settings.reminders.renewalDays * DAY_MS);
  const renewing = (await readAll((from, to) =>
    admin
      .from("membership_subscriptions")
      .select("*")
      .eq("status", "active")
      .eq("cancel_at_period_end", false)
      .gt("current_period_end", now.toISOString())
      .lte("current_period_end", horizon.toISOString())
      .order("current_period_end")
      .order("id")
      .range(from, to),
  )) as SubscriptionRow[];
  const waiting = renewing.filter((row) => {
    const sentFor = row.renewal_reminder_sent_for;
    return (
      ofThisMode(row) &&
      !(sentFor && Date.parse(sentFor) === Date.parse(row.current_period_end as string))
    );
  });

  let claimed = 0;
  for (let from = 0; from < waiting.length; from += ORDER_PAGE) {
    if (claimed >= MAINTENANCE_CAPS.renewalReminders || run.outOfTime()) return;
    const page = waiting.slice(from, from + ORDER_PAGE);
    const periods = await standingPeriods(
      admin,
      page.map((row) => row.user_id),
    );
    for (const row of page) {
      if (claimed >= MAINTENANCE_CAPS.renewalReminders || run.outOfTime()) return;
      const own = periods.filter((p) => p.user_id === row.user_id);
      const newest = newestPaid(row, own);
      const fromPlan = movingDownFrom(row, newest);
      // Monthly gets no notice, unless this is its first charge after a bigger plan.
      if (row.plan === "monthly" && !fromPlan) continue;

      await run.attempt(row.id, async () => {
        const renewsAt = row.current_period_end as string;
        const before = row.renewal_reminder_sent_for;
        const email = buildRenewalReminderEmail({
          plan: row.plan as MembershipPlan,
          renewsAtIso: renewsAt,
          amountCents: row.renewal_amount_cents,
          // Only a season pass is charged after days without access.
          accessEndsIso:
            row.plan === "season" ? accessOutline(own.map(toPeriod), now).endsAt : null,
          scheduledChange: fromPlan && newest ? { fromPlan, accessEndsIso: newest.ends_at } : null,
          now,
        });
        const to = await addressOf(admin, row.user_id);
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

        const sent = await sendClaimed(
          () =>
            deliver(admin, {
              to,
              userId: row.user_id,
              subscriptionId: row.id,
              template: "renewal_reminder",
              email,
            }),
          () =>
            admin
              .from("membership_subscriptions")
              .update({ renewal_reminder_sent_for: before })
              .eq("id", row.id),
        );
        if (sent) count();
      });
    }
  }
}

/** The event Stripe sends when a subscription ends. */
const deletedEvent = (stripeId: string): RenewalEvent => ({
  type: "customer.subscription.deleted",
  data: { object: { id: stripeId, metadata: OURS } },
});

/** Send again a member's email that never went out, if it is still true. */
async function retryMemberEmails(run: Run, count: () => void): Promise<void> {
  const { admin, now } = run;
  const cap = MAINTENANCE_CAPS.memberEmails;
  const unsent = await unsentMembershipEmails(admin, now);
  for (const email of rotated(unsent, cap, now).slice(0, cap)) {
    if (run.outOfTime()) return;
    const { key, template, subscriptionId } = email;
    await run.attempt(key, async () => {
      if (isChangeTemplate(template)) {
        if (await resendChangeEmail(admin, { ...email, template }, now)) count();
        return;
      }
      if (!subscriptionId) return;
      const { data, error } = await admin
        .from("membership_subscriptions")
        .select("*")
        .eq("id", subscriptionId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      const row = data as SubscriptionRow | null;
      if (!row?.stripe_subscription_id || !ofThisMode(row)) return;
      const declined = template === "payment_failed";
      // Paid or ended since, so the email would no longer be true.
      if (row.status !== (declined ? "past_due" : "canceled")) return;

      // The handler that wrote the email builds it again from what is true now,
      // and sends it under the same key.
      const stripeId = row.stripe_subscription_id;
      const { followUp } = await handleRenewalEvent(
        admin,
        declined
          ? {
              type: "invoice.payment_failed",
              data: {
                object: {
                  id: key,
                  parent: { subscription_details: { subscription: stripeId, metadata: OURS } },
                },
              },
            }
          : deletedEvent(stripeId),
        await loadCommerceSettings(admin),
        {},
      );
      if (!followUp) return;
      await followUp();
      count();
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
  const newest = newestPaid(row, periods);
  if (!newest) return null;
  // A season is over months before the next one is charged.
  if (newest.plan === "season" && newest.season_year !== null) {
    return seasonWindow(newest.season_year + 1, settings).startsAt.getTime();
  }
  // Another plan that has moved to the season pass waits for current_period_end.
  return row.plan === "season" ? null : Date.parse(newest.ends_at);
}

/** Hand every paid renewal invoice with no paid order to the webhook's own handler. */
async function recordPaidInvoices(
  admin: Client,
  row: SubscriptionRow,
  invoices: SubscriptionInvoice[],
): Promise<number> {
  const paid = invoices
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

/**
 * A late renewal with no payment to record: another event may have been lost. The
 * renewals.ts handler reads what Stripe says now and records it, an ending
 * included. True when that changed whether the renewal runs.
 */
async function catchUpWithStripe(
  { admin, now }: Run,
  row: SubscriptionRow,
  invoices: SubscriptionInvoice[],
): Promise<boolean> {
  const stripeId = row.stripe_subscription_id as string;
  const read = await retrieveSubscription(stripeId);
  if (!read.ok) throw new Error("Stripe could not read a renewal that is late.");
  const { status, livemode } = read.data;
  // The date of a decline is not known, so its grace days are counted from now.
  const created = Math.floor(now.getTime() / 1000);

  const events: RenewalEvent[] = [];
  const declined = invoices.find((invoice) => invoice.status === "open");
  // First, because "updated" records the decline and sends no email about it.
  if (status === "past_due" && row.status !== "past_due" && declined) {
    events.push({
      type: "invoice.payment_failed",
      created,
      livemode,
      data: { object: declined },
    });
  }
  events.push({
    type: "customer.subscription.updated",
    created,
    livemode,
    data: { object: { id: stripeId, status, metadata: OURS } },
  });
  const settings = await loadCommerceSettings(admin);
  for (const event of events) {
    const handled = await handleRenewalEvent(admin, event, settings, {});
    await handled.followUp?.();
  }

  const after = await admin
    .from("membership_subscriptions")
    .select("status")
    .eq("id", row.id)
    .maybeSingle();
  if (after.error) throw new Error(after.error.message);
  if (!after.data || after.data.status === row.status) return false;
  await insertMembershipEvent(admin, {
    userId: row.user_id,
    kind: "renewal_corrected",
    subscriptionId: row.id,
    title: `A renewal went from ${row.status} to ${after.data.status} without its Stripe event`,
    note: "Check that the Stripe webhook is delivering renewal events.",
    data: { from: row.status, to: after.data.status },
  });
  return true;
}

/**
 * The renewals whose charge for the current month is on record and gave no access,
 * because a season pass covers it. They look late by their last period alone.
 */
async function chargedInsidePass(admin: Client, rows: SubscriptionRow[]): Promise<Set<string>> {
  const monthly = rows.filter((row) => row.plan === "monthly" && row.current_period_end);
  if (monthly.length === 0) return new Set();
  const events = await readAll((from, to) =>
    admin
      .from("membership_events")
      .select("subscription_id, created_at")
      .eq("kind", INSIDE_SEASON)
      .in(
        "subscription_id",
        monthly.map((row) => row.id),
      )
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  return new Set(
    monthly
      .filter((row) => {
        // The charge opened the month that ends then. An older one is another month's.
        const since = Date.parse(row.current_period_end as string) - BILLED_MONTH_MS;
        return events.some(
          (e) => e.subscription_id === row.id && Date.parse(e.created_at) >= since,
        );
      })
      .map((row) => row.id),
  );
}

async function findMissedRenewals(
  run: Run,
  settings: MembershipSettings,
  countPaid: () => void,
  countCorrected: () => void,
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
    const periods = await standingPeriods(
      admin,
      page.map((row) => row.user_id),
    );
    const noNewAccess: SubscriptionRow[] = [];
    for (const row of page) {
      const due = chargeDueAt(row, periods, settings);
      // Stripe's "updated" event moves this on, so it alone would miss a payment.
      if (row.current_period_end && Date.parse(row.current_period_end) < before) late.push(row);
      else if (due !== null && due < before) noNewAccess.push(row);
    }
    const accounted = await chargedInsidePass(admin, noNewAccess);
    late.push(...noNewAccess.filter((row) => !accounted.has(row.id)));
  }

  const cap = MAINTENANCE_CAPS.missedRenewals;
  for (const row of rotated(late, cap, now).slice(0, cap)) {
    if (run.outOfTime()) return;
    await run.attempt(row.id, async () => {
      const invoices = await cycleInvoices(row.stripe_subscription_id as string);
      const found = await recordPaidInvoices(admin, row, invoices);
      for (let i = 0; i < found; i += 1) countPaid();
      if (found === 0 && (await catchUpWithStripe(run, row, invoices))) countCorrected();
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
  countPaid: () => void,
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
      if (row.stripe_subscription_id) {
        // The card may have been charged since, with its event still to come. A read
        // that fails throws, and the renewal waits for the next hour.
        const invoices = await cycleInvoices(row.stripe_subscription_id);
        const found = await recordPaidInvoices(admin, row, invoices);
        for (let i = 0; i < found; i += 1) countPaid();
        if (found > 0) return;
        // The webhook may have recorded that payment since this list was read.
        const latest = await admin
          .from("membership_subscriptions")
          .select("status")
          .eq("id", row.id)
          .maybeSingle();
        if (latest.error) throw new Error(latest.error.message);
        if (latest.data?.status !== "past_due") return;
      }
      if (!(await cancelSubscriptionNow(admin, row, "payment_failed"))) {
        throw new Error("The renewal could not be canceled after its grace days.");
      }
      count();
      if (!row.stripe_subscription_id) return;
      const handled = await handleRenewalEvent(
        admin,
        deletedEvent(row.stripe_subscription_id),
        DEFAULT_COMMERCE_SETTINGS,
        {},
      );
      await handled.followUp?.();
    });
  }
}

interface FailedCancel {
  at: number;
  /**
   * When the stop was asked for. The same as `at`, except for a lost chargeback's that
   * a later run repeated: that is the day of the chargeback.
   */
  askedAt: number;
  reason: CancelReason;
  /**
   * The member's own stop, or a lost chargeback's. Turning the renewal back on later,
   * or paying it with a card added later, takes it back. A refund's or an upgrade's is owed whatever came after.
   */
  undoable: boolean;
}

/** The failed cancels of each subscription, oldest first. */
async function failedCancels(admin: Client): Promise<Map<string, FailedCancel[]>> {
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

  const failed = new Map<string, FailedCancel[]>();
  for (const event of events) {
    const id = event.subscription_id ?? (event.order_id ? byOrder.get(event.order_id) : null);
    if (!id) continue;
    const {
      reason: stored,
      cause,
      chargebackAt,
    } = (event.data ?? {}) as { reason?: unknown; cause?: unknown; chargebackAt?: unknown };
    // Events from before the reason was stored were all written by a refund.
    const reason = CANCEL_REASONS.find((r) => r === stored) ?? "refund";
    const undoable = reason === "customer" || cause === LOST_CHARGEBACK;
    const at = Date.parse(event.created_at);
    const lostAt = typeof chargebackAt === "string" ? Date.parse(chargebackAt) : NaN;
    const askedAt = cause === LOST_CHARGEBACK && Number.isFinite(lostAt) ? lostAt : at;
    failed.set(id, [...(failed.get(id) ?? []), { at, askedAt, reason, undoable }]);
  }
  return failed;
}

/**
 * A live renewal with a failed cancel is canceled again. So is a canceled one
 * whose failure came after it: something of it is still running at Stripe. A live one
 * the member or the admin has kept on since (KEPT_ON_KINDS) is left on, when all that
 * failed was a stop that doing so takes back.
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
    const later = await readAll((a, b) =>
      admin
        .from("membership_events")
        .select("subscription_id, kind, created_at, data")
        .in("kind", ["subscription_canceled", ...KEPT_ON_KINDS])
        .in("subscription_id", page)
        .order("created_at")
        .order("id")
        .range(a, b),
    );
    const doneAt = new Map<string | null, number>();
    const keptAt = new Map<string | null, number>();
    const paidUp = new Set((data ?? []).filter((r) => r.status === "active").map((r) => r.id));
    for (const e of later) {
      if (cardRefused(e) && !paidUp.has(e.subscription_id ?? "")) continue;
      const done = e.kind === "subscription_canceled";
      const latest = done ? doneAt : keptAt;
      const at = done ? Date.parse(e.created_at) : keptOnAt(e);
      latest.set(e.subscription_id, Math.max(at, latest.get(e.subscription_id) ?? -Infinity));
    }

    // Back in the rotated order, which the read does not keep.
    const rows = ((data ?? []) as SubscriptionRow[])
      .filter(ofThisMode)
      .sort((a, b) => page.indexOf(a.id) - page.indexOf(b.id));
    for (const row of rows) {
      const kept = keptAt.get(row.id) ?? -Infinity;
      const owed = (failed.get(row.id) ?? [])
        .filter((f) => row.status === "canceled" || !f.undoable || f.askedAt >= kept)
        .at(-1);
      if (!owed) continue;
      const { at, reason } = owed;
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

/** The webhook does this as each notice arrives. This finishes what it could not. */
async function settleHolds(run: Run): Promise<void> {
  const cap = MAINTENANCE_CAPS.chargebackHolds;
  const accounts = await accountsWithHolds(run.admin);
  for (const userId of rotated(accounts, cap, run.now).slice(0, cap)) {
    if (run.outOfTime()) return;
    await run.attempt(userId, async () => {
      for (const send of await settleChargebackHolds(run.admin, userId)) await send();
    });
  }
}

async function retryHoldEmails(run: Run, count: () => void): Promise<void> {
  const cap = MAINTENANCE_CAPS.memberEmails;
  const unsent = await unsentHoldEmails(run.admin, run.now);
  for (const email of rotated(unsent, cap, run.now).slice(0, cap)) {
    if (run.outOfTime()) return;
    await run.attempt(email.key, async () => {
      if (await resendHoldEmail(run.admin, email)) count();
    });
  }
}

/**
 * Email the admin again about an alert that never went out. One that is no longer
 * true is closed without an email: the order was refunded, its access ended or has
 * its code now, or monthly no longer renews.
 */
async function retryAdminAlerts(run: Run, count: () => void): Promise<void> {
  const { admin, now } = run;
  const owed = await readAll((from, to) =>
    admin
      .from("membership_events")
      .select("id, kind, order_id, data")
      .in("kind", [CODE_NOT_ISSUED_KIND, LEFT_RENEWAL_KIND, UNRECOGNIZED_KIND])
      .eq("data->>adminEmailed", "false")
      // A newer one may still be with the request that wrote it.
      .lte("created_at", new Date(now.getTime() - SETTLE_MS).toISOString())
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  const cap = MAINTENANCE_CAPS.adminAlerts;
  for (const row of rotated(owed, cap, now).slice(0, cap)) {
    if (run.outOfTime()) return;
    await run.attempt(row.id, async () => {
      const event = { id: row.id, data: (row.data ?? {}) as Record<string, unknown> };
      if (row.kind === UNRECOGNIZED_KIND) {
        if (!ofThisMode(event.data as { livemode?: boolean | null })) return;
        const settings = await loadCommerceSettings(admin);
        const notice = unrecognizedRenewalNotice(event.data);
        if (await sendAlert(admin, event, notice, settings)) count();
        return;
      }
      const close = async () => {
        await markAlert(admin, event, null);
      };
      if (!row.order_id) return close();
      const order = await admin
        .from("orders")
        .select("order_number, payment_status, user_id, livemode")
        .eq("id", row.order_id)
        .maybeSingle();
      if (order.error) throw new Error(order.error.message);
      if (order.data && !ofThisMode(order.data)) return;
      if (order.data?.payment_status !== "paid") return close();
      // A deleted account is owed no code and has no renewal.
      if (!order.data.user_id) return close();
      const number = order.data.order_number;
      if (row.kind === CODE_NOT_ISSUED_KIND) {
        const code = await admin
          .from("coupons")
          .select("code")
          .eq("source_order_id", row.order_id)
          .maybeSingle();
        if (code.error) throw new Error(code.error.message);
        if (code.data) return close();
        const period = await admin
          .from("membership_periods")
          .select("revoked_at")
          .eq("order_id", row.order_id)
          .maybeSingle();
        if (period.error) throw new Error(period.error.message);
        // Access that was ended gets no code.
        if (period.data?.revoked_at) return close();
      } else {
        const live = await admin
          .from("membership_subscriptions")
          .select("plan, cancel_at_period_end, renewal_held_at, metadata")
          .eq("user_id", order.data.user_id)
          .in("status", LIVE)
          .maybeSingle();
        if (live.error) throw new Error(live.error.message);
        const monthly = live.data?.plan === "monthly" ? live.data : null;
        // Off, or set to stop. One held for a chargeback may still charge again.
        const stops =
          !!monthly && (monthly.cancel_at_period_end || scheduledEnd(monthly) !== null);
        if (!monthly || (stops && !monthly.renewal_held_at)) return close();
      }
      const notice =
        row.kind === CODE_NOT_ISSUED_KIND
          ? codeNotIssuedNotice(number, String(event.data.slug))
          : leftRenewalNotice(number);
      if (await sendAlert(admin, event, notice)) count();
    });
  }
}

interface RefundedOrder {
  id: string;
  user_id: string | null;
  refunded_at: string | null;
  refund_note: string | null;
  subscription_id: string | null;
  livemode: boolean | null;
}

const REVOKE_COMPLETED = "revoke_completed";

/**
 * Which of a page of refunded orders still have access, a review code or a renewal
 * on (`stillOn`), and which have a failed step that no later run has completed
 * (`failed`). At most ORDER_PAGE orders.
 */
async function refundsLeft(
  admin: Client,
  orders: RefundedOrder[],
): Promise<{ stillOn: Set<string>; failed: Set<string> }> {
  const ids = orders.map((o) => o.id);
  const [periods, codes, started, linked, events] = await Promise.all([
    admin
      .from("membership_periods")
      .select("order_id")
      .in("order_id", ids)
      .is("revoked_at", null),
    admin
      .from("coupons")
      .select("source_order_id")
      .in("source_order_id", ids)
      .eq("is_active", true),
    admin
      .from("membership_subscriptions")
      .select("id, origin_order_id")
      .in("origin_order_id", ids)
      .in("status", LIVE),
    admin
      .from("membership_subscriptions")
      .select("id")
      .in(
        "id",
        orders.flatMap((o) => (o.subscription_id ? [o.subscription_id] : [])),
      )
      .in("status", LIVE),
    readAll((from, to) =>
      admin
        .from("membership_events")
        .select("order_id, kind, data, created_at")
        .in("order_id", ids)
        .in("kind", ["revoke_failed", REVOKE_COMPLETED, "subscription_cancel_failed"])
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
  ]);
  for (const read of [periods, codes, started, linked]) {
    if (read.error) throw new Error(read.error.message);
  }

  const failed = new Set<string>();
  const cancelFailed = new Set<string>();
  const refundedAt = new Map(orders.map((o) => [o.id, Date.parse(o.refunded_at ?? "")]));
  for (const { order_id, kind, data, created_at } of events) {
    if (!order_id) continue;
    if (kind === "revoke_failed") failed.add(order_id);
    else if (kind === REVOKE_COMPLETED) failed.delete(order_id);
    else {
      const { reason, cause } = (data ?? {}) as { reason?: unknown; cause?: unknown };
      // The retry drops the member's own stop once they keep the renewal on, and a lost
      // chargeback's too. One from before this refund is not the refund's own.
      const earlier =
        cause === LOST_CHARGEBACK &&
        Date.parse(created_at) < (refundedAt.get(order_id) ?? -Infinity);
      if (reason !== "customer" && !earlier) cancelFailed.add(order_id);
    }
  }
  const given = new Set([
    ...(periods.data ?? []).map((p) => p.order_id),
    ...(codes.data ?? []).map((c) => c.source_order_id),
  ]);
  const startedLive = new Map((started.data ?? []).map((s) => [s.origin_order_id, s.id]));
  const linkedLive = new Set((linked.data ?? []).map((s) => s.id));
  const stillOn = new Set<string>();
  for (const { id, subscription_id, refund_note, refunded_at } of orders) {
    const renewal =
      startedLive.get(id) ??
      (subscription_id !== null && linkedLive.has(subscription_id) ? subscription_id : null);
    // The cancel retry already has a renewal whose cancel failed.
    let renews = renewal !== null && !cancelFailed.has(id);
    // Turned back on after the chargeback was lost, so it is meant to run.
    if (renews && renewal && refund_note === CHARGEBACK_NOTE && refunded_at) {
      renews = !(await keptOnSince(admin, renewal, refunded_at));
    }
    if (given.has(id) || renews) stillOn.add(id);
  }
  return { stillOn, failed };
}

/**
 * A full refund is written first and the membership is taken back after it, so a
 * run that died or failed in between leaves a refunded member with access and a
 * renewal that charges again. Taking it back is safe to repeat.
 */
async function finishRefunds(run: Run, count: () => void): Promise<void> {
  const { admin, now } = run;
  const refunded = (
    await readAll((from, to) =>
      admin
        .from("orders")
        .select("id, user_id, refunded_at, refund_note, subscription_id, livemode")
        .eq("payment_status", "refunded")
        .eq("context->>kind", "membership")
        .gte("refunded_at", new Date(now.getTime() - LOOK_BACK_DAYS * DAY_MS).toISOString())
        .lte("refunded_at", new Date(now.getTime() - SETTLE_MS).toISOString())
        .order("refunded_at")
        .order("id")
        .range(from, to),
    )
  ).filter(ofThisMode);

  const open: Array<{ order: RefundedOrder; failedBefore: boolean }> = [];
  for (let from = 0; from < refunded.length; from += ORDER_PAGE) {
    if (run.outOfTime()) break;
    const page = refunded.slice(from, from + ORDER_PAGE);
    const { stillOn, failed } = await refundsLeft(admin, page);
    for (const order of page) {
      const failedBefore = failed.has(order.id);
      if (failedBefore || stillOn.has(order.id)) open.push({ order, failedBefore });
    }
  }

  const cap = MAINTENANCE_CAPS.refunds;
  for (const { order, failedBefore } of rotated(open, cap, now).slice(0, cap)) {
    if (run.outOfTime()) return;
    await run.attempt(order.id, async () => {
      const done = await revokePeriodForOrder(
        admin,
        order.id,
        order.refund_note === CHARGEBACK_NOTE ? "dispute" : "refund",
        order.refunded_at as string,
      );
      if (!done || (await refundsLeft(admin, [order])).stillOn.has(order.id)) {
        throw new Error("A refunded membership could not be fully taken back.");
      }
      if (failedBefore) {
        await insertMembershipEvent(admin, {
          userId: order.user_id,
          kind: REVOKE_COMPLETED,
          orderId: order.id,
          title: "The refunded membership is now fully taken back",
        });
      }
      count();
    });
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
    memberEmails: 0,
    expiryReminders: 0,
    renewalReminders: 0,
    renewalsFound: 0,
    renewalsCorrected: 0,
    graceEnded: 0,
    cancelsRetried: 0,
    refundsFinished: 0,
    waitingRenewals: 0,
    adminAlerts: 0,
    codesMade: 0,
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

  // First: a renewal that must not charge has to be stopped before its date.
  await step("chargeback holds", settleHolds);
  await step("fulfillment", async (run) =>
    repairFulfillment(run, await settings(), count("fulfilled")),
  );
  await step("owed review codes", async (run) =>
    makeOwedCodes(run, await settings(), count("codesMade")),
  );
  await step("missed renewals", async (run) =>
    findMissedRenewals(run, await settings(), count("renewalsFound"), count("renewalsCorrected")),
  );
  await step("grace end", async (run) =>
    endGrace(run, await settings(), count("graceEnded"), count("renewalsFound")),
  );
  await step("cancel retry", (run) => retryCancels(run, count("cancelsRetried")));
  await step("refunds", (run) => finishRefunds(run, count("refundsFinished")));
  await step("waiting renewals", (run) => startWaitingRenewals(run, count("waitingRenewals")));
  await step("review code emails", async (run) => {
    result.codeEmails = await resendMissedPerkCodeEmails(admin, {
      now,
      cap: MAINTENANCE_CAPS.codeEmails,
      outOfTime: run.outOfTime,
    });
  });
  await step("member emails", (run) => retryMemberEmails(run, count("memberEmails")));
  await step("hold emails", (run) => retryHoldEmails(run, count("memberEmails")));
  await step("admin alerts", (run) => retryAdminAlerts(run, count("adminAlerts")));
  await step("expiry reminders", async (run) =>
    expiryReminders(run, await settings(), count("expiryReminders")),
  );
  await step("renewal reminders", async (run) =>
    renewalReminders(run, await settings(), count("renewalReminders")),
  );

  if (failures.length > 0) throw new Error(failures.join("; ").slice(0, 2000));
  return result;
}
