import "server-only";

/**
 * The Stripe side of a Beacon Plus renewal: the Customer, the Product for each
 * plan and the Subscription.
 *
 * The first payment is an ordinary Checkout payment. The Subscription is created
 * after it with a trial that ends on the renewal date, so Stripe charges nothing
 * until then. A Stripe failure leaves the pending row in place, and the next call
 * finishes it.
 *
 * A row made in test mode is never touched with a live key, nor the reverse:
 * every Stripe call on an existing row or order checks stripeMode first.
 */

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { isMembershipContext, type Order } from "@/lib/commerce/types";
import type { JsonColumn } from "@/lib/json-column";
import { easternSameDayAt } from "@/lib/relays/eastern-time";
import {
  listSubscriptionInvoices,
  retrievePaymentIntent,
  retrieveSubscription,
  secretKey,
  stripeMode,
  stripeRequest,
  type StripeResult,
  type Subscription,
  type SubscriptionInvoice,
} from "@/lib/stripe/client";
import type { MembershipSettings } from "./default-settings";
import { insertMembershipEvent } from "./events";
import { MIN_CHARGE_CENTS, renewalAmount } from "./pricing";
import { seasonAt, seasonWindow } from "./seasons";
import { loadMembershipSettingsStrict } from "./settings";
import { PLAN_RANK, type MembershipPlan } from "./types";

type Client = SupabaseClient<Database>;

export type SubscriptionRow = Database["public"]["Tables"]["membership_subscriptions"]["Row"];

export const CANCEL_REASONS = [
  "customer",
  "admin",
  "payment_failed",
  "upgrade",
  "plan_change",
  "refund",
] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];

export interface Actor {
  actor: "system" | "admin" | "customer";
  actorUserId?: string | null;
}

export type RenewalResult =
  "created" | "existing" | "not-needed" | "no-card" | "past-renewal" | "superseded";

const LIVE = ["pending", "active", "past_due"];

export const STRIPE_PRODUCTS: Record<MembershipPlan, { id: string; name: string }> = {
  monthly: { id: "ffbeacon_beacon_plus_monthly", name: "Beacon Plus Monthly" },
  season: { id: "ffbeacon_beacon_plus_season", name: "Beacon Plus Season Pass" },
  yearly: { id: "ffbeacon_beacon_plus_yearly", name: "Beacon Plus Yearly" },
};

const interval = (plan: MembershipPlan) => (plan === "monthly" ? "month" : "year");

function need<T>(result: StripeResult<T>, what: string): T {
  if (result.ok) return result.data;
  const detail = result.reason === "error" ? result.detail : result.reason;
  throw new Error(`Stripe could not ${what}: ${detail}`);
}

const isMissing = (result: StripeResult<unknown>) =>
  !result.ok && result.reason === "error" && result.detail === "stripe 404";

const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : (value?.id ?? null);

type Livemode = boolean | null | undefined;

const OTHER_MODE = "The renewal belongs to the other Stripe mode.";

function livemodeOfKey(): boolean {
  const key = secretKey();
  if (!key) throw new Error("Stripe is not configured.");
  return !/^(sk|rk)_test/.test(key);
}

export async function ensureStripeCustomer(
  admin: Client,
  userId: string,
  email: string | null,
  livemode: boolean = livemodeOfKey(),
): Promise<string> {
  const stored = async () => {
    const { data, error } = await admin
      .from("stripe_customers")
      .select("stripe_customer_id")
      .eq("user_id", userId)
      .eq("livemode", livemode)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data?.stripe_customer_id ?? null;
  };

  const known = await stored();
  if (known) return known;

  const created = need(
    await stripeRequest<{ id: string }>("/customers", {
      method: "POST",
      // Hashed: Stripe asks for no personal data in these keys.
      idempotencyKey: `customer:${userId}:${createHash("sha256")
        .update(email ?? "")
        .digest("hex")}`,
      body: { email, metadata: { user_id: userId } },
    }),
    "create the customer",
  );
  const { error } = await admin
    .from("stripe_customers")
    .insert({ user_id: userId, livemode, stripe_customer_id: created.id });
  if (error) {
    const winner = error.code === "23505" ? await stored() : null;
    if (winner) return winner;
    throw new Error(error.message);
  }
  return created.id;
}

export async function ensureStripeProduct(plan: MembershipPlan): Promise<string> {
  const { id, name } = STRIPE_PRODUCTS[plan];
  const found = await stripeRequest<{ id: string }>(`/products/${id}`, { method: "GET" });
  if (found.ok) return id;
  if (!isMissing(found)) need(found, "read the product");

  const created = await stripeRequest<{ id: string }>("/products", {
    method: "POST",
    body: { id, name },
  });
  // Refused when another request created it first, so ask again.
  if (!created.ok) {
    need(await stripeRequest(`/products/${id}`, { method: "GET" }), "create the product");
  }
  return id;
}

function priceData(plan: MembershipPlan, product: string, amountCents: number) {
  return {
    currency: "usd",
    product,
    recurring: { interval: interval(plan) },
    unit_amount: amountCents,
  };
}

/** The allow-listed projection kept on the row. */
function projection(sub: Subscription, plan: MembershipPlan, amountCents: number) {
  return {
    subscription_id: sub.id,
    status: sub.status,
    trial_end: sub.trial_end,
    cancel_at_period_end: sub.cancel_at_period_end,
    unit_amount: amountCents,
    interval: interval(plan),
  };
}

/** What a renewal of `plan` costs today, with the coupon when it recurs. */
async function renewalTerms(admin: Client, plan: MembershipPlan, couponId: string | null) {
  const { data: product, error } = await admin
    .from("products")
    .select("id, price_cents, is_active")
    .eq("membership_plan", plan)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!product) throw new Error(`There is no product for the ${plan} plan.`);

  let coupon = null;
  if (couponId) {
    const read = await admin.from("coupons").select("*").eq("id", couponId).maybeSingle();
    if (read.error) throw new Error(read.error.message);
    const row = read.data;
    // A code limited to one product does not follow a change to another plan.
    if (row && row.applies_to === "recurring") {
      if (!row.product_id || row.product_id === product.id) coupon = row;
    }
  }
  const { listCents, amountCents } = renewalAmount({
    listCents: product.price_cents,
    coupon: coupon as Parameters<typeof renewalAmount>[0]["coupon"],
    appliesTo: coupon ? "recurring" : null,
  });
  return {
    onSale: product.is_active !== false,
    listCents,
    // A card cannot be charged a remainder this small, so it is waived.
    amountCents: amountCents < MIN_CHARGE_CENTS ? 0 : amountCents,
    couponId: coupon?.id ?? null,
    couponCode: coupon?.code ?? null,
  };
}

async function updateRow(
  admin: Client,
  id: string,
  values: Database["public"]["Tables"]["membership_subscriptions"]["Update"],
): Promise<void> {
  const { error } = await admin.from("membership_subscriptions").update(values).eq("id", id);
  if (error) throw new Error(error.message);
}

/** The Stripe subscription an order already has, when the row never recorded it. */
async function findAtStripe(customer: string, orderId: string): Promise<Subscription | null> {
  const list = need(
    await stripeRequest<{ data: Subscription[] }>(
      `/subscriptions?customer=${encodeURIComponent(customer)}&status=all&limit=100`,
      { method: "GET" },
    ),
    "list the subscriptions",
  );
  return (
    list.data.find((s) => s.metadata?.origin_order_id === orderId && s.status !== "canceled") ?? null
  );
}

/** `livemode` is the row's: a 404 only means "already gone" when the modes match. */
async function deleteAtStripe(subscriptionId: string, livemode: Livemode): Promise<boolean> {
  if (stripeMode(livemode) === "other") return false;
  const result = await stripeRequest(`/subscriptions/${encodeURIComponent(subscriptionId)}`, {
    method: "DELETE",
  });
  return result.ok || (isMissing(result) && stripeMode(livemode) === "same");
}

/** The renewal invoices of a subscription, newest first. Throws on a failed read. */
export async function cycleInvoices(subscriptionId: string): Promise<SubscriptionInvoice[]> {
  const list = await listSubscriptionInvoices(subscriptionId);
  if (isMissing(list)) return [];
  const { data } = need(list, "list the invoices");
  return (data ?? []).filter((i) => i.billing_reason === "subscription_cycle");
}

/**
 * A renewal invoice the card can still be charged for. Stripe drafts it on the
 * renewal date and charges it about an hour later.
 */
const isUnsettled = (invoice: SubscriptionInvoice) =>
  invoice.status === "draft" || invoice.status === "open";

/**
 * Make sure an ended subscription's renewal invoice is never collected. Stripe
 * stops collecting finalized invoices itself, and does not promise it for a
 * draft. A subscription's draft cannot be deleted, so it is held instead.
 */
async function stopInvoices(subscriptionId: string): Promise<boolean> {
  try {
    let stopped = true;
    for (const invoice of await cycleInvoices(subscriptionId)) {
      if (!isUnsettled(invoice) || invoice.auto_advance === false) continue;
      const path = `/invoices/${encodeURIComponent(invoice.id)}`;
      const result =
        invoice.status === "draft"
          ? await stripeRequest(path, { method: "POST", body: { auto_advance: false } })
          : await stripeRequest(`${path}/void`, { method: "POST" });
      if (!result.ok) stopped = false;
    }
    return stopped;
  } catch (err) {
    console.error("[membership] invoice stop failed", err instanceof Error ? err.message : err);
    return false;
  }
}

/** Leaves a renewal for the hourly run to cancel, with the reason it should record. */
async function noteCancelFailed(
  admin: Client,
  args: {
    userId: string | null;
    subscriptionId: string | null;
    orderId: string | null;
    reason: CancelReason;
  },
): Promise<void> {
  const { reason, ...ids } = args;
  await insertMembershipEvent(admin, {
    ...ids,
    kind: "subscription_cancel_failed",
    title: "A renewal could not be canceled. It is tried again every hour.",
    data: { reason },
  });
}

/**
 * End a renewal at once. A row already canceled may be passed again, to finish
 * at Stripe what an earlier call could not; its date and reason are kept.
 */
export async function cancelSubscriptionNow(
  admin: Client,
  row: SubscriptionRow,
  reason: CancelReason,
  by: Actor = { actor: "system" },
): Promise<boolean> {
  const ended = row.status === "canceled";
  const recorded = ended ? ((row.cancel_reason as CancelReason | null) ?? reason) : reason;
  let invoicesStopped = true;
  try {
    if (stripeMode(row.livemode) === "other") throw new Error(OTHER_MODE);
    let stripeId = row.stripe_subscription_id;
    if (!stripeId && row.stripe_customer_id && row.origin_order_id) {
      stripeId = (await findAtStripe(row.stripe_customer_id, row.origin_order_id))?.id ?? null;
    }
    if (stripeId) {
      // Written before Stripe is asked: its deleted event can arrive before the
      // update below, and reads the reason from the row.
      const before = row.cancel_reason ?? null;
      await updateRow(admin, row.id, { cancel_reason: recorded });
      if (!(await deleteAtStripe(stripeId, row.livemode))) {
        await updateRow(admin, row.id, { cancel_reason: before });
        return false;
      }
      invoicesStopped = await stopInvoices(stripeId);
    }
    await updateRow(admin, row.id, {
      status: "canceled",
      canceled_at: (ended && row.canceled_at) || new Date().toISOString(),
      cancel_reason: recorded,
    });
  } catch (err) {
    console.error("[membership] cancel failed", row.id, err instanceof Error ? err.message : err);
    return false;
  }
  // The hourly retry reads this event as "done" for an earlier failed cancel.
  await insertMembershipEvent(admin, {
    userId: row.user_id,
    kind: "subscription_canceled",
    subscriptionId: row.id,
    orderId: row.origin_order_id,
    title: ended ? "Renewal canceled at Stripe" : "Renewal canceled",
    data: { reason: recorded },
    ...by,
  });
  if (!invoicesStopped) {
    await noteCancelFailed(admin, {
      userId: row.user_id,
      subscriptionId: row.id,
      orderId: row.origin_order_id,
      reason: recorded,
    });
  }
  return true;
}

async function setCancelAtPeriodEnd(
  admin: Client,
  row: SubscriptionRow,
  cancel: boolean,
  by: Actor,
): Promise<boolean> {
  if (!row.stripe_subscription_id || row.status === "canceled") return false;
  if (stripeMode(row.livemode) === "other") {
    console.error("[membership] renewal not changed", row.id, OTHER_MODE);
    return false;
  }
  const result = await stripeRequest<Subscription>(
    `/subscriptions/${encodeURIComponent(row.stripe_subscription_id)}`,
    { method: "POST", body: { cancel_at_period_end: cancel } },
  );
  if (!result.ok) return false;
  await updateRow(admin, row.id, {
    cancel_at_period_end: cancel,
    cancel_requested_at: cancel ? new Date().toISOString() : null,
  });
  await insertMembershipEvent(admin, {
    userId: row.user_id,
    kind: cancel ? "renewal_turned_off" : "renewal_turned_on",
    subscriptionId: row.id,
    title: cancel ? "Renewal turned off" : "Renewal turned back on",
    ...by,
  });
  return true;
}

/** When the subscription's current period ends, in ms, or null when it has none. */
function periodEndMs(sub: Subscription, row: SubscriptionRow): number | null {
  const seconds = sub.items?.data[0]?.current_period_end ?? sub.current_period_end ?? sub.trial_end;
  if (seconds) return seconds * 1000;
  return row.current_period_end ? Date.parse(row.current_period_end) : null;
}

/**
 * The end of access a renewal has paid for that our records do not show yet,
 * because its event has not arrived. Null when nothing is outstanding.
 */
async function unrecordedPaidThrough(
  admin: Client,
  row: SubscriptionRow,
  invoices: SubscriptionInvoice[],
  periodEnd: number,
): Promise<string | null> {
  const paid = invoices.find((i) => i.status === "paid");
  if (!paid) return null;
  const { data, error } = await admin
    .from("orders")
    .select("payment_status")
    .eq("stripe_invoice_id", paid.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data && data.payment_status !== "unpaid") return null;
  if (row.plan !== "season") return new Date(periodEnd).toISOString();
  // A season pass is charged a year at a time and ends with its season.
  const settings = await loadMembershipSettingsStrict(admin);
  const paidAt = new Date((paid.status_transitions?.paid_at ?? paid.created) * 1000);
  return seasonWindow(seasonAt(paidAt, settings).year, settings).endsAt.toISOString();
}

export type CancelRenewalResult =
  | { ok: false }
  | {
      ok: true;
      /** Ended now. False when it stays on, unrenewed, to the end of its period. */
      atOnce: boolean;
      /** The end of access just paid for and not yet recorded here. */
      paidThrough: string | null;
    };

/** A renewal date this close may have its invoice drafted while Stripe is asked. */
const RENEWAL_MARGIN_MS = 60_000;

/**
 * Turn a renewal off so that nothing more is charged. "Cancel at the period end"
 * does not stop an invoice already drafted for the new period, so a renewal
 * whose charge has started, or was declined, ends at once. Paid access is never
 * touched here.
 */
export async function cancelRenewal(
  admin: Client,
  row: SubscriptionRow,
  by: Actor = { actor: "customer" },
): Promise<CancelRenewalResult> {
  if (row.status === "canceled") return { ok: false };
  const now = async (): Promise<CancelRenewalResult> =>
    (await cancelSubscriptionNow(admin, row, by.actor === "admin" ? "admin" : "customer", by))
      ? { ok: true, atOnce: true, paidThrough: null }
      : { ok: false };

  const stripeId = row.stripe_subscription_id;
  // Never set up at Stripe, so there is nothing to set there.
  if (!stripeId) return now();

  let paidThrough: string | null;
  try {
    if (stripeMode(row.livemode) === "other") throw new Error(OTHER_MODE);
    const read = await retrieveSubscription(stripeId);
    if (isMissing(read) && stripeMode(row.livemode) === "same") return now();
    const sub = need(read, "read the subscription");
    const invoices = await cycleInvoices(stripeId);
    const end = periodEndMs(sub, row);
    const running = sub.status === "active" || sub.status === "trialing";
    if (
      !running ||
      end === null ||
      end <= Date.now() + RENEWAL_MARGIN_MS ||
      invoices.some(isUnsettled)
    ) {
      return now();
    }
    paidThrough = await unrecordedPaidThrough(admin, row, invoices, end);
  } catch (err) {
    console.error("[membership] cancel failed", row.id, err instanceof Error ? err.message : err);
    return { ok: false };
  }
  return (await setCancelAtPeriodEnd(admin, row, true, by))
    ? { ok: true, atOnce: false, paidThrough }
    : { ok: false };
}

/** cancelRenewal, for a caller that only needs to know whether it worked. */
export async function cancelSubscriptionAtPeriodEnd(
  admin: Client,
  row: SubscriptionRow,
  by: Actor = { actor: "customer" },
): Promise<boolean> {
  return (await cancelRenewal(admin, row, by)).ok;
}

export function resumeSubscription(
  admin: Client,
  row: SubscriptionRow,
  by: Actor = { actor: "customer" },
): Promise<boolean> {
  return setCancelAtPeriodEnd(admin, row, false, by);
}

/**
 * The charge date of a move to the season pass: the first season start on or
 * after the Eastern calendar day the paid period ends. A year bought during
 * August 1 ends during a later August 1, and that season must not be skipped.
 */
function seasonChargeDate(periodEnd: Date, settings: MembershipSettings): Date {
  const day = easternSameDayAt(periodEnd, 0);
  let year = periodEnd.getUTCFullYear() - 1;
  while (seasonWindow(year, settings).startsAt.getTime() < day) year += 1;
  const { startsAt } = seasonWindow(year, settings);
  // Stripe takes no date in the past, which midnight is once that day has begun.
  return startsAt.getTime() > Date.now() ? startsAt : periodEnd;
}

export type PlanChangeResult =
  | { ok: true }
  | {
      ok: false;
      reason: "not-lower" | "not-active" | "failed";
      /** What to tell the reader when the reason alone does not say it. */
      message?: string;
    };

const RENEWING_NOW = "Your renewal is being processed right now. Try again in about an hour.";
const OFF_SALE = "That plan is not on sale right now.";

/**
 * Move a renewal down to a smaller plan from the next charge. Stripe charges at
 * once when the interval changes, even with no proration, so the next charge date
 * is always sent as a trial end.
 */
export async function changeRenewalPlan(
  admin: Client,
  row: SubscriptionRow,
  newPlan: MembershipPlan,
  by: Actor = { actor: "customer" },
): Promise<PlanChangeResult> {
  const oldPlan = row.plan as MembershipPlan;
  if (PLAN_RANK[newPlan] >= PLAN_RANK[oldPlan]) return { ok: false, reason: "not-lower" };
  const periodEnd = row.current_period_end ? new Date(row.current_period_end) : null;
  if (row.status !== "active" || !row.stripe_subscription_id || !periodEnd) {
    return { ok: false, reason: "not-active" };
  }
  if (periodEnd.getTime() <= Date.now()) {
    return { ok: false, reason: "not-active", message: RENEWING_NOW };
  }

  try {
    if (stripeMode(row.livemode) === "other") throw new Error(OTHER_MODE);
    const nextCharge =
      newPlan === "season"
        ? seasonChargeDate(periodEnd, await loadMembershipSettingsStrict(admin))
        : periodEnd;
    const terms = await renewalTerms(admin, newPlan, row.coupon_id);
    if (!terms.onSale) return { ok: false, reason: "failed", message: OFF_SALE };
    const current = need(
      await retrieveSubscription(row.stripe_subscription_id),
      "read the subscription",
    );
    // The old plan's charge has started, and would be granted as the new plan.
    if ((await cycleInvoices(row.stripe_subscription_id)).some(isUnsettled)) {
      return { ok: false, reason: "failed", message: RENEWING_NOW };
    }
    const itemId = current.items.data[0]?.id;
    if (!itemId) throw new Error("The subscription has no item.");
    const product = await ensureStripeProduct(newPlan);
    const updated = need(
      await stripeRequest<Subscription>(
        `/subscriptions/${encodeURIComponent(row.stripe_subscription_id)}`,
        {
          method: "POST",
          body: {
            items: [{ id: itemId, price_data: priceData(newPlan, product, terms.amountCents) }],
            proration_behavior: "none",
            trial_end: Math.floor(nextCharge.getTime() / 1000),
            metadata: { plan: newPlan },
          },
        },
      ),
      "change the plan",
    );
    await updateRow(admin, row.id, {
      plan: newPlan,
      renewal_list_cents: terms.listCents,
      renewal_amount_cents: terms.amountCents,
      coupon_id: terms.couponId,
      coupon_code: terms.couponCode,
      current_period_end: nextCharge.toISOString(),
      metadata: projection(updated, newPlan, terms.amountCents),
    });
  } catch (err) {
    console.error("[membership] plan change failed", row.id, err instanceof Error ? err.message : err);
    return { ok: false, reason: "failed" };
  }
  await insertMembershipEvent(admin, {
    userId: row.user_id,
    kind: "plan_changed",
    subscriptionId: row.id,
    title: `Renewal changed from ${oldPlan} to ${newPlan}`,
    data: { from: oldPlan, to: newPlan },
    ...by,
  });
  return { ok: true };
}

async function liveRow(admin: Client, userId: string): Promise<SubscriptionRow | null> {
  const { data, error } = await admin
    .from("membership_subscriptions")
    .select("*")
    .eq("user_id", userId)
    .in("status", LIVE)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

async function rowForOrder(admin: Client, orderId: string): Promise<SubscriptionRow | null> {
  const { data, error } = await admin
    .from("membership_subscriptions")
    .select("*")
    .eq("origin_order_id", orderId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

/**
 * Cancel the renewal an earlier purchase left behind, which a newer purchase
 * replaces. False when the live renewal belongs to a later purchase than this one.
 * A failed cancel is left for the hourly run as well as thrown, because an order
 * not paid by card is never run again for its renewal.
 */
export async function replaceEarlierRenewal(
  admin: Client,
  order: Pick<Order, "id" | "user_id" | "paid_at" | "context" | "livemode">,
): Promise<boolean> {
  if (!order.user_id || !isMembershipContext(order.context)) return true;
  const old = await liveRow(admin, order.user_id);
  if (!old || old.origin_order_id === order.id) return true;
  // A test purchase must never end a real renewal, now or in the hourly run.
  if (order.livemode != null && old.livemode != null && order.livemode !== old.livemode) {
    throw new Error(OTHER_MODE);
  }
  if (old.origin_order_id) {
    const { data, error } = await admin
      .from("orders")
      .select("paid_at")
      .eq("id", old.origin_order_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (data?.paid_at && order.paid_at && Date.parse(data.paid_at) > Date.parse(order.paid_at)) {
      return false;
    }
  }
  const reason = order.context.upgradeFromPlan ? "upgrade" : "plan_change";
  if (!(await cancelSubscriptionNow(admin, old, reason))) {
    await noteCancelFailed(admin, {
      userId: old.user_id,
      subscriptionId: old.id,
      orderId: order.id,
      reason,
    });
    throw new Error("The earlier renewal could not be canceled.");
  }
  return true;
}

const SKIPS = {
  renewal_no_card: { result: "no-card", title: "No renewal: the order has no saved card" },
  renewal_date_passed: {
    result: "past-renewal",
    title: "No renewal: the renewal date had passed",
  },
  renewal_superseded: {
    result: "superseded",
    title: "No renewal: a later purchase has its own",
  },
} as const;

/**
 * Record once why an order will never get a renewal, and stop its page and
 * emails promising one. The order comes first, so a failed write is run again.
 */
async function skipRenewal(
  admin: Client,
  order: Order,
  kind: keyof typeof SKIPS,
): Promise<RenewalResult> {
  const row = await rowForOrder(admin, order.id);
  if (row?.status === "pending" && !(await cancelSubscriptionNow(admin, row, "payment_failed"))) {
    await noteCancelFailed(admin, {
      userId: row.user_id,
      subscriptionId: row.id,
      orderId: order.id,
      reason: "payment_failed",
    });
  }
  const context = { ...order.context, autoRenew: false, renewsAt: null, renewalCents: null };
  const { error } = await admin
    .from("orders")
    .update({ context: context as unknown as JsonColumn })
    .eq("id", order.id);
  if (error) throw new Error(error.message);
  await insertMembershipEvent(admin, {
    userId: order.user_id,
    kind,
    orderId: order.id,
    title: SKIPS[kind].title,
  });
  return SKIPS[kind].result;
}

async function earlierSkip(admin: Client, orderId: string): Promise<RenewalResult | null> {
  const { data, error } = await admin
    .from("membership_events")
    .select("kind")
    .eq("order_id", orderId)
    .in("kind", Object.keys(SKIPS))
    .limit(1);
  if (error) throw new Error(error.message);
  const kind = data?.[0]?.kind as keyof typeof SKIPS | undefined;
  return kind ? SKIPS[kind].result : null;
}

/**
 * The renewal for a paid card order, created once. The order is read again here,
 * because the grant writes the real renewal date after the caller read it.
 * Throws on anything a later call can finish.
 */
export async function createSubscriptionForOrder(
  admin: Client,
  given: Pick<Order, "id">,
): Promise<RenewalResult> {
  const read = await admin.from("orders").select("*").eq("id", given.id).maybeSingle();
  if (read.error) throw new Error(read.error.message);
  const order = read.data as unknown as Order | null;
  const context = order?.context;
  if (
    !order?.user_id ||
    !context ||
    !isMembershipContext(context) ||
    order.payment_status !== "paid" ||
    order.payment_method !== "stripe" ||
    !context.autoRenew
  ) {
    return "not-needed";
  }
  // Before the earlier renewal is touched: a test order must not end a real one.
  if (stripeMode(order.livemode) === "other") {
    throw new Error("The order belongs to the other Stripe mode.");
  }
  const userId = order.user_id;

  let row = await rowForOrder(admin, order.id);
  if (row && row.status !== "pending") return "existing";
  // A renewal order already belongs to a subscription.
  if (!row && order.subscription_id) return "existing";

  const skipped = await earlierSkip(admin, order.id);
  if (skipped) return skipped;

  const period = await admin
    .from("membership_periods")
    .select("id, revoked_at")
    .eq("order_id", order.id)
    .maybeSingle();
  if (period.error) throw new Error(period.error.message);
  if (!period.data) throw new Error("The period is not granted yet.");
  if (period.data.revoked_at) return "not-needed";

  // Read first: it fails for an order of the other mode whose mode was not kept.
  let customer: string | null = null;
  let paymentMethod: string | null = null;
  if (order.stripe_payment_intent_id) {
    const intent = need(
      await retrievePaymentIntent(order.stripe_payment_intent_id),
      "read the payment",
    );
    if (intent.status === "succeeded") {
      customer = idOf(intent.customer);
      paymentMethod = idOf(intent.payment_method);
    }
  }
  if (!(await replaceEarlierRenewal(admin, order))) {
    return skipRenewal(admin, order, "renewal_superseded");
  }
  if (!customer || !paymentMethod) return skipRenewal(admin, order, "renewal_no_card");

  const retry = row !== null;
  const found = retry ? await findAtStripe(customer, order.id) : null;
  const renewsAt = context.renewsAt ? Date.parse(context.renewsAt) : NaN;
  if (!found && !(renewsAt > Date.now())) {
    return skipRenewal(admin, order, "renewal_date_passed");
  }

  const plan = context.plan;
  const terms = await renewalTerms(admin, plan, order.coupon_id);
  const livemode = livemodeOfKey();

  if (!row) {
    const inserted = await admin
      .from("membership_subscriptions")
      .insert({
        user_id: userId,
        plan,
        status: "pending",
        origin_order_id: order.id,
        stripe_customer_id: customer,
        livemode,
        current_period_end: context.renewsAt,
        renewal_list_cents: terms.listCents,
        renewal_amount_cents: terms.amountCents,
        coupon_id: terms.couponId,
        coupon_code: terms.couponCode,
      })
      .select("*")
      .single();
    if (inserted.error?.code === "23505") row = await rowForOrder(admin, order.id);
    if (!row) {
      if (inserted.error || !inserted.data) {
        throw new Error(inserted.error?.message ?? "The subscription was not written.");
      }
      row = inserted.data;
    }
    if (row.status !== "pending") return "existing";
  }

  let sub = found;
  if (!sub) {
    const product = await ensureStripeProduct(plan);
    sub = need(
      await stripeRequest<Subscription>("/subscriptions", {
        method: "POST",
        idempotencyKey: `membership-sub:${order.id}:${terms.amountCents}`,
        body: {
          customer,
          default_payment_method: paymentMethod,
          items: [{ price_data: priceData(plan, product, terms.amountCents) }],
          trial_end: Math.floor(renewsAt / 1000),
          proration_behavior: "none",
          metadata: {
            product: "ffbeacon_membership",
            user_id: userId,
            subscription_row_id: row.id,
            plan,
            origin_order_id: order.id,
          },
        },
      }),
      "create the subscription",
    );
  }

  const periodEnd = sub.trial_end
    ? new Date(sub.trial_end * 1000).toISOString()
    : context.renewsAt;
  const stored = await admin
    .from("membership_subscriptions")
    .update({
      status: "active",
      stripe_subscription_id: sub.id,
      stripe_customer_id: customer,
      livemode,
      current_period_end: periodEnd,
      renewal_list_cents: terms.listCents,
      renewal_amount_cents: terms.amountCents,
      coupon_id: terms.couponId,
      coupon_code: terms.couponCode,
      metadata: projection(sub, plan, terms.amountCents),
    })
    .eq("id", row.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (stored.error) throw new Error(stored.error.message);
  if (!stored.data) {
    // Canceled, or finished by another call, while Stripe was answering.
    const latest = await rowForOrder(admin, order.id);
    if (latest?.status === "canceled" && !(await deleteAtStripe(sub.id, livemode))) {
      // Kept on the row, so a charge finds its account and the hourly run can end it.
      const kept = await admin
        .from("membership_subscriptions")
        .update({ stripe_subscription_id: sub.id })
        .eq("id", latest.id);
      if (kept.error) console.error("[membership] id not kept", latest.id, kept.error.message);
      await noteCancelFailed(admin, {
        userId,
        subscriptionId: latest.id,
        orderId: order.id,
        reason: (latest.cancel_reason as CancelReason | null) ?? "customer",
      });
    }
    return "existing";
  }

  for (const write of [
    await admin.from("orders").update({ subscription_id: row.id }).eq("id", order.id),
    await admin
      .from("membership_periods")
      .update({ subscription_id: row.id })
      .eq("order_id", order.id),
  ]) {
    if (write.error) console.error("[membership] link failed", order.id, write.error.message);
  }

  await insertMembershipEvent(admin, {
    userId,
    kind: "subscription_created",
    orderId: order.id,
    subscriptionId: row.id,
    periodId: period.data.id,
    title: "Renewal set up",
    data: { plan, renewsAt: periodEnd, amountCents: terms.amountCents },
  });
  return "created";
}

/**
 * Stop the renewal behind a refunded or charged back order, whether the order
 * started it or was one of its renewals. Never throws.
 */
export async function cancelRenewalForOrder(admin: Client, orderId: string): Promise<void> {
  try {
    const order = await admin
      .from("orders")
      .select("subscription_id")
      .eq("id", orderId)
      .maybeSingle();
    if (order.error) throw new Error(order.error.message);
    let row = await rowForOrder(admin, orderId);
    if (!row && order.data?.subscription_id) {
      const linked = await admin
        .from("membership_subscriptions")
        .select("*")
        .eq("id", order.data.subscription_id)
        .maybeSingle();
      if (linked.error) throw new Error(linked.error.message);
      row = linked.data;
    }
    if (!row || !LIVE.includes(row.status)) return;
    if (!(await cancelSubscriptionNow(admin, row, "refund"))) {
      await noteCancelFailed(admin, {
        userId: row.user_id,
        subscriptionId: row.id,
        orderId,
        reason: "refund",
      });
    }
  } catch (err) {
    console.error("[membership] cancel failed", orderId, err instanceof Error ? err.message : err);
    // The hourly run finds the renewal from the order.
    await noteCancelFailed(admin, { userId: null, subscriptionId: null, orderId, reason: "refund" });
  }
}
