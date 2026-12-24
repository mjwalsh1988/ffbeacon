import "server-only";

/**
 * The Stripe side of a Beacon Plus renewal: the Customer, the Product for each
 * plan and the Subscription.
 *
 * The first payment is an ordinary Checkout payment. The Subscription is created
 * after it with a trial that ends on the renewal date, so Stripe charges nothing
 * until then. A Stripe failure leaves the pending row in place, and the next call
 * finishes it.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { isMembershipContext, type Order } from "@/lib/commerce/types";
import {
  retrievePaymentIntent,
  retrieveSubscription,
  secretKey,
  stripeRequest,
  type StripeResult,
  type Subscription,
} from "@/lib/stripe/client";
import type { MembershipSettings } from "./default-settings";
import { insertMembershipEvent } from "./events";
import { MIN_CHARGE_CENTS, renewalAmount } from "./pricing";
import { seasonWindow } from "./seasons";
import { loadMembershipSettingsStrict } from "./settings";
import { PLAN_RANK, type MembershipPlan } from "./types";

type Client = SupabaseClient<Database>;

export type SubscriptionRow = Database["public"]["Tables"]["membership_subscriptions"]["Row"];

export type CancelReason =
  | "customer"
  | "admin"
  | "payment_failed"
  | "upgrade"
  | "plan_change"
  | "refund";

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
      idempotencyKey: `customer:${userId}:${email ?? ""}`,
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
    .select("id, price_cents")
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

async function deleteAtStripe(subscriptionId: string): Promise<boolean> {
  const result = await stripeRequest(`/subscriptions/${encodeURIComponent(subscriptionId)}`, {
    method: "DELETE",
  });
  // Missing means already gone.
  return result.ok || isMissing(result);
}

export async function cancelSubscriptionNow(
  admin: Client,
  row: SubscriptionRow,
  reason: CancelReason,
  by: Actor = { actor: "system" },
): Promise<boolean> {
  try {
    let stripeId = row.stripe_subscription_id;
    if (!stripeId && row.stripe_customer_id && row.origin_order_id) {
      stripeId = (await findAtStripe(row.stripe_customer_id, row.origin_order_id))?.id ?? null;
    }
    if (stripeId) {
      // Written before Stripe is asked: its deleted event can arrive before the
      // update below, and reads the reason from the row.
      const before = row.cancel_reason ?? null;
      await updateRow(admin, row.id, { cancel_reason: reason });
      if (!(await deleteAtStripe(stripeId))) {
        await updateRow(admin, row.id, { cancel_reason: before });
        return false;
      }
    }
    await updateRow(admin, row.id, {
      status: "canceled",
      canceled_at: new Date().toISOString(),
      cancel_reason: reason,
    });
  } catch (err) {
    console.error("[membership] cancel failed", row.id, err instanceof Error ? err.message : err);
    return false;
  }
  await insertMembershipEvent(admin, {
    userId: row.user_id,
    kind: "subscription_canceled",
    subscriptionId: row.id,
    orderId: row.origin_order_id,
    title: "Renewal canceled",
    data: { reason },
    ...by,
  });
  return true;
}

async function setCancelAtPeriodEnd(
  admin: Client,
  row: SubscriptionRow,
  cancel: boolean,
  by: Actor,
): Promise<boolean> {
  if (!row.stripe_subscription_id || row.status === "canceled") return false;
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

export function cancelSubscriptionAtPeriodEnd(
  admin: Client,
  row: SubscriptionRow,
  by: Actor = { actor: "customer" },
): Promise<boolean> {
  return setCancelAtPeriodEnd(admin, row, true, by);
}

export function resumeSubscription(
  admin: Client,
  row: SubscriptionRow,
  by: Actor = { actor: "customer" },
): Promise<boolean> {
  return setCancelAtPeriodEnd(admin, row, false, by);
}

/** The first season start on or after `at`. */
function nextSeasonStart(at: Date, settings: MembershipSettings): Date {
  let year = at.getUTCFullYear() - 1;
  while (seasonWindow(year, settings).startsAt < at) year += 1;
  return seasonWindow(year, settings).startsAt;
}

export type PlanChangeResult =
  { ok: true } | { ok: false; reason: "not-lower" | "not-active" | "failed" };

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
  if (periodEnd.getTime() <= Date.now()) return { ok: false, reason: "not-active" };

  try {
    const nextCharge =
      newPlan === "season"
        ? nextSeasonStart(periodEnd, await loadMembershipSettingsStrict(admin))
        : periodEnd;
    const terms = await renewalTerms(admin, newPlan, row.coupon_id);
    const current = need(
      await retrieveSubscription(row.stripe_subscription_id),
      "read the subscription",
    );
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
 */
export async function replaceEarlierRenewal(
  admin: Client,
  order: Pick<Order, "id" | "user_id" | "paid_at" | "context">,
): Promise<boolean> {
  if (!order.user_id || !isMembershipContext(order.context)) return true;
  const old = await liveRow(admin, order.user_id);
  if (!old || old.origin_order_id === order.id) return true;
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
    throw new Error("The earlier renewal could not be canceled.");
  }
  return true;
}

/** Record once why an order will never get a renewal. */
async function skipRenewal(
  admin: Client,
  order: Order,
  kind: "renewal_no_card" | "renewal_date_passed",
): Promise<void> {
  const row = await rowForOrder(admin, order.id);
  if (row && row.status === "pending") {
    await cancelSubscriptionNow(admin, row, "payment_failed");
  }
  await insertMembershipEvent(admin, {
    userId: order.user_id,
    kind,
    orderId: order.id,
    title:
      kind === "renewal_no_card"
        ? "No renewal: the order has no saved card"
        : "No renewal: the renewal date had passed",
  });
}

async function earlierSkip(admin: Client, orderId: string): Promise<RenewalResult | null> {
  const { data, error } = await admin
    .from("membership_events")
    .select("kind")
    .eq("order_id", orderId)
    .in("kind", ["renewal_no_card", "renewal_date_passed"])
    .limit(1);
  if (error) throw new Error(error.message);
  const kind = data?.[0]?.kind;
  if (!kind) return null;
  return kind === "renewal_no_card" ? "no-card" : "past-renewal";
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

  if (!(await replaceEarlierRenewal(admin, order))) return "superseded";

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
  if (!customer || !paymentMethod) {
    await skipRenewal(admin, order, "renewal_no_card");
    return "no-card";
  }

  const retry = row !== null;
  const found = retry ? await findAtStripe(customer, order.id) : null;
  const renewsAt = context.renewsAt ? Date.parse(context.renewsAt) : NaN;
  if (!found && !(renewsAt > Date.now())) {
    await skipRenewal(admin, order, "renewal_date_passed");
    return "past-renewal";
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
    if (latest?.status === "canceled") await deleteAtStripe(sub.id);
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
      await insertMembershipEvent(admin, {
        userId: row.user_id,
        kind: "subscription_cancel_failed",
        orderId,
        subscriptionId: row.id,
        title: "A refunded renewal could not be canceled. Cancel it in Stripe.",
      });
    }
  } catch (err) {
    console.error("[membership] cancel failed", orderId, err instanceof Error ? err.message : err);
  }
}
