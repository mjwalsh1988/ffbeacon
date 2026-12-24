/**
 * What Stripe says about a running renewal: a paid renewal, a declined card, a
 * changed or ended subscription. Every handler is safe to run again. A thrown
 * error means a write must be retried.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import { createOrderResult, markPaidIfWon } from "@/lib/commerce/orders";
import {
  loadMembershipProducts,
  snapshotProduct,
} from "@/lib/commerce/products";
import type { CommerceSettings } from "@/lib/commerce/settings";
import type { Order } from "@/lib/commerce/types";
import {
  buildMembershipEndedEmail,
  buildPaymentFailedEmail,
} from "@/lib/email/membership-emails";
import { retrieveSubscription, stripeRequest } from "@/lib/stripe/client";
import { insertMembershipEvent } from "./events";
import { sendMembershipEmail } from "./notify";
import { includedReviewFor } from "./perks";
import { MIN_CHARGE_CENTS } from "./pricing";
import { seasonAt, seasonWindow } from "./seasons";
import { loadMembershipSettings, loadMembershipSettingsStrict } from "./settings";
import { loadPeriods } from "./store";
import type { SubscriptionRow } from "./stripe";
import type { MembershipContext, MembershipPlan } from "./types";

type Client = SupabaseClient<Database>;
type Update =
  Database["public"]["Tables"]["membership_subscriptions"]["Update"];

export const RENEWAL_EVENTS = [
  "invoice.paid",
  "invoice.payment_failed",
  "customer.subscription.updated",
  "customer.subscription.deleted",
] as const;

export interface RenewalEvent {
  type: string;
  created?: number;
  livemode?: boolean;
  data?: { object?: unknown };
}

export interface RenewalHandled {
  handled: boolean;
  reason?: string;
  orderId?: string | null;
  /** Email work, for the route to run after it has answered. */
  followUp?: () => Promise<void>;
}

type Ref = string | { id?: string } | null | undefined;
type Metadata = Record<string, string> | null | undefined;

/** Both invoice shapes: `parent` since API 2025-03-31, top level before it. */
type Invoice = {
  id?: string;
  billing_reason?: string | null;
  amount_paid?: number;
  status_transitions?: { paid_at?: number | null } | null;
  parent?: {
    subscription_details?: { subscription?: Ref; metadata?: Metadata } | null;
  } | null;
  subscription?: Ref;
  subscription_details?: { metadata?: Metadata } | null;
  payment_intent?: Ref;
};

type StripeSubscriptionObject = {
  id?: string;
  status?: string;
  cancel_at_period_end?: boolean;
  current_period_end?: number | null;
  items?: { data?: Array<{ current_period_end?: number | null }> };
  metadata?: Metadata;
};

const PRODUCT = "ffbeacon_membership";

const idOf = (value: Ref) =>
  typeof value === "string" ? value : (value?.id ?? null);
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
const eventIso = (event: RenewalEvent) =>
  typeof event.created === "number"
    ? iso(event.created)
    : new Date().toISOString();
const ignored = (reason: string): RenewalHandled => ({
  handled: false,
  reason,
});

function statusOf(
  status: string | undefined,
): "active" | "past_due" | "canceled" | null {
  if (status === "active" || status === "trialing") return "active";
  if (status === "past_due") return "past_due";
  if (
    status === "canceled" ||
    status === "unpaid" ||
    status === "incomplete_expired"
  ) {
    return "canceled";
  }
  return null;
}

function periodEndOf(sub: StripeSubscriptionObject): string | null {
  const seconds =
    sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end;
  return seconds ? iso(seconds) : null;
}

async function findRow(
  admin: Client,
  stripeId: string,
): Promise<SubscriptionRow | null> {
  const { data, error } = await admin
    .from("membership_subscriptions")
    .select("*")
    .eq("stripe_subscription_id", stripeId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

/** A canceled row is never written over, so a late event cannot bring it back. */
async function updateLive(
  admin: Client,
  id: string,
  values: Update,
): Promise<void> {
  const { error } = await admin
    .from("membership_subscriptions")
    .update(values)
    .eq("id", id)
    .neq("status", "canceled");
  if (error) throw new Error(error.message);
}

/** The latest end of the account's paid access that has not been revoked. */
async function accessEnd(
  admin: Client,
  userId: string,
): Promise<string | null> {
  const periods = await loadPeriods(admin, userId);
  return periods.find((p) => !p.revokedAt)?.endsAt ?? null;
}

async function ourInvoice(
  admin: Client,
  invoice: Invoice,
): Promise<{ row: SubscriptionRow; invoiceId: string } | RenewalHandled> {
  const details = invoice.parent?.subscription_details;
  const stripeId = idOf(details?.subscription ?? invoice.subscription);
  const metadata = details?.metadata ?? invoice.subscription_details?.metadata;
  if (!invoice.id || !stripeId || metadata?.product !== PRODUCT)
    return ignored("not-membership");
  const row = await findRow(admin, stripeId);
  return row ? { row, invoiceId: invoice.id } : ignored("no-subscription");
}

/** Null when the invoice took no card payment, such as a waived amount. */
async function invoiceIntent(
  invoice: Invoice,
  invoiceId: string,
): Promise<string | null> {
  if (invoice.payment_intent) return idOf(invoice.payment_intent);
  const list = await stripeRequest<{
    data: Array<{ payment?: { payment_intent?: Ref } }>;
  }>(`/invoice_payments?invoice=${encodeURIComponent(invoiceId)}&status=paid`, {
    method: "GET",
  });
  // A refund finds its order by this id, so a failed read is retried.
  if (!list.ok) throw new Error("Stripe could not list the invoice payments.");
  return idOf(list.data.data?.[0]?.payment?.payment_intent);
}

async function orderForInvoice(
  admin: Client,
  invoiceId: string,
): Promise<Order | null> {
  const { data, error } = await admin
    .from("orders")
    .select("*")
    .eq("stripe_invoice_id", invoiceId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as unknown as Order | null;
}

async function createRenewalOrder(
  admin: Client,
  row: SubscriptionRow,
  invoiceId: string,
  paidCents: number,
  paidAtIso: string,
): Promise<Order> {
  const plan = row.plan as MembershipPlan;
  const product = (await loadMembershipProducts(admin))[plan];
  if (!product)
    throw new Error(`There is no active product for the ${plan} plan.`);
  // Strict: a failed read throws, the webhook fails and Stripe sends the event again.
  const settings = await loadMembershipSettingsStrict(admin);
  const listCents = Math.max(row.renewal_list_cents, paidCents);
  const discountCents = listCents - paidCents;
  const seasonYear =
    plan === "season" ? seasonAt(new Date(paidAtIso), settings).year : null;

  // Nothing was expected and nothing was taken: the recurring coupon covered it.
  const freeByCoupon =
    row.renewal_amount_cents < MIN_CHARGE_CENTS && paidCents < MIN_CHARGE_CENTS;

  const context: MembershipContext = {
    kind: "membership",
    plan,
    renewal: true,
    autoRenew: true,
    seasonYear,
    windowStartsAt: null,
    windowEndsAt: null,
    listCents,
    seasonReductionCents: 0,
    reviewAddOnCents: 0,
    couponDiscountCents: discountCents,
    creditCents: 0,
    includedReview: includedReviewFor({
      plan,
      seasonReduced: false,
      reviewAddOn: false,
      freeByCoupon,
    }),
    freeByCoupon,
    upgradeFromPlan: null,
    replacesPeriodIds: [],
    renewsAt: null,
    renewalCents: row.renewal_amount_cents,
    summary: `${product.name} renewal`,
  };
  const created = await createOrderResult(admin, {
    userId: row.user_id,
    product,
    snapshot: snapshotProduct(product),
    origin: "customer",
    listPriceCents: listCents,
    discountCents,
    amountCents: paidCents,
    paymentMethod: "stripe",
    paymentStatus: "unpaid",
    expiresAt: null,
    // The code was redeemed by the first order; the id would count it twice.
    couponId: null,
    couponCode: row.coupon_code,
    context,
    intake: { kind: "membership", contact: "email" },
    createdActor: "system",
    createdTitle: "Renewal order created",
    stripeInvoiceId: invoiceId,
    subscriptionId: row.id,
  });
  if (!created.ok) {
    // Another delivery for this invoice got there first.
    const existing = await orderForInvoice(admin, invoiceId);
    if (existing) return existing;
    throw new Error("The renewal order was not written.");
  }
  if (paidCents !== row.renewal_amount_cents) {
    await insertMembershipEvent(admin, {
      userId: row.user_id,
      kind: "renewal_amount_mismatch",
      subscriptionId: row.id,
      orderId: created.order.id,
      title: "A renewal charged a different amount than expected",
      data: { invoiceId, paidCents, expectedCents: row.renewal_amount_cents },
    });
  }
  return created.order;
}

async function handleInvoicePaid(
  admin: Client,
  event: RenewalEvent,
  settings: CommerceSettings,
  metadata: Json,
): Promise<RenewalHandled> {
  const invoice = (event.data?.object ?? {}) as Invoice;
  const found = await ourInvoice(admin, invoice);
  if (!("row" in found)) return found;
  if (invoice.billing_reason !== "subscription_cycle")
    return ignored("not-a-renewal");
  const { row, invoiceId } = found;
  const paidAt = invoice.status_transitions?.paid_at;
  const paidAtIso = paidAt ? iso(paidAt) : eventIso(event);

  const order =
    (await orderForInvoice(admin, invoiceId)) ??
    (await createRenewalOrder(
      admin,
      row,
      invoiceId,
      invoice.amount_paid ?? 0,
      paidAtIso,
    ));

  let followUp: (() => Promise<void>) | undefined;
  if (order.payment_status === "unpaid") {
    const marked = await markPaidIfWon(admin, order, settings, {
      paidVia: "stripe-webhook",
      paidAtIso,
      paymentIntentId: await invoiceIntent(invoice, invoiceId),
      livemode: event.livemode ?? null,
      metadata,
      actor: "system",
      title: "Renewal payment received",
      via: "stripe",
    });
    if (marked.won) followUp = marked.followUp;
    else if (marked.error) throw new Error(marked.error);
  }

  const read = await retrieveSubscription(row.stripe_subscription_id as string);
  if (!read.ok) {
    // The order is paid and its emails must still go; customer.subscription.updated
    // carries the same fields.
    console.error(
      "[membership] could not read the renewed subscription",
      row.id,
    );
    await updateLive(admin, row.id, { status: "active", past_due_since: null });
  } else {
    const sub = read.data as unknown as StripeSubscriptionObject;
    const periodEnd = periodEndOf(sub);
    await updateLive(admin, row.id, {
      status: "active",
      past_due_since: null,
      cancel_at_period_end: sub.cancel_at_period_end ?? false,
      ...(periodEnd ? { current_period_end: periodEnd } : {}),
    });
    if (row.plan === "season" && periodEnd) {
      const membership = await loadMembershipSettings(admin);
      const year = seasonAt(new Date(paidAtIso), membership).year;
      const next = seasonWindow(year + 1, membership).startsAt;
      // Within a day and a half counts as the same calendar day.
      if (Math.abs(Date.parse(periodEnd) - next.getTime()) > 36 * 3_600_000) {
        await insertMembershipEvent(admin, {
          userId: row.user_id,
          kind: "renewal_date_off",
          subscriptionId: row.id,
          orderId: order.id,
          title:
            "The next season pass charge is not on the next season's first day",
          data: { nextChargeAt: periodEnd, seasonStartsAt: next.toISOString() },
        });
      }
    }
  }
  return { handled: true, reason: "renewed", orderId: order.id, followUp };
}

async function handlePaymentFailed(
  admin: Client,
  event: RenewalEvent,
): Promise<RenewalHandled> {
  const found = await ourInvoice(admin, (event.data?.object ?? {}) as Invoice);
  if (!("row" in found)) return found;
  const { row, invoiceId } = found;
  if (row.status === "canceled") return ignored("canceled");
  // A late retry notice for an invoice that has since been paid.
  if (await orderForInvoice(admin, invoiceId)) return ignored("already-paid");

  await updateLive(admin, row.id, {
    status: "past_due",
    past_due_since: row.past_due_since ?? eventIso(event),
  });
  const earlier = await admin
    .from("membership_events")
    .select("id")
    .eq("kind", "payment_failed")
    .eq("data->>invoiceId", invoiceId)
    .limit(1);
  if (earlier.error) throw new Error(earlier.error.message);
  if (!earlier.data?.length) {
    await insertMembershipEvent(admin, {
      userId: row.user_id,
      kind: "payment_failed",
      subscriptionId: row.id,
      title: "A renewal payment was declined",
      data: { invoiceId },
    });
  }
  const end = await accessEnd(admin, row.user_id);
  const { graceDays } = await loadMembershipSettings(admin);
  const until = end
    ? new Date(Date.parse(end) + graceDays * 86_400_000).toISOString()
    : null;
  return {
    handled: true,
    reason: "past-due",
    followUp: () =>
      sendMembershipEmail(admin, {
        userId: row.user_id,
        subscriptionId: row.id,
        template: "payment_failed",
        key: invoiceId,
        email: buildPaymentFailedEmail(until),
      }),
  };
}

async function subscriptionRow(
  admin: Client,
  sub: StripeSubscriptionObject,
): Promise<SubscriptionRow | RenewalHandled> {
  if (!sub.id || sub.metadata?.product !== PRODUCT)
    return ignored("not-membership");
  return (await findRow(admin, sub.id)) ?? ignored("no-subscription");
}

async function handleUpdated(
  admin: Client,
  event: RenewalEvent,
): Promise<RenewalHandled> {
  const sub = (event.data?.object ?? {}) as StripeSubscriptionObject;
  const row = await subscriptionRow(admin, sub);
  if (!("user_id" in row)) return row;
  if (row.status === "canceled") return ignored("canceled");
  const status = statusOf(sub.status);
  const periodEnd = periodEndOf(sub);
  await updateLive(admin, row.id, {
    ...(status ? { status } : {}),
    cancel_at_period_end: sub.cancel_at_period_end ?? row.cancel_at_period_end,
    ...(periodEnd ? { current_period_end: periodEnd } : {}),
  });
  return { handled: true, reason: "synced" };
}

async function handleDeleted(
  admin: Client,
  event: RenewalEvent,
): Promise<RenewalHandled> {
  const sub = (event.data?.object ?? {}) as StripeSubscriptionObject;
  const row = await subscriptionRow(admin, sub);
  if (!("user_id" in row)) return row;

  // past_due_since outlives an "updated" event that already marked the row canceled.
  const reason =
    row.cancel_reason ??
    (row.status === "past_due" || row.past_due_since
      ? "payment_failed"
      : "customer");
  const { error } = await admin
    .from("membership_subscriptions")
    .update({
      status: "canceled",
      canceled_at: row.canceled_at ?? eventIso(event),
      cancel_reason: reason,
    })
    .eq("id", row.id);
  if (error) throw new Error(error.message);

  const earlier = await admin
    .from("membership_events")
    .select("id")
    .eq("kind", "subscription_ended")
    .eq("subscription_id", row.id)
    .limit(1);
  if (earlier.error) throw new Error(earlier.error.message);
  if (!earlier.data?.length) {
    await insertMembershipEvent(admin, {
      userId: row.user_id,
      kind: "subscription_ended",
      subscriptionId: row.id,
      title: "The membership renewal ended",
      data: { reason },
    });
  }
  if (reason === "upgrade" || reason === "plan_change" || reason === "refund") {
    return { handled: true, reason: "ended" };
  }
  const end = await accessEnd(admin, row.user_id);
  return {
    handled: true,
    reason: "ended",
    followUp: () =>
      sendMembershipEmail(admin, {
        userId: row.user_id,
        subscriptionId: row.id,
        template: "membership_ended",
        key: `ended:${row.id}`,
        email: buildMembershipEndedEmail(end, new Date()),
      }),
  };
}

export function handleRenewalEvent(
  admin: Client,
  event: RenewalEvent,
  settings: CommerceSettings,
  /** The redacted event, kept on a renewal order. */
  metadata: Json,
): Promise<RenewalHandled> {
  if (event.type === "invoice.paid")
    return handleInvoicePaid(admin, event, settings, metadata);
  if (event.type === "invoice.payment_failed")
    return handlePaymentFailed(admin, event);
  if (event.type === "customer.subscription.updated")
    return handleUpdated(admin, event);
  return handleDeleted(admin, event);
}
