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
import { readAccountSuspended } from "@/lib/account-tracking/suspension";
import type { Database } from "@/lib/database.types";
import { isMembershipContext, type Order } from "@/lib/commerce/types";
import { formatEasternLongDate } from "@/lib/datetime";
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
import {
  insertMembershipEvent,
  keptOnSince,
  LOST_CHARGEBACK,
  PAID_WITH_NEW_CARD,
  recordMembershipEvent,
} from "./events";
import { firstChargeTooFar } from "./first-charge";
import {
  readCardBlock,
  readCardHold,
  renewalRefusal,
  renewalRefusalAdmin,
} from "./open-chargebacks";
import { MIN_CHARGE_CENTS, renewalAmount } from "./pricing";
import { scheduledEnd, type MonthlyEnding } from "./season-switch";
import { seasonAt, seasonWindow } from "./seasons";
import { loadMembershipSettingsStrict } from "./settings";
import { PLAN_RANK, type MembershipContext, type MembershipPlan } from "./types";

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
  | "created"
  | "existing"
  | "not-needed"
  | "no-card"
  | "past-renewal"
  | "too-far"
  | "card-blocked"
  | "superseded"
  /** Monthly still runs until the season; the hourly run sets this renewal up after it. */
  | "waiting";

const LIVE = ["pending", "active", "past_due"];

/** The event of a season pass whose renewal waits for monthly to stop. */
export const RENEWAL_WAITING = "renewal_waiting";

/** Written before Stripe is asked for a move down, with the terms it moves from. */
const PLAN_CHANGE_ASKED = "plan_change_asked";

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

/**
 * No answer came back, or one of Stripe's own server faults (5xx), so Stripe may
 * or may not have done what was asked.
 */
const isUnanswered = (result: StripeResult<unknown>) =>
  !result.ok &&
  result.reason === "error" &&
  (result.detail === "request failed" || /^stripe 5\d\d$/.test(result.detail));

const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : (value?.id ?? null);

type Livemode = boolean | null | undefined;

const OTHER_MODE = "The renewal belongs to the other Stripe mode.";

function livemodeOfKey(): boolean {
  const key = secretKey();
  if (!key) throw new Error("Stripe is not configured.");
  return !/^(sk|rk)_test/.test(key);
}

/**
 * Whether a stored customer still exists at Stripe, giving it the account's
 * present email when that changed: Checkout shows Stripe's copy and does not let
 * the buyer edit it. A read or an update that fails is not a reason to stop a
 * purchase, so the stored id is then used as it is.
 */
async function customerStands(customerId: string, email: string | null): Promise<boolean> {
  const path = `/customers/${encodeURIComponent(customerId)}`;
  const read = await stripeRequest<{ deleted?: boolean; email?: string | null }>(path, {
    method: "GET",
  });
  if (isMissing(read) || (read.ok && read.data.deleted)) return false;
  if (read.ok && email && read.data.email?.toLowerCase() !== email.toLowerCase()) {
    await stripeRequest(path, { method: "POST", body: { email } });
  }
  return true;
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
  if (known && (await customerStands(known, email))) return known;

  const created = need(
    await stripeRequest<{ id: string }>("/customers", {
      method: "POST",
      // Hashed: Stripe asks for no personal data in these keys. A replacement names
      // the customer it replaces, or Stripe would answer with that one again.
      idempotencyKey: `customer:${userId}:${createHash("sha256")
        .update(email ?? "")
        .digest("hex")}${known ? `:${known}` : ""}`,
      body: { email, metadata: { user_id: userId } },
    }),
    "create the customer",
  );
  if (known) {
    const replaced = await admin
      .from("stripe_customers")
      .update({ stripe_customer_id: created.id })
      .eq("user_id", userId)
      .eq("livemode", livemode)
      .eq("stripe_customer_id", known)
      .select("stripe_customer_id")
      .maybeSingle();
    if (replaced.error) throw new Error(replaced.error.message);
    // Another request replaced it first.
    return replaced.data ? created.id : ((await stored()) ?? created.id);
  }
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

/**
 * The allow-listed projection kept on the row. `row` is the one it replaces: a day
 * it is set to stop on is ours to keep. Stripe's own cancel_at is not read, because
 * it is also set by a plain "cancel at the period end".
 */
function projection(
  sub: Subscription,
  plan: MembershipPlan,
  amountCents: number,
  row?: Pick<SubscriptionRow, "metadata">,
) {
  const cancelAt = (row?.metadata as { cancel_at?: unknown } | null | undefined)?.cancel_at;
  return {
    ...(typeof cancelAt === "number" ? { cancel_at: cancelAt } : {}),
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

/**
 * What the renewal of an order costs: what its buyer agreed to, whatever the
 * plan's price is by now. The set up can come months after the order, for a season
 * pass that waited for monthly. Only an order that kept no amount asks today's.
 */
async function agreedTerms(admin: Client, order: Order, context: MembershipContext) {
  if (context.renewalCents == null) return renewalTerms(admin, context.plan, order.coupon_id);
  let coupon: { id: string; code: string } | null = null;
  if (order.coupon_id) {
    const read = await admin
      .from("coupons")
      .select("id, code, applies_to")
      .eq("id", order.coupon_id)
      .maybeSingle();
    if (read.error) throw new Error(read.error.message);
    if (read.data?.applies_to === "recurring") coupon = read.data;
  }
  const amountCents = context.renewalCents < MIN_CHARGE_CENTS ? 0 : context.renewalCents;
  return {
    listCents: Math.max(context.listCents, amountCents),
    amountCents,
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

/** "unconfirmed" when Stripe gave no answer, or our own record of it failed. */
type EndResult = "ended" | "refused" | "unconfirmed";

/** "unknown": unconfirmed, and Stripe could not be read to find out. */
type DeleteResult = EndResult | "unknown";

/**
 * `livemode` is the row's: a 404 only means "already gone" when the modes match.
 * With no answer, Stripe is read to find out, and asked again up to `tries` times
 * in all while the subscription is still on.
 */
async function deleteAtStripe(
  subscriptionId: string,
  livemode: Livemode,
  tries = 1,
): Promise<DeleteResult> {
  if (stripeMode(livemode) === "other") return "refused";
  for (let left = tries; left > 0; left -= 1) {
    const result = await stripeRequest(`/subscriptions/${encodeURIComponent(subscriptionId)}`, {
      method: "DELETE",
    });
    if (result.ok || (isMissing(result) && stripeMode(livemode) === "same")) return "ended";
    if (!isUnanswered(result)) return "refused";
    // It may have been done all the same, so Stripe is asked how it stands now.
    const read = await retrieveSubscription(subscriptionId);
    if (isMissing(read) && stripeMode(livemode) === "same") return "ended";
    if (!read.ok) return "unknown";
    if (read.data.status === "canceled") return "ended";
  }
  return "unconfirmed";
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

/** True while a renewal charge is being prepared or tried. Throws on a failed read. */
export async function hasUnsettledInvoice(subscriptionId: string): Promise<boolean> {
  return (await cycleInvoices(subscriptionId)).some(isUnsettled);
}

/**
 * Make sure an ended subscription's renewal invoice is never collected. Stripe
 * stops collecting finalized invoices itself, and does not promise it for a
 * draft. A subscription's draft cannot be deleted, so it is held instead.
 */
export async function stopInvoices(subscriptionId: string): Promise<boolean> {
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

/**
 * Leaves a renewal for the hourly run to cancel, with the reason it should record.
 * `cause` tells apart failures that share a reason. `chargebackAt` is the day a
 * lost chargeback asked for the stop, which a later run may repeat and fail.
 */
export async function noteCancelFailed(
  admin: Client,
  args: {
    userId: string | null;
    subscriptionId: string | null;
    orderId: string | null;
    reason: CancelReason;
    cause?: string;
    chargebackAt?: string;
  },
): Promise<void> {
  const { reason, cause, chargebackAt, ...ids } = args;
  await insertMembershipEvent(admin, {
    ...ids,
    kind: "subscription_cancel_failed",
    title: "A renewal could not be canceled. It is tried again every hour.",
    data: { reason, ...(cause ? { cause } : {}), ...(chargebackAt ? { chargebackAt } : {}) },
  });
}

/**
 * A member or the admin asked for a renewal to end and Stripe cannot say whether
 * it did, so a charge may still be on its way. The hourly run cancels it again,
 * and the owner is emailed.
 */
async function reportUnknownCancel(
  admin: Client,
  row: SubscriptionRow,
  reason: CancelReason,
): Promise<void> {
  await noteCancelFailed(admin, {
    userId: row.user_id,
    subscriptionId: row.id,
    orderId: row.origin_order_id,
    reason,
  });
  // Loaded here: the notice module imports the order module, which imports this one.
  const { notifyMembershipAdmin } = await import("./notify");
  await notifyMembershipAdmin(null, {
    subject: "A renewal cancel could not be confirmed",
    lines: [
      "Stripe did not say whether a Beacon Plus renewal was canceled, and could not be read to check. The member may still be charged.",
      `Stripe subscription: ${row.stripe_subscription_id ?? "not recorded"}. Account: ${row.user_id}.`,
      "The hourly check tries the cancel again. Open the subscription in Stripe to make sure it is canceled and that no invoice is waiting to be charged.",
    ],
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
  return (await endSubscription(admin, row, reason, by)) === "ended";
}

/**
 * Any end but the hold's own takes a chargeback hold off with it: the renewal is over
 * for another reason, so there is nothing left to turn back on.
 */
async function endSubscription(
  admin: Client,
  row: SubscriptionRow,
  reason: CancelReason,
  by: Actor,
): Promise<EndResult> {
  const ended = row.status === "canceled";
  // A person waits for this answer, and no later run tries it again for them.
  const asked = by.actor !== "system";
  let gone = false;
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
      const answer = await deleteAtStripe(stripeId, row.livemode, asked ? 2 : 1);
      // With no answer a system path's reason stays: the deleted event may still be
      // coming, and the hourly run tries again. A person's does not, once Stripe has
      // twice shown the renewal still on, or a later end would be put down to them.
      if (answer === "refused" || (answer === "unconfirmed" && asked)) {
        // Not on a row its deleted event has ended meanwhile, nor over a reason that
        // another path has written since.
        const undone = await admin
          .from("membership_subscriptions")
          .update({ cancel_reason: before })
          .eq("id", row.id)
          .eq("cancel_reason", recorded)
          .neq("status", "canceled");
        if (undone.error) throw new Error(undone.error.message);
      }
      if (answer === "unknown") {
        // A system path is run again and notes its own failure.
        if (by.actor !== "system") await reportUnknownCancel(admin, row, recorded);
        return "unconfirmed";
      }
      if (answer !== "ended") return answer;
      gone = true;
      invoicesStopped = await stopInvoices(stripeId);
    }
    await updateRow(admin, row.id, {
      status: "canceled",
      canceled_at: (ended && row.canceled_at) || new Date().toISOString(),
      cancel_reason: recorded,
      ...(ended ? {} : { renewal_held_at: null }),
    });
  } catch (err) {
    console.error("[membership] cancel failed", row.id, err instanceof Error ? err.message : err);
    return gone ? "unconfirmed" : "refused";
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
  return "ended";
}

/** What the hold reads and writes when it has to end a renewal at once. */
async function endHeldNow(
  admin: Client,
  row: SubscriptionRow,
  by: Actor,
  gone: boolean,
): Promise<CancelRenewalResult> {
  const elsewhere = { ok: true, atOnce: true, paidThrough: null, elsewhere: true } as const;
  const release = async () => {
    if (!row.renewal_held_at) return;
    const { error } = await admin
      .from("membership_subscriptions")
      .update({ renewal_held_at: null })
      .eq("id", row.id)
      .eq("renewal_held_at", row.renewal_held_at);
    if (error) throw new Error(error.message);
  };
  try {
    // The reason is claimed in one step, so another path's is never written over.
    const claimed = await admin
      .from("membership_subscriptions")
      .update({ cancel_reason: "admin" })
      .eq("id", row.id)
      .neq("status", "canceled")
      .is("cancel_reason", null)
      .select("*")
      .maybeSingle();
    if (claimed.error) throw new Error(claimed.error.message);
    let target = claimed.data;
    if (!target) {
      const latest = await admin
        .from("membership_subscriptions")
        .select("*")
        .eq("id", row.id)
        .maybeSingle();
      if (latest.error) throw new Error(latest.error.message);
      if (!latest.data) return { ok: false };
      target = latest.data;
    }
    const others = target.cancel_reason !== null && target.cancel_reason !== "admin";
    if (target.status === "canceled" || (gone && others)) {
      if (others) await release();
      return elsewhere;
    }

    // Stripe may still charge it, whoever else is ending it, so it is ended here.
    let stripeId = target.stripe_subscription_id;
    if (!stripeId && target.stripe_customer_id && target.origin_order_id) {
      if (stripeMode(target.livemode) === "other") throw new Error(OTHER_MODE);
      stripeId = (await findAtStripe(target.stripe_customer_id, target.origin_order_id))?.id ?? null;
    }
    let invoicesStopped = true;
    if (stripeId) {
      const answer = await deleteAtStripe(stripeId, target.livemode);
      if (answer !== "ended") {
        if (answer === "refused" && claimed.data) {
          const undone = await admin
            .from("membership_subscriptions")
            .update({ cancel_reason: null })
            .eq("id", row.id)
            .eq("cancel_reason", "admin");
          if (undone.error) throw new Error(undone.error.message);
        }
        return changeFailed(answer !== "refused");
      }
      invoicesStopped = await stopInvoices(stripeId);
    }
    const reason = (target.cancel_reason as CancelReason | null) ?? "admin";
    const written = await admin
      .from("membership_subscriptions")
      .update({ status: "canceled", canceled_at: new Date().toISOString() })
      .eq("id", row.id)
      .neq("status", "canceled")
      .select("cancel_reason")
      .maybeSingle();
    if (written.error) return changeFailed(true);
    if (written.data) {
      await insertMembershipEvent(admin, {
        userId: row.user_id,
        kind: "subscription_canceled",
        subscriptionId: row.id,
        orderId: row.origin_order_id,
        title: "Renewal canceled",
        data: { reason: written.data.cancel_reason ?? reason },
        ...by,
      });
    }
    if (!invoicesStopped) {
      await noteCancelFailed(admin, {
        userId: row.user_id,
        subscriptionId: row.id,
        orderId: row.origin_order_id,
        reason,
      });
    }
    if (!others) return { ok: true, atOnce: true, paidThrough: null };
    await release();
    return elsewhere;
  } catch (err) {
    console.error("[membership] cancel failed", row.id, err instanceof Error ? err.message : err);
    return changeFailed(true);
  }
}

/**
 * A change that did not succeed. `unconfirmed` is set when it may still have gone
 * through: Stripe gave no answer, or accepted it and our own write failed. Stripe's
 * event then corrects the row. Without it, nothing changed.
 */
export interface ChangeFailed {
  ok: false;
  unconfirmed?: true;
  /** What to tell the reader when there is a reason to give. */
  message?: string;
}

const changeFailed = (unconfirmed: boolean): ChangeFailed =>
  unconfirmed ? { ok: false, unconfirmed: true } : { ok: false };

/** Why nothing may start this account's card charges again now, or null. */
async function heldMessage(admin: Client, row: SubscriptionRow, by: Actor): Promise<string | null> {
  const hold = await readCardHold(admin, row.user_id);
  if (!hold) return null;
  return by.actor === "admin" ? renewalRefusalAdmin(hold) : renewalRefusal(hold);
}

/**
 * Ask Stripe to stop a renewal at its period end. With no answer Stripe is read to
 * find out, and asked once more while the renewal is still on.
 */
async function askToStop(subscriptionId: string): Promise<{ ok: true } | ChangeFailed> {
  for (let tries = 0; tries < 2; tries += 1) {
    const result = await stripeRequest<Subscription>(
      `/subscriptions/${encodeURIComponent(subscriptionId)}`,
      { method: "POST", body: { cancel_at_period_end: true } },
    );
    if (result.ok) return { ok: true };
    if (!isUnanswered(result)) return changeFailed(false);
    const read = await retrieveSubscription(subscriptionId);
    if (read.ok && read.data.cancel_at_period_end) return { ok: true };
    // Unreadable, or over altogether, which Stripe's own event records.
    if (!read.ok || read.data.status === "canceled") return changeFailed(true);
  }
  return changeFailed(true);
}

/**
 * A choice made by the member or the admin ends a hold: from then on the renewal
 * is as they left it, and a reason left by a lost chargeback no longer applies.
 * `hold` is the site's own stop, which chargeback-hold.ts records.
 */
async function setCancelAtPeriodEnd(
  admin: Client,
  row: SubscriptionRow,
  cancel: boolean,
  by: Actor,
  hold = false,
): Promise<{ ok: true } | ChangeFailed> {
  if (!row.stripe_subscription_id || row.status === "canceled") return { ok: false };
  if (stripeMode(row.livemode) === "other") {
    console.error("[membership] renewal not changed", row.id, OTHER_MODE);
    return { ok: false };
  }
  if (cancel && !hold) {
    const stopped = await askToStop(row.stripe_subscription_id);
    if (!stopped.ok) return stopped;
  } else {
    // A hold that got no answer is settled by the hourly run (chargeback-hold.ts).
    const result = await stripeRequest<Subscription>(
      `/subscriptions/${encodeURIComponent(row.stripe_subscription_id)}`,
      { method: "POST", body: { cancel_at_period_end: cancel } },
    );
    if (!result.ok) return changeFailed(isUnanswered(result));
  }
  try {
    await updateRow(admin, row.id, {
      cancel_at_period_end: cancel,
      cancel_requested_at: cancel ? new Date().toISOString() : null,
      ...(hold ? {} : { renewal_held_at: null, cancel_reason: null }),
    });
  } catch (err) {
    console.error("[membership] renewal write failed", row.id, err instanceof Error ? err.message : err);
    return changeFailed(true);
  }
  if (hold) return { ok: true };
  await insertMembershipEvent(admin, {
    userId: row.user_id,
    kind: cancel ? "renewal_turned_off" : "renewal_turned_on",
    subscriptionId: row.id,
    title: cancel ? "Renewal turned off" : "Renewal turned back on",
    ...by,
  });
  return { ok: true };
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
  | ChangeFailed
  | {
      ok: true;
      /** Ended now. False when it stays on, unrenewed, to the end of its period. */
      atOnce: boolean;
      /** The end of access just paid for and not yet recorded here. */
      paidThrough: string | null;
      /** Set for a hold only: another path ended it, for its own reason. */
      elsewhere?: true;
    };

/** A renewal date this close may have its invoice drafted while Stripe is asked. */
const RENEWAL_MARGIN_MS = 60_000;

/**
 * Turn a renewal off so that nothing more is charged. "Cancel at the period end"
 * does not stop an invoice already drafted for the new period, so a renewal
 * whose charge has started, or was declined, ends at once. Paid access is never
 * touched here. `hold` is a stop the site may undo later (chargeback-hold.ts). It
 * leaves alone a renewal that another path, such as an upgrade, is already ending.
 */
export async function cancelRenewal(
  admin: Client,
  row: SubscriptionRow,
  by: Actor = { actor: "customer" },
  hold = false,
): Promise<CancelRenewalResult> {
  if (row.status === "canceled") return { ok: false };
  const now = async (gone = false): Promise<CancelRenewalResult> => {
    if (hold) return endHeldNow(admin, row, by, gone);
    const reason = by.actor === "customer" ? "customer" : "admin";
    const result = await endSubscription(admin, row, reason, by);
    return result === "ended"
      ? { ok: true, atOnce: true, paidThrough: null }
      : changeFailed(result === "unconfirmed");
  };

  const stripeId = row.stripe_subscription_id;
  // Never set up at Stripe, so there is nothing to set there.
  if (!stripeId) return now();
  // Already set to stop at a season start, a date "the period end" would write
  // over. Ending it now stops the charges and leaves the paid access alone. A hold
  // does write over it, and puts the date back when it is lifted.
  if (scheduledEnd(row) && !hold) return now();

  let paidThrough: string | null;
  try {
    if (stripeMode(row.livemode) === "other") throw new Error(OTHER_MODE);
    const read = await retrieveSubscription(stripeId);
    if (isMissing(read) && stripeMode(row.livemode) === "same") return now(true);
    const sub = need(read, "read the subscription");
    if (sub.status === "canceled") return now(true);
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
  const set = await setCancelAtPeriodEnd(admin, row, true, by, hold);
  // Stripe may not take a period end stop beside a set date. The charges must stop.
  if (!set.ok && !set.unconfirmed && scheduledEnd(row)) return now();
  return set.ok ? { ok: true, atOnce: false, paidThrough } : set;
}

/**
 * A renewal the site holds is to stay off for good, because the member or the
 * admin asked. Stripe already has it set to stop, so only the hold is ended.
 * False when the hold was lifted meanwhile, or the write failed.
 */
export async function keepRenewalOff(
  admin: Client,
  row: SubscriptionRow,
  by: Actor,
): Promise<boolean> {
  if (!row.renewal_held_at) return false;
  const { data, error } = await admin
    .from("membership_subscriptions")
    .update({ renewal_held_at: null, cancel_requested_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("renewal_held_at", row.renewal_held_at)
    .eq("cancel_at_period_end", true)
    .select("id")
    .maybeSingle();
  if (error) console.error("[membership] hold not ended", row.id, error.message);
  if (error || !data) return false;
  await insertMembershipEvent(admin, {
    userId: row.user_id,
    kind: "renewal_turned_off",
    subscriptionId: row.id,
    title: "Renewal turned off for good while it was held",
    ...by,
  });
  return true;
}

/**
 * Turn a held renewal back on. "changed" when somebody else settled it while
 * Stripe was asked: a member who asked to stop in that moment stays stopped.
 * After "failed" the hold is still there, and the hourly run tries again. That is
 * also the answer when a day to stop on was saved while Stripe was asked: the next
 * try sends it.
 */
export async function resumeHeldRenewal(
  admin: Client,
  row: SubscriptionRow,
): Promise<"resumed" | "changed" | "failed"> {
  if (!row.stripe_subscription_id || !row.renewal_held_at) return "failed";
  if (stripeMode(row.livemode) === "other") return "failed";
  // Being ended by another path, whose cancel at Stripe is still owed.
  if (row.cancel_reason && row.cancel_reason !== "admin") return "failed";
  const path = `/subscriptions/${encodeURIComponent(row.stripe_subscription_id)}`;
  const stops = scheduledEnd(row);
  const answer = await stripeRequest<Subscription>(path, {
    method: "POST",
    body: stops
      ? { cancel_at: Math.floor(Date.parse(stops) / 1000), proration_behavior: "none" }
      : { cancel_at_period_end: false },
  });
  if (!answer.ok) return "failed";
  const lift = admin
    .from("membership_subscriptions")
    .update({ cancel_at_period_end: false, cancel_requested_at: null, renewal_held_at: null })
    .eq("id", row.id)
    .eq("renewal_held_at", row.renewal_held_at);
  const { data, error } = await (stops ? lift : lift.is("metadata->>cancel_at", null))
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data) {
    // The hold's own reason goes with it, or a later end (a declined card, say)
    // would be recorded as the site's doing.
    const cleared = await admin
      .from("membership_subscriptions")
      .update({ cancel_reason: null })
      .eq("id", row.id)
      .eq("cancel_reason", "admin")
      .neq("status", "canceled");
    if (cleared.error) throw new Error(cleared.error.message);
    return "resumed";
  }

  const latest = await admin
    .from("membership_subscriptions")
    .select("*")
    .eq("id", row.id)
    .maybeSingle();
  if (latest.error) throw new Error(latest.error.message);
  if (latest.data?.renewal_held_at === row.renewal_held_at) return "failed";
  // Another run that lifted the hold leaves no request to stop; a member's does.
  if (latest.data?.cancel_requested_at && latest.data.status !== "canceled") {
    const stopped = await cancelRenewal(admin, latest.data, { actor: "customer" });
    if (!stopped.ok) {
      await noteCancelFailed(admin, {
        userId: row.user_id,
        subscriptionId: row.id,
        orderId: null,
        reason: "customer",
      });
    }
  }
  return "changed";
}

/** cancelRenewal, for a caller that only needs to know whether it worked. */
export async function cancelSubscriptionAtPeriodEnd(
  admin: Client,
  row: SubscriptionRow,
  by: Actor = { actor: "customer" },
): Promise<boolean> {
  return (await cancelRenewal(admin, row, by)).ok;
}

export async function resumeRenewal(
  admin: Client,
  row: SubscriptionRow,
  by: Actor = { actor: "customer" },
): Promise<{ ok: true } | ChangeFailed> {
  // Set to stop for a season pass. It is never restarted, not even once that pass
  // is refunded: the member buys a plan again instead (eligibility.ts).
  if (scheduledEnd(row)) return { ok: false };
  try {
    const message = await heldMessage(admin, row, by);
    if (message) return { ok: false, message };
  } catch (err) {
    console.error("[membership] renewal not resumed", row.id, err instanceof Error ? err.message : err);
    return { ok: false };
  }
  return setCancelAtPeriodEnd(admin, row, false, by);
}

/** resumeRenewal, for a caller that only needs to know whether it worked. */
export async function resumeSubscription(
  admin: Client,
  row: SubscriptionRow,
  by: Actor = { actor: "customer" },
): Promise<boolean> {
  return (await resumeRenewal(admin, row, by)).ok;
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
      /** See ChangeFailed. */
      unconfirmed?: true;
    };

const RENEWING_NOW = "Your renewal is being processed right now. Try again in about an hour.";
const OFF_SALE = "That plan is not on sale right now.";
const RENEWAL_OFF = "This renewal is turned off. Turn it back on first, then change the plan.";
const TOO_FAR =
  "That plan's next charge would be more than two years away, and a card renewal cannot be set that far ahead. Your renewal has not changed.";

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
  try {
    const message = await heldMessage(admin, row, by);
    if (message) return { ok: false, reason: "not-active", message };
  } catch (err) {
    console.error("[membership] plan not changed", row.id, err instanceof Error ? err.message : err);
    return { ok: false, reason: "failed" };
  }
  // Changing it would send a new charge date, and say it renews when it does not.
  if (row.cancel_at_period_end) {
    return { ok: false, reason: "not-active", message: RENEWAL_OFF };
  }
  if (periodEnd.getTime() <= Date.now()) {
    return { ok: false, reason: "not-active", message: RENEWING_NOW };
  }

  // What the renewal was before, so a move down can be undone at the same price.
  const change = {
    from: oldPlan,
    to: newPlan,
    previousAmountCents: row.renewal_amount_cents,
    previousListCents: row.renewal_list_cents,
    previousCouponId: row.coupon_id,
    previousCouponCode: row.coupon_code,
    previousPeriodEnd: row.current_period_end,
  };
  let accepted = false;
  try {
    if (stripeMode(row.livemode) === "other") throw new Error(OTHER_MODE);
    const nextCharge =
      newPlan === "season"
        ? seasonChargeDate(periodEnd, await loadMembershipSettingsStrict(admin))
        : periodEnd;
    // Stripe would refuse the date, and nothing has been asked of it yet.
    if (firstChargeTooFar(nextCharge)) return { ok: false, reason: "failed", message: TOO_FAR };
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
    // Kept first, and nothing is asked of Stripe without it: when the answer or our
    // own write is lost, Stripe's event moves the row and the agreed price is gone.
    const kept = await recordMembershipEvent(admin, {
      userId: row.user_id,
      kind: PLAN_CHANGE_ASKED,
      subscriptionId: row.id,
      title: `A move from ${oldPlan} to ${newPlan} was sent to Stripe`,
      data: change,
      ...by,
    });
    if (!kept) throw new Error("The present terms could not be kept.");
    const result = await stripeRequest<Subscription>(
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
    );
    accepted = result.ok || isUnanswered(result);
    const updated = need(result, "change the plan");
    await updateRow(admin, row.id, {
      plan: newPlan,
      renewal_list_cents: terms.listCents,
      renewal_amount_cents: terms.amountCents,
      coupon_id: terms.couponId,
      coupon_code: terms.couponCode,
      current_period_end: nextCharge.toISOString(),
      metadata: projection(updated, newPlan, terms.amountCents, row),
    });
  } catch (err) {
    console.error("[membership] plan change failed", row.id, err instanceof Error ? err.message : err);
    return { ...changeFailed(accepted), reason: "failed" };
  }
  await insertMembershipEvent(admin, {
    userId: row.user_id,
    kind: "plan_changed",
    subscriptionId: row.id,
    title: `Renewal changed from ${oldPlan} to ${newPlan}`,
    data: change,
    ...by,
  });
  return { ok: true };
}

/** What a renewal goes back to when a scheduled move down is undone. */
export interface KeptRenewal {
  amountCents: number;
  listCents: number;
  couponId: string | null;
  couponCode: string | null;
  chargeAt: Date;
}

/**
 * The price and date the renewal had before the move down, from the events a plan
 * change writes. A move made before those were recorded gets today's terms.
 * Null when only today's terms are left and the plan is off sale.
 * `paidThrough` is the end of the period the member is in, on `keptPlan`.
 */
export async function keptRenewalTerms(
  admin: Client,
  row: SubscriptionRow,
  keptPlan: MembershipPlan,
  paidThrough: string,
): Promise<KeptRenewal | null> {
  const { data, error } = await admin
    .from("membership_events")
    .select("data")
    .eq("subscription_id", row.id)
    .in("kind", ["plan_changed", PLAN_CHANGE_ASKED])
    .order("created_at", { ascending: false })
    .order("id")
    .limit(20);
  if (error) throw new Error(error.message);
  const before = (data ?? [])
    .map((event) => (event.data ?? {}) as Record<string, unknown>)
    .find((change) => change.from === keptPlan);
  const paidEnd = new Date(paidThrough);

  if (
    typeof before?.previousAmountCents === "number" &&
    typeof before.previousListCents === "number" &&
    typeof before.previousPeriodEnd === "string"
  ) {
    return {
      amountCents: before.previousAmountCents,
      listCents: before.previousListCents,
      couponId: typeof before.previousCouponId === "string" ? before.previousCouponId : null,
      couponCode: typeof before.previousCouponCode === "string" ? before.previousCouponCode : null,
      // Never charged before the time already paid for has run out.
      chargeAt: new Date(Math.max(Date.parse(before.previousPeriodEnd), paidEnd.getTime())),
    };
  }

  const terms = await renewalTerms(admin, keptPlan, row.coupon_id);
  if (!terms.onSale) return null;
  return {
    amountCents: terms.amountCents,
    listCents: terms.listCents,
    couponId: terms.couponId,
    couponCode: terms.couponCode,
    chargeAt:
      keptPlan === "season"
        ? seasonChargeDate(paidEnd, await loadMembershipSettingsStrict(admin))
        : paidEnd,
  };
}

export type KeepPlanResult =
  | { ok: true; amountCents: number; chargeAt: string }
  | (ChangeFailed & { message?: string });

/**
 * Undo a scheduled move down. Nothing is charged: the next charge date is sent as
 * a trial end, with no proration. The caller proves from the member's periods
 * that `keptPlan` is the plan paid for now.
 */
export async function restoreRenewalPlan(
  admin: Client,
  row: SubscriptionRow,
  keptPlan: MembershipPlan,
  paidThrough: string,
  by: Actor = { actor: "customer" },
): Promise<KeepPlanResult> {
  const fromPlan = row.plan as MembershipPlan;
  if (PLAN_RANK[keptPlan] <= PLAN_RANK[fromPlan]) return { ok: false };
  // Set to stop for a season pass. A bigger plan with that stop date inside its
  // period would be charged in part at once.
  const stops = scheduledEnd(row);
  if (stops) {
    return {
      ok: false,
      message: `Your monthly renewal is set to stop on ${formatEasternLongDate(stops)}, so this plan change cannot be undone.`,
    };
  }
  try {
    const message = await heldMessage(admin, row, by);
    if (message) return { ok: false, message };
  } catch (err) {
    console.error("[membership] plan not kept", row.id, err instanceof Error ? err.message : err);
    return { ok: false };
  }
  if (row.status !== "active" || !row.stripe_subscription_id || row.cancel_at_period_end) {
    return { ok: false };
  }
  if (!row.current_period_end || Date.parse(row.current_period_end) <= Date.now()) {
    return { ok: false, message: RENEWING_NOW };
  }

  let kept: KeptRenewal;
  let accepted = false;
  try {
    if (stripeMode(row.livemode) === "other") throw new Error(OTHER_MODE);
    const found = await keptRenewalTerms(admin, row, keptPlan, paidThrough);
    if (!found) return { ok: false, message: OFF_SALE };
    kept = found;
    if (kept.chargeAt.getTime() <= Date.now()) return { ok: false, message: RENEWING_NOW };
    const current = need(
      await retrieveSubscription(row.stripe_subscription_id),
      "read the subscription",
    );
    if ((await cycleInvoices(row.stripe_subscription_id)).some(isUnsettled)) {
      return { ok: false, message: RENEWING_NOW };
    }
    const itemId = current.items.data[0]?.id;
    if (!itemId) throw new Error("The subscription has no item.");
    const product = await ensureStripeProduct(keptPlan);
    const result = await stripeRequest<Subscription>(
      `/subscriptions/${encodeURIComponent(row.stripe_subscription_id)}`,
      {
        method: "POST",
        body: {
          items: [{ id: itemId, price_data: priceData(keptPlan, product, kept.amountCents) }],
          proration_behavior: "none",
          trial_end: Math.floor(kept.chargeAt.getTime() / 1000),
          metadata: { plan: keptPlan },
        },
      },
    );
    accepted = result.ok || isUnanswered(result);
    const updated = need(result, "keep the plan");
    await updateRow(admin, row.id, {
      plan: keptPlan,
      renewal_list_cents: kept.listCents,
      renewal_amount_cents: kept.amountCents,
      coupon_id: kept.couponId,
      coupon_code: kept.couponCode,
      current_period_end: kept.chargeAt.toISOString(),
      metadata: projection(updated, keptPlan, kept.amountCents, row),
    });
  } catch (err) {
    console.error("[membership] keep plan failed", row.id, err instanceof Error ? err.message : err);
    return changeFailed(accepted);
  }
  await insertMembershipEvent(admin, {
    userId: row.user_id,
    kind: "plan_changed",
    subscriptionId: row.id,
    title: `Kept ${keptPlan}. The move to ${fromPlan} was undone`,
    data: { from: fromPlan, to: keptPlan, undo: true },
    ...by,
  });
  return { ok: true, amountCents: kept.amountCents, chargeAt: kept.chargeAt.toISOString() };
}

/** The account's Stripe customer in the mode of the key in use, or null. */
export async function storedStripeCustomer(admin: Client, userId: string): Promise<string | null> {
  const { data, error } = await admin
    .from("stripe_customers")
    .select("stripe_customer_id")
    .eq("user_id", userId)
    .eq("livemode", livemodeOfKey())
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.stripe_customer_id ?? null;
}

/**
 * Stripe's hosted page for adding a card, and nothing else from the portal.
 * `returnUrl` is its back link; `doneUrl` is where it lands once a card is saved.
 */
export function createCardUpdateSession(
  customerId: string,
  returnUrl: string,
  doneUrl: string,
): Promise<StripeResult<{ url: string }>> {
  return stripeRequest<{ url: string }>("/billing_portal/sessions", {
    method: "POST",
    body: {
      customer: customerId,
      return_url: returnUrl,
      flow_data: {
        type: "payment_method_update",
        after_completion: { type: "redirect", redirect: { return_url: doneUrl } },
      },
    },
  });
}

/** A card older than this was not just added on the hosted page. */
const NEW_CARD_WINDOW_MS = 86_400_000;

type Card = { id: string; created: number };

/** The customer's default card, or null when none is set. */
async function defaultCard(customerId: string): Promise<StripeResult<Card | null>> {
  const read = await stripeRequest<{
    invoice_settings?: { default_payment_method?: Card | null } | null;
  }>(
    `/customers/${encodeURIComponent(customerId)}?expand%5B%5D=invoice_settings.default_payment_method`,
    { method: "GET" },
  );
  return read.ok
    ? { ok: true, data: read.data.invoice_settings?.default_payment_method ?? null }
    : read;
}

/** A subscription with the card it names read in full. */
function readWithCard(
  subscriptionId: string,
): Promise<StripeResult<{ customer?: string; default_payment_method?: Card | null }>> {
  return stripeRequest(
    `/subscriptions/${encodeURIComponent(subscriptionId)}?expand%5B%5D=default_payment_method`,
    { method: "GET" },
  );
}

const setCard = (subscriptionId: string, cardId: string) =>
  stripeRequest(`/subscriptions/${encodeURIComponent(subscriptionId)}`, {
    method: "POST",
    body: { default_payment_method: cardId },
  });

/**
 * What became of charging a declined renewal to a new card. "processing": Stripe
 * took the payment and the bank has not settled it. "none": nothing was waiting
 * to be paid. "held": a chargeback keeps card charges off. "untried": we could
 * not ask, or Stripe refused the request in a way that asking again cannot change.
 * "unconfirmed": we do not know the result, and asking again can tell.
 * `stopAsked`: not tried, because the renewal was asked to stop after the card was added.
 */
export type RenewalPayment =
  | { outcome: "paid" | "processing" | "none" | "untried" | "unconfirmed" }
  | { outcome: "none"; stopAsked: true }
  /** `lost`: a lost chargeback, which does not stop Stripe's own retries. */
  | { outcome: "held"; lost?: true }
  | { outcome: "declined"; payUrl: string | null };

/**
 * Whether saving a new card charges this declined renewal. Not one the site holds
 * for a chargeback, nor one the member or admin turned off. A lost chargeback is
 * read separately (readCardHold).
 */
export const newCardCharges = (
  row: Pick<SubscriptionRow, "renewal_held_at" | "cancel_at_period_end" | "metadata">,
): boolean => !row.renewal_held_at && !(row.cancel_at_period_end && !scheduledEnd(row as SubscriptionRow));

/** How long to wait before the one more try after Stripe says a key is in use. */
const KEY_IN_USE_WAIT_MS = 1000;

/** The HTTP status of a refused request, or null when Stripe gave no answer. */
const refusedStatus = (result: StripeResult<unknown>): number | null =>
  !result.ok && result.reason === "error" && result.detail.startsWith("stripe ")
    ? Number(result.detail.slice("stripe ".length))
    : null;

/**
 * Ask Stripe to charge the open renewal invoice of a declined renewal to this
 * card now, so the member does not wait for Stripe's next retry, which can fall
 * after the grace days. The idempotency key is one per invoice and card, because
 * the page return and the customer.updated event can both arrive for one card.
 * Throws when a read fails, before anything was charged.
 */
async function payDeclinedRenewal(
  admin: Client,
  row: SubscriptionRow,
  cardId: string,
): Promise<RenewalPayment> {
  if (row.status !== "past_due" || !row.stripe_subscription_id) return { outcome: "none" };
  if (row.renewal_held_at) return { outcome: "held" };
  // Turned off by the member or the admin: a new card must not charge them.
  if (!newCardCharges(row)) return { outcome: "none" };
  const invoices = await cycleInvoices(row.stripe_subscription_id);
  const invoice = invoices.find((i) => i.status === "open");
  // The event, or Stripe's own retry, can have paid it before this read while our
  // row still says past due.
  if (!invoice && invoices[0]?.status === "paid") return { outcome: "paid" };
  const hold = await readCardHold(admin, row.user_id);
  if (hold) return hold === "lost" ? { outcome: "held", lost: true } : { outcome: "held" };
  if (!invoice) return { outcome: "none" };
  const path = `/invoices/${encodeURIComponent(invoice.id)}`;
  const pay = () =>
    stripeRequest<SubscriptionInvoice>(`${path}/pay`, {
      method: "POST",
      idempotencyKey: `renewal-pay:${invoice.id}:${cardId}`,
      body: { payment_method: cardId },
    });
  let result = await pay();
  // 409: the other path is paying with this key right now.
  if (refusedStatus(result) === 409) {
    await new Promise((resolve) => setTimeout(resolve, KEY_IN_USE_WAIT_MS));
    result = await pay();
  }
  if (result.ok && result.data.status === "paid") return { outcome: "paid" };
  // Stripe refuses to pay a paid invoice, which its own retry may have done.
  const after = await stripeRequest<SubscriptionInvoice>(path, { method: "GET" });
  if (after.ok && after.data.status === "paid") return { outcome: "paid" };
  // A bank payment answers with the invoice still open while it settles.
  if (result.ok) return { outcome: result.data.status === "open" ? "processing" : "none" };
  if (result.reason !== "error") return { outcome: "untried" };
  const status = refusedStatus(result);
  // 402 is the card's own refusal, a bank's request to confirm included.
  if (status === 402) {
    const url = (after.ok ? after.data.hosted_invoice_url : null) ?? invoice.hosted_invoice_url;
    return { outcome: "declined", payUrl: url?.startsWith("https://") ? url : null };
  }
  // A refusal whose invoice cannot be read may be for one a retry just paid.
  if (!after.ok || status === null || status === 409 || status === 429 || status >= 500) {
    return { outcome: "unconfirmed" };
  }
  console.error("[membership] renewal payment refused", row.id, invoice.id, status);
  return { outcome: "untried" };
}

/**
 * Whether the member or the admin asked for this renewal to end after the card was
 * added, and Stripe could not confirm it. The hourly run is about to end it, so the card
 * must not be charged first. A member's own stop is taken back by keeping the renewal on
 * later, as in that run. Throws on a failed read.
 */
async function stoppedSinceCard(
  admin: Client,
  row: SubscriptionRow,
  card: Card,
): Promise<boolean> {
  const { data, error } = await admin
    .from("membership_events")
    .select("created_at, data")
    .eq("kind", "subscription_cancel_failed")
    .eq("subscription_id", row.id)
    .in("data->>reason", ["customer", "admin"])
    .order("created_at", { ascending: false })
    .order("id")
    .limit(100);
  if (error) throw new Error(error.message);
  const stops = (data ?? []).filter((e) => Date.parse(e.created_at) >= card.created * 1000);
  if (stops.length === 0) return false;
  const byAdmin = stops.some((e) => (e.data as { reason?: unknown } | null)?.reason === "admin");
  return byAdmin || !(await keptOnSince(admin, row.id, stops[0].created_at));
}

/**
 * Charge a declined renewal to a card the member added, and write down that it was
 * tried, so that the hourly retry of a stop the member asked for before adding the card
 * does not end what they paid for. Nothing is charged after a stop asked for since.
 */
async function payWithNewCard(
  admin: Client,
  row: SubscriptionRow,
  card: Card,
): Promise<RenewalPayment> {
  if (row.status === "past_due" && (await stoppedSinceCard(admin, row, card))) {
    return { outcome: "none", stopAsked: true };
  }
  const payment = await payDeclinedRenewal(admin, row, card.id);
  if (["paid", "processing", "unconfirmed", "declined"].includes(payment.outcome)) {
    await insertMembershipEvent(admin, {
      userId: row.user_id,
      kind: PAID_WITH_NEW_CARD,
      subscriptionId: row.id,
      title: "The member added a new card and the overdue renewal was sent to it",
      data: { outcome: payment.outcome, cardAddedAt: new Date(card.created * 1000).toISOString() },
      actor: "customer",
      actorUserId: row.user_id,
    });
  }
  return payment;
}

/**
 * Point the renewal at the card just added, and charge a declined renewal to it.
 * Stripe's page saves it as the customer's default, but the renewal names its own
 * card, which wins. The caller refuses a suspended account.
 */
export async function applyNewCard(
  admin: Client,
  row: SubscriptionRow,
  customerId: string,
): Promise<
  { card: "applied"; payment: RenewalPayment } | { card: "none" } | { card: "failed" }
> {
  if (!row.stripe_subscription_id || stripeMode(row.livemode) === "other") return { card: "failed" };
  const read = await defaultCard(customerId);
  if (!read.ok) return { card: "failed" };
  const card = read.data;
  if (!card?.id || card.created * 1000 < Date.now() - NEW_CARD_WINDOW_MS) return { card: "none" };
  if (!(await setCard(row.stripe_subscription_id, card.id)).ok) return { card: "failed" };
  try {
    return { card: "applied", payment: await payWithNewCard(admin, row, card) };
  } catch (err) {
    // The card is saved, so this is not the card change failing.
    console.error("[membership] renewal payment failed", row.id, err instanceof Error ? err.message : err);
    return { card: "applied", payment: { outcome: "untried" } };
  }
}

/**
 * Move a live renewal to the card its customer now has as default, for a member
 * who saved a card on Stripe's page and never came back to ours. "unknown" when we
 * hold no such customer in this mode, or it has no live renewal set up. Throws
 * when Stripe or the database fails, so the event is sent again.
 *
 * Only a card newer than the renewal's own is followed. The event also comes for
 * changes that are not about a card, such as an email, and a renewal paid with a
 * new card at checkout must not go back to an older default.
 *
 * A declined renewal is also charged to the card, but only to one added since the
 * decline and in the last day, never for a suspended account, and not while the
 * suspension list cannot be read. An older card was
 * tried when it was added, and Stripe may have dropped that try's key. This runs when the card is already in
 * place too, in case the page return set it and stopped before paying.
 */
export async function followCustomerDefaultCard(
  admin: Client,
  stripeCustomerId: string,
): Promise<"updated" | "unchanged" | "unknown"> {
  const owner = await admin
    .from("stripe_customers")
    .select("user_id")
    .eq("stripe_customer_id", stripeCustomerId)
    .eq("livemode", livemodeOfKey())
    .maybeSingle();
  if (owner.error) throw new Error(owner.error.message);
  const row = owner.data ? await liveRow(admin, owner.data.user_id) : null;
  if (
    !row?.stripe_subscription_id ||
    stripeMode(row.livemode) === "other" ||
    // The renewal of a customer this one replaced: its cards are not shared.
    (row.stripe_customer_id && row.stripe_customer_id !== stripeCustomerId)
  ) {
    return "unknown";
  }
  const card = need(await defaultCard(stripeCustomerId), "read the customer's card");
  if (!card) return "unchanged";
  const sub = need(await readWithCard(row.stripe_subscription_id), "read the renewal's card");
  const own = sub.default_payment_method;
  // A renewal that names no card is already charged to the customer's default.
  const newer = !!own && own.id !== card.id && card.created > own.created;
  if (newer) need(await setCard(row.stripe_subscription_id, card.id), "change the renewal's card");
  const onCard = newer || !own || own.id === card.id;
  const addedSinceDecline =
    row.status === "past_due" &&
    !!row.past_due_since &&
    card.created * 1000 > Date.parse(row.past_due_since) &&
    card.created * 1000 >= Date.now() - NEW_CARD_WINDOW_MS;
  if (
    onCard &&
    addedSinceDecline &&
    !(await readAccountSuspended(row.user_id))
  ) {
    const payment = await payWithNewCard(admin, row, card);
    // Thrown so the event is sent again; the key stops a second charge.
    if (payment.outcome === "unconfirmed") throw new Error("Stripe did not confirm the payment.");
  }
  return newer ? "updated" : "unchanged";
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
 * A renewal of a smaller plan is ended even then: a bigger plan confirmed late
 * must not leave it charging beside the bigger one. The exception is "left": a
 * season pass still ahead, whose buyer was never asked about the months a newer
 * monthly renewal has yet to charge. That one is for the admin to look at.
 * An order that names the renewal it replaces was placed while that one ran, so
 * its paid date, which the admin may have typed, is not compared.
 * A bigger plan's renewal is ended by a smaller purchase only when that order was
 * placed knowing it was off, and it still is: never one the member has turned back
 * on, one the site holds for a chargeback, or one set up since.
 * A failed cancel is left for the hourly run as well as thrown, because an order
 * not paid by card is never run again for its renewal.
 */
export async function replaceEarlierRenewal(
  admin: Client,
  order: Pick<Order, "id" | "user_id" | "paid_at" | "context" | "livemode">,
): Promise<boolean | "left"> {
  if (!order.user_id || !isMembershipContext(order.context)) return true;
  const old = await liveRow(admin, order.user_id);
  if (!old || old.origin_order_id === order.id) return true;
  const { context } = order;
  const named = context.replacesSubscriptionId ?? context.monthlyEnding?.subscriptionId ?? null;
  // The one this order was to end is gone, and it needs no room for its own.
  const smaller = PLAN_RANK[old.plan as MembershipPlan] < PLAN_RANK[context.plan];
  const meant = named !== null || !!context.upgradeFromPlan;
  if (!context.autoRenew && !smaller && (!meant || (named && named !== old.id))) return true;
  // A test purchase must never end a real renewal, now or in the hourly run.
  if (order.livemode != null && old.livemode != null && order.livemode !== old.livemode) {
    throw new Error(OTHER_MODE);
  }
  if (smaller && !context.autoRenew && named !== old.id && chargesBeforeSeason(old, context)) {
    return "left";
  }
  const bigger = PLAN_RANK[old.plan as MembershipPlan] > PLAN_RANK[context.plan];
  if (bigger && (named === old.id || context.seasonStop)) {
    const off = old.cancel_at_period_end && !old.renewal_held_at;
    if (named !== old.id || !off) return false;
  }
  if (old.origin_order_id && named !== old.id && !smaller) {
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
  const reason =
    !bigger && (context.upgradeFromPlan || named === old.id || smaller) ? "upgrade" : "plan_change";
  if (!(await cancelSubscriptionNow(admin, old, reason))) {
    await noteCancelFailed(admin, {
      userId: old.user_id,
      subscriptionId: old.id,
      orderId: order.id,
      reason,
    });
    throw new Error("The earlier renewal could not be canceled.");
  }
  if (context.monthlyEnding) {
    await insertMembershipEvent(admin, {
      userId: old.user_id,
      kind: "monthly_ended_for_season",
      subscriptionId: old.id,
      orderId: order.id,
      title: "Monthly is not charged again: a season pass was bought",
      data: { choice: context.monthlyEnding.choice },
    });
  }
  return true;
}

/**
 * Monthly bought after this season pass, which stops by itself for the pass. It was
 * sold on those terms, so the pass's renewal waits for it and never ends it.
 */
async function monthlyStopsForPass(admin: Client, order: Order): Promise<boolean> {
  const { context, user_id: userId } = order;
  if (!isMembershipContext(context) || context.plan !== "season") return false;
  if (!userId || !context.windowStartsAt) return false;
  const starts = Date.parse(context.windowStartsAt);
  if (starts <= Date.now()) return false;
  const live = await liveRow(admin, userId);
  // One this order was placed to end is not kept.
  if (live?.plan !== "monthly" || live.id === context.replacesSubscriptionId) return false;
  const stops = scheduledEnd(live);
  return stops !== null && Date.parse(stops) > Date.now() && Date.parse(stops) <= starts;
}

/** A season pass still ahead, with a charge of the other renewal due before it starts. */
function chargesBeforeSeason(old: SubscriptionRow, context: MembershipContext): boolean {
  if (context.plan !== "season" || !context.windowStartsAt || !old.current_period_end) return false;
  // Off by the member's choice. One held for a chargeback may still charge after it.
  if (old.cancel_at_period_end && !old.renewal_held_at) return false;
  const starts = Date.parse(context.windowStartsAt);
  return starts > Date.now() && starts > Date.parse(old.current_period_end);
}

/**
 * Let a monthly renewal run on until the season pass that was bought starts, as
 * the buyer chose. True while it still runs. Safe to run again; anything Stripe
 * refuses is thrown, and the hourly run repeats the order's renewal step.
 * Monthly held for a chargeback keeps the date on its row only, because a date sent
 * to Stripe would undo the stop. Lifting the hold sends it (resumeHeldRenewal). A
 * hold that lands while the date is being sent is found by the write after it, and
 * Stripe is asked to stop again.
 */
export async function keepMonthlyUntilSeason(
  admin: Client,
  order: Pick<Order, "id" | "user_id" | "paid_at" | "context" | "livemode">,
): Promise<boolean> {
  if (!order.user_id || !isMembershipContext(order.context)) return false;
  const ending = order.context.monthlyEnding;
  if (!ending?.stopsAt) return false;
  const row = await liveRow(admin, order.user_id);
  if (!row || row.id !== ending.subscriptionId) return false;
  if (order.livemode != null && row.livemode != null && order.livemode !== row.livemode) {
    throw new Error(OTHER_MODE);
  }
  const stopsAt = Date.parse(ending.stopsAt);
  const over = async () => {
    await replaceEarlierRenewal(admin, order);
    return false;
  };
  if (stopsAt <= Date.now() + RENEWAL_MARGIN_MS) return over();
  const known = scheduledEnd(row);
  if (known && Date.parse(known) === Math.floor(stopsAt / 1000) * 1000) return true;
  const cancelAt = Math.floor(stopsAt / 1000);
  const metadata = {
    ...((row.metadata as Record<string, unknown> | null) ?? {}),
    cancel_at: cancelAt,
  } as JsonColumn;
  const noteKept = () =>
    insertMembershipEvent(admin, {
      userId: row.user_id,
      kind: "monthly_kept_until_season",
      subscriptionId: row.id,
      orderId: order.id,
      title: "Monthly keeps renewing until the season pass starts",
      data: { choice: ending.choice, stopsAt: ending.stopsAt },
    });
  if (row.renewal_held_at) {
    // Paid up to the season already, as below.
    if (row.current_period_end && Date.parse(row.current_period_end) >= stopsAt) return over();
    const { data, error } = await admin
      .from("membership_subscriptions")
      .update({ metadata })
      .eq("id", row.id)
      .eq("renewal_held_at", row.renewal_held_at)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    // The hold ended since the row was read, so it is looked at as it is now.
    if (!data) return keepMonthlyUntilSeason(admin, order);
    await noteKept();
    return true;
  }
  // The member turned it off since, so it already stops sooner.
  if (row.cancel_at_period_end) return true;

  if (stripeMode(row.livemode) === "other") throw new Error(OTHER_MODE);
  if (!row.stripe_subscription_id) throw new Error("The monthly renewal is not set up yet.");
  const path = `/subscriptions/${encodeURIComponent(row.stripe_subscription_id)}`;
  const sub = need(await retrieveSubscription(row.stripe_subscription_id), "read the subscription");
  const end = periodEndMs(sub, row);
  // Paid up to the season already, by a charge made before this was confirmed. A
  // date inside a paid period would cut it short, so it only stops renewing.
  if (end !== null && end >= stopsAt) return over();

  // Stripe always bills the period this falls in for the days up to it.
  need(
    await stripeRequest<Subscription>(path, {
      method: "POST",
      body: { cancel_at: cancelAt, proration_behavior: "none" },
    }),
    "set the day monthly stops",
  );
  const saved = await admin
    .from("membership_subscriptions")
    .update({ metadata })
    .eq("id", row.id)
    .select("*")
    .maybeSingle();
  if (saved.error) throw new Error(saved.error.message);
  await noteKept();
  // A hold marked after this write asks Stripe to stop after the date went in.
  if (saved.data?.renewal_held_at) await stopHeldAgain(admin, saved.data);
  return true;
}

/**
 * The hold's stop may have reached Stripe before the date did, which undid it. The
 * request date is taken off first: that is how a stop is known to be owed, so the
 * hourly run repeats one that fails here (chargeback-hold.ts).
 */
async function stopHeldAgain(admin: Client, row: SubscriptionRow): Promise<void> {
  const { data: owed, error } = await admin
    .from("membership_subscriptions")
    .update({ cancel_requested_at: null })
    .eq("id", row.id)
    .eq("renewal_held_at", row.renewal_held_at as string)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  // Lifted since, by a run that saw the date and sent it.
  if (!owed) return;
  if (!(await cancelRenewal(admin, owed, { actor: "system" }, true)).ok) {
    throw new Error("Stripe did not confirm the stop of a held renewal.");
  }
}

/**
 * A card added after the season pass was paid, for a renewal that waited months
 * for monthly to stop. Stripe's page saves a new one as the customer's default,
 * and the monthly renewal was moved to it. The newest of the two, or null when
 * neither is newer than the payment: the buyer agreed to the card they paid with,
 * so an older one is never charged instead.
 */
async function cardAddedSince(
  admin: Client,
  customer: string,
  ending: MonthlyEnding,
  paidAt: string | null,
): Promise<string | null> {
  if (!paidAt) return null;
  const since = Date.parse(paidAt) / 1000;
  const saved = need(await defaultCard(customer), "read the customer's card");
  const monthly = await monthlyCard(admin, customer, ending);
  const [newest] = [saved, monthly]
    .filter((card): card is Card => !!card && card.created > since)
    .sort((a, b) => b.created - a.created);
  return newest?.id ?? null;
}

async function monthlyCard(
  admin: Client,
  customer: string,
  ending: MonthlyEnding,
): Promise<Card | null> {
  const { data, error } = await admin
    .from("membership_subscriptions")
    .select("stripe_subscription_id")
    .eq("id", ending.subscriptionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.stripe_subscription_id) return null;
  const read = await readWithCard(data.stripe_subscription_id);
  if (isMissing(read)) return null;
  const monthly = need(read, "read the monthly renewal's card");
  return monthly.customer === customer ? (monthly.default_payment_method ?? null) : null;
}

/** An account has one live renewal, so the season's own is set up after monthly. */
async function noteWaiting(admin: Client, order: Order): Promise<void> {
  const { data, error } = await admin
    .from("membership_events")
    .select("id")
    .eq("order_id", order.id)
    .eq("kind", RENEWAL_WAITING)
    .limit(1);
  if (error) throw new Error(error.message);
  if (data?.length) return;
  await insertMembershipEvent(admin, {
    userId: order.user_id,
    kind: RENEWAL_WAITING,
    orderId: order.id,
    title: "The season pass renewal is set up once monthly has stopped",
  });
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
  // See first-charge.ts. Checkout no longer sells such a renewal; this is for an
  // order that got through, so the hourly run does not ask Stripe for ever.
  renewal_too_far: {
    result: "too-far",
    title: "No renewal: the renewal date is more than two years away",
  },
  // For a card page opened before a chargeback was lost and paid after it.
  renewal_card_blocked: {
    result: "card-blocked",
    title: "No renewal: card payments are off for this account after a lost chargeback",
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

  if (
    context.monthlyEnding?.choice === "until-season" &&
    (await keepMonthlyUntilSeason(admin, order))
  ) {
    await noteWaiting(admin, order);
    return "waiting";
  }
  if (await monthlyStopsForPass(admin, order)) {
    await noteWaiting(admin, order);
    return "waiting";
  }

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
  if ((await readCardBlock(admin, userId)).blocked) {
    return skipRenewal(admin, order, "renewal_card_blocked");
  }
  if (customer && context.monthlyEnding?.choice === "until-season") {
    paymentMethod =
      (await cardAddedSince(admin, customer, context.monthlyEnding, order.paid_at)) ??
      paymentMethod;
  }
  if (!customer || !paymentMethod) return skipRenewal(admin, order, "renewal_no_card");

  const retry = row !== null;
  const found = retry ? await findAtStripe(customer, order.id) : null;
  const renewsAt = context.renewsAt ? Date.parse(context.renewsAt) : NaN;
  if (!found && !(renewsAt > Date.now())) {
    return skipRenewal(admin, order, "renewal_date_passed");
  }
  if (!found && firstChargeTooFar(renewsAt)) {
    return skipRenewal(admin, order, "renewal_too_far");
  }

  const plan = context.plan;
  const terms = await agreedTerms(admin, order, context);
  const livemode = livemodeOfKey();
  // Monthly bought while a coming season pass was held stops for it. Set as the
  // subscription is made, so there is no time in which it would renew on past it.
  const stop = plan === "monthly" ? context.seasonStop : null;
  const cancelAt = stop?.charges.length ? Math.floor(Date.parse(stop.stopsAt) / 1000) : null;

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
        // Known from the first moment, so a season pass renewal waits for it.
        ...(cancelAt ? { metadata: { cancel_at: cancelAt } } : {}),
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
    // Turned off since the order was read. stopWaitingRenewal writes the order and
    // then looks for this row, so one of the two always sees the other.
    const again = await admin.from("orders").select("context").eq("id", order.id).maybeSingle();
    if (again.error) throw new Error(again.error.message);
    if ((again.data?.context as { autoRenew?: boolean } | null)?.autoRenew === false) {
      if (!(await cancelSubscriptionNow(admin, row, "customer"))) {
        throw new Error("The renewal was turned off and could not be canceled.");
      }
      return "not-needed";
    }
  }

  let sub = found;
  if (!sub) {
    const product = await ensureStripeProduct(plan);
    sub = need(
      await stripeRequest<Subscription>("/subscriptions", {
        method: "POST",
        idempotencyKey: `membership-sub:${order.id}:${terms.amountCents}${cancelAt ? `:${cancelAt}` : ""}`,
        body: {
          customer,
          default_payment_method: paymentMethod,
          items: [{ price_data: priceData(plan, product, terms.amountCents) }],
          trial_end: Math.floor(renewsAt / 1000),
          proration_behavior: "none",
          // Stripe bills the period this falls in for the days up to it.
          ...(cancelAt ? { cancel_at: cancelAt } : {}),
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
      metadata: projection(sub, plan, terms.amountCents, { metadata: { cancel_at: cancelAt } }),
    })
    .eq("id", row.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (stored.error) throw new Error(stored.error.message);
  if (!stored.data) {
    // Canceled, or finished by another call, while Stripe was answering.
    const latest = await rowForOrder(admin, order.id);
    if (latest?.status === "canceled" && (await deleteAtStripe(sub.id, livemode)) !== "ended") {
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
    data: {
      plan,
      renewsAt: periodEnd,
      amountCents: terms.amountCents,
      ...(cancelAt ? { stopsAt: new Date(cancelAt * 1000).toISOString() } : {}),
    },
  });
  return "created";
}

/**
 * Stop the renewal behind a refunded or charged back order, whether the order
 * started it or was one of its renewals. Never throws. A lost chargeback's stop is
 * taken back by turning the renewal on later, so one that was is left on, now and by
 * the hourly retry. A refund's is owed whatever came after.
 */
export async function cancelRenewalForOrder(
  admin: Client,
  orderId: string,
  why: "refund" | "dispute",
  atIso: string,
): Promise<void> {
  const failure = {
    orderId,
    reason: "refund" as const,
    ...(why === "dispute" ? { cause: LOST_CHARGEBACK, chargebackAt: atIso } : {}),
  };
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
    if (why === "dispute" && (await keptOnSince(admin, row.id, atIso))) return;
    if (!(await cancelSubscriptionNow(admin, row, "refund"))) {
      await noteCancelFailed(admin, { userId: row.user_id, subscriptionId: row.id, ...failure });
    }
  } catch (err) {
    console.error("[membership] cancel failed", orderId, err instanceof Error ? err.message : err);
    // The hourly run finds the renewal from the order.
    await noteCancelFailed(admin, { userId: null, subscriptionId: null, ...failure });
  }
}
