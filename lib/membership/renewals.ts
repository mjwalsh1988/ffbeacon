/**
 * What Stripe says about a running renewal: a paid renewal, a declined card, a
 * changed or ended subscription. Every handler is safe to run again. A thrown
 * error means a write must be retried. Once a payment is recorded nothing throws:
 * the emails are handed back, with `retry` set when a later write still has to
 * be done.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import {
  createOrderResult,
  emailCustomer,
  markPaidIfWon,
  recordRefund,
} from "@/lib/commerce/orders";
import { loadAllProducts, snapshotProduct } from "@/lib/commerce/products";
import { manualMethodWords } from "@/lib/commerce/manual-methods";
import { loadCommerceSettings, type CommerceSettings } from "@/lib/commerce/settings";
import type { Order, Product } from "@/lib/commerce/types";
import {
  buildMembershipEndedEmail,
  buildPaymentFailedEmail,
} from "@/lib/email/membership-emails";
import { retrieveSubscription, stripeRequest } from "@/lib/stripe/client";
import { graceEndsAt } from "./access";
import {
  findAlert,
  sendAlert,
  UNRECOGNIZED_KIND,
  unrecognizedRenewalNotice,
} from "./admin-alerts";
import { boardLimitsDiffer } from "./copy";
import { isFeaturePremium } from "./features";
import { insertMembershipEvent, recordMembershipEvent } from "./events";
import { notifyMembershipAdmin, sendMembershipEmail } from "./notify";
import { includedReviewFor } from "./perks";
import { MIN_CHARGE_CENTS } from "./pricing";
import { monthlyChargesBefore } from "./monthly-charges";
import { accessOutline, addMonthsEastern } from "./periods";
import { readCardHold } from "./open-chargebacks";
import { scheduledEnd } from "./season-switch";
import { seasonAt, seasonWindow } from "./seasons";
import { loadMembershipSettings, loadMembershipSettingsStrict } from "./settings";
import { loadPeriods } from "./store";
import {
  cancelSubscriptionNow,
  newCardCharges,
  noteCancelFailed,
  stopInvoices,
  STRIPE_PRODUCTS,
  type CancelReason,
  type SubscriptionRow,
} from "./stripe";
import { isAccountSuspended } from "@/lib/account-tracking/suspension";
import type { MembershipContext, MembershipPlan } from "./types";
import { loadWaitingRenewal } from "./waiting-renewal";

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
  /** A write failed after the payment was recorded: run followUp, then try again. */
  retry?: boolean;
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
  lines?: { data?: InvoiceLine[] } | null;
};

/** Both line shapes: `pricing` since API 2025-03-31, `price` before it. */
type InvoiceLine = {
  amount?: number;
  period?: { end?: number | null } | null;
  pricing?: { price_details?: { product?: Ref } | null } | null;
  price?: { product?: Ref } | null;
};

type StripeSubscriptionObject = {
  id?: string;
  status?: string;
  cancel_at_period_end?: boolean;
  cancel_at?: number | null;
  /** When it really stopped; canceled_at is when that was asked for. */
  ended_at?: number | null;
  current_period_end?: number | null;
  items?: {
    data?: Array<{
      current_period_end?: number | null;
      price?: { product?: Ref; unit_amount?: number | null } | null;
    }>;
  };
  metadata?: Metadata;
};

const PRODUCT = "ffbeacon_membership";
const UUID = /^[0-9a-f-]{36}$/;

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

/** An "unpaid" subscription still exists at Stripe, so it is not one of these. */
function statusOf(
  status: string | undefined,
): "active" | "past_due" | "canceled" | null {
  if (status === "active" || status === "trialing") return "active";
  if (status === "past_due") return "past_due";
  if (status === "canceled" || status === "incomplete_expired") return "canceled";
  return null;
}

function periodEndOf(sub: StripeSubscriptionObject): string | null {
  const seconds =
    sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end;
  return seconds ? iso(seconds) : null;
}

/** A set stop date inside the current period is this period's end too. */
function stopsAtPeriodEnd(sub: StripeSubscriptionObject): boolean | undefined {
  const end = periodEndOf(sub);
  if (sub.cancel_at && end && sub.cancel_at * 1000 <= Date.parse(end)) return true;
  return sub.cancel_at_period_end;
}

/** The plan behind one of our fixed Stripe product ids. */
function planOfProduct(product: Ref): MembershipPlan | null {
  const id = idOf(product);
  const plans = Object.keys(STRIPE_PRODUCTS) as MembershipPlan[];
  return plans.find((plan) => STRIPE_PRODUCTS[plan].id === id) ?? null;
}

/** The plan and price the invoice billed, which the row can disagree with. */
function billedBy(invoice: Invoice): { plan: MembershipPlan; amountCents: number | null } | null {
  for (const line of invoice.lines?.data ?? []) {
    const plan = planOfProduct(line.pricing?.price_details?.product ?? line.price?.product);
    if (plan) return { plan, amountCents: line.amount ?? null };
  }
  return null;
}

/** The end of the time the invoice billed for, which is Stripe's next charge date. */
function billedThrough(invoice: Invoice): string | null {
  const ends = (invoice.lines?.data ?? []).flatMap((line) => line.period?.end ?? []);
  return ends.length ? iso(Math.max(...ends)) : null;
}

/** A plan that is off sale stops new purchases, never a renewal already running. */
async function productFor(admin: Client, plan: MembershipPlan): Promise<Product> {
  const product = (await loadAllProducts(admin)).find((p) => p.membership_plan === plan);
  if (!product) throw new Error(`There is no product for the ${plan} plan.`);
  return product;
}

/** The plan and the amounts Stripe will charge next, where the row differs. */
async function billingTerms(
  admin: Client,
  row: SubscriptionRow,
  sub: StripeSubscriptionObject,
): Promise<Update> {
  const price = sub.items?.data?.[0]?.price;
  const plan = planOfProduct(price?.product);
  const amount = price?.unit_amount;
  if (!plan || typeof amount !== "number") return {};
  if (plan === row.plan) {
    if (amount === row.renewal_amount_cents) return {};
    return {
      renewal_amount_cents: amount,
      renewal_list_cents: Math.max(row.renewal_list_cents, amount),
    };
  }
  const list = Math.max((await productFor(admin, plan)).price_cents, amount);
  return {
    plan,
    renewal_amount_cents: amount,
    renewal_list_cents: list,
    // Charged in full, so the code did not follow the change of plan.
    ...(amount === list ? { coupon_id: null, coupon_code: null } : {}),
  };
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

interface OurInvoice {
  invoiceId: string;
  stripeId: string;
  metadata: NonNullable<Metadata>;
}

/** Null when the invoice is not for a membership of ours. */
function ourInvoice(invoice: Invoice): OurInvoice | null {
  const details = invoice.parent?.subscription_details;
  const stripeId = idOf(details?.subscription ?? invoice.subscription);
  const metadata = details?.metadata ?? invoice.subscription_details?.metadata;
  if (!invoice.id || !stripeId || metadata?.product !== PRODUCT) return null;
  return { invoiceId: invoice.id, stripeId, metadata };
}

/**
 * The row for an invoice, by its Stripe id or, when no row has that id, by the
 * row id kept in the metadata. A row that never recorded an id takes this one.
 * The row can still belong to another Stripe subscription; the caller checks.
 */
async function rowForInvoice(admin: Client, ours: OurInvoice): Promise<SubscriptionRow | null> {
  const known = await findRow(admin, ours.stripeId);
  if (known) return known;
  const rowId = ours.metadata.subscription_row_id;
  if (!rowId || !UUID.test(rowId)) return null;
  const { data, error } = await admin
    .from("membership_subscriptions")
    .select("*")
    .eq("id", rowId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || data.stripe_subscription_id) return data;
  const stored = await admin
    .from("membership_subscriptions")
    .update({ stripe_subscription_id: ours.stripeId })
    .eq("id", rowId)
    .is("stripe_subscription_id", null);
  if (stored.error) throw new Error(stored.error.message);
  return { ...data, stripe_subscription_id: ours.stripeId };
}

/** Stripe took a renewal payment that no row accounts for. Reported once. */
async function unrecognizedRenewal(
  admin: Client,
  invoice: Invoice,
  ours: OurInvoice,
  settings: CommerceSettings,
  livemode: boolean | null,
): Promise<RenewalHandled> {
  const result = ignored("no-subscription");
  const earlier = await admin
    .from("membership_events")
    .select("id")
    .eq("kind", "renewal_unrecognized")
    .eq("data->>invoiceId", ours.invoiceId)
    .limit(1);
  if (earlier.error) throw new Error(earlier.error.message);
  if (earlier.data?.length) return result;
  const data = {
    invoiceId: ours.invoiceId,
    stripeSubscriptionId: ours.stripeId,
    paidCents: invoice.amount_paid ?? 0,
    userId: ours.metadata.user_id ?? null,
    livemode,
    adminEmailed: false,
  };
  const saved = await recordMembershipEvent(admin, {
    // The account may be gone, so its id is data and not a reference.
    userId: null,
    kind: UNRECOGNIZED_KIND,
    title: "Stripe charged a renewal this site has no record of",
    data,
  });
  // Stripe sends the event again, so the alert is not lost with the write.
  if (!saved) throw new Error("A charge with no record could not be saved.");
  return {
    ...result,
    // An email that does not go out is tried again by the hourly run.
    followUp: async () => {
      const event = await findAlert(admin, UNRECOGNIZED_KIND, {
        "data->>invoiceId": ours.invoiceId,
      });
      // With no event there is nothing to try again from, so it is sent all the same.
      if (!event) await notifyMembershipAdmin(settings, unrecognizedRenewalNotice(data));
      else await sendAlert(admin, event, unrecognizedRenewalNotice(data), settings);
    },
  };
}

/** A payment was recorded for a subscription this site had ended or never linked. */
async function strayRenewal(
  admin: Client,
  row: SubscriptionRow,
  ours: OurInvoice,
  order: Order,
  settings: CommerceSettings,
): Promise<void> {
  const linked = row.stripe_subscription_id === ours.stripeId;
  await insertMembershipEvent(admin, {
    userId: row.user_id,
    // The cancel retry acts on the row's own subscription, so only that one is named so.
    kind: linked ? "subscription_cancel_failed" : "renewal_unrecognized",
    subscriptionId: row.id,
    orderId: order.id,
    title: linked
      ? "A canceled renewal is still charging. Cancel it in Stripe."
      : "A second Stripe subscription is charging this account. Cancel it in Stripe.",
    data: {
      invoiceId: ours.invoiceId,
      stripeSubscriptionId: ours.stripeId,
      reason: linked ? row.cancel_reason : null,
    },
  });
  await notifyMembershipAdmin(settings, {
    subject: "A renewal that should have stopped was charged",
    lines: [
      `Stripe charged a Beacon Plus renewal that this site does not have running. The payment is recorded as order ${order.order_number} and access was given for it.`,
      `Stripe subscription: ${ours.stripeId}. Invoice: ${ours.invoiceId}.`,
      "Open the subscription in Stripe and cancel it. Refund the order if the member had canceled.",
    ],
  });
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

/**
 * What comes after a payment of monthly kept until a season: a full month, a last
 * part month whose price is Stripe's to work out, or nothing.
 */
function nextMonthlyCharge(
  row: SubscriptionRow,
  invoice: Invoice,
  paidAtIso: string,
  stopsAt: string,
): "full" | "partial" | "none" {
  const paidUntil = invoice.lines?.data?.find((line) => line.period?.end)?.period?.end;
  const anchor = (row.metadata as { trial_end?: unknown } | null)?.trial_end;
  const [next] = monthlyChargesBefore({
    nextChargeAt: paidUntil
      ? new Date(paidUntil * 1000)
      : addMonthsEastern(new Date(paidAtIso), 1),
    anchor: typeof anchor === "number" ? new Date(anchor * 1000) : null,
    seasonStartsAt: new Date(stopsAt),
    amountCents: row.renewal_amount_cents,
  }).charges;
  if (!next) return "none";
  return next.partial ? "partial" : "full";
}

async function createRenewalOrder(
  admin: Client,
  row: SubscriptionRow,
  invoice: Invoice,
  invoiceId: string,
  paidAtIso: string,
): Promise<Order> {
  const paidCents = invoice.amount_paid ?? 0;
  const billed = billedBy(invoice);
  // What was billed is what was bought, whatever the row says.
  const plan = billed?.plan ?? (row.plan as MembershipPlan);
  const changed = plan !== row.plan;
  const product = await productFor(admin, plan);
  // Monthly kept until a season: Stripe bills its last month up to that day only.
  const stopsAt = scheduledEnd(row);
  const lastPart =
    stopsAt !== null &&
    plan === "monthly" &&
    paidCents > 0 &&
    paidCents < row.renewal_amount_cents &&
    addMonthsEastern(new Date(paidAtIso), 1) > new Date(stopsAt);
  const next =
    stopsAt !== null && plan === "monthly"
      ? lastPart
        ? "none"
        : nextMonthlyCharge(row, invoice, paidAtIso, stopsAt)
      : "full";
  const expectedCents = lastPart
    ? paidCents
    : changed
      ? (billed?.amountCents ?? paidCents)
      : row.renewal_amount_cents;
  const rowListCents = lastPart
    ? paidCents
    : changed
      ? row.coupon_code
        ? product.price_cents
        : expectedCents
    : row.renewal_list_cents;
  // Strict: a failed read throws, the webhook fails and Stripe sends the event again.
  const settings = await loadMembershipSettingsStrict(admin);
  const listCents = Math.max(rowListCents, paidCents);
  const discountCents = listCents - paidCents;
  const seasonYear =
    plan === "season" ? seasonAt(new Date(paidAtIso), settings).year : null;

  // Nothing was expected and nothing was taken: the recurring coupon covered it.
  const freeByCoupon =
    expectedCents < MIN_CHARGE_CENTS && paidCents < MIN_CHARGE_CENTS;

  const context: MembershipContext = {
    kind: "membership",
    plan,
    renewal: true,
    autoRenew: next !== "none",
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
    // Null with autoRenew on: the next charge is for less than a full month.
    renewalCents: next === "full" ? row.renewal_amount_cents : null,
    summary: `${product.name} renewal`,
    ...(stopsAt ? { accessUntil: stopsAt } : {}),
    // A season pass covers its season's own dates, whatever Stripe billed for.
    ...(plan === "season" ? {} : { paidThrough: billedThrough(invoice) }),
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
  if (changed) {
    await insertMembershipEvent(admin, {
      userId: row.user_id,
      kind: "renewal_plan_mismatch",
      subscriptionId: row.id,
      orderId: created.order.id,
      title: `A renewal billed the ${plan} plan while the membership said ${row.plan}`,
      data: { invoiceId, billedPlan: plan, rowPlan: row.plan },
    });
  }
  if (paidCents !== expectedCents) {
    await insertMembershipEvent(admin, {
      userId: row.user_id,
      kind: "renewal_amount_mismatch",
      subscriptionId: row.id,
      orderId: created.order.id,
      title: "A renewal charged a different amount than expected",
      data: { invoiceId, paidCents, expectedCents },
    });
  }
  return created.order;
}

/**
 * Bring the row in line with Stripe after a paid renewal. `fresh` is false when
 * the payment was recorded earlier: a later renewal may have been declined since,
 * so then only Stripe can say the row is active.
 */
async function syncPaidRenewal(
  admin: Client,
  row: SubscriptionRow,
  orderId: string,
  paidAtIso: string,
  fresh: boolean,
): Promise<void> {
  // A cancel that got no answer can leave its reason on a renewal that still runs
  // and is paying, where it would later keep a chargeback hold from being lifted.
  // The other reasons are cancels that can still be owed.
  const stale =
    fresh && (row.cancel_reason === "customer" || row.cancel_reason === "payment_failed")
      ? { cancel_reason: null }
      : {};
  const read = await retrieveSubscription(row.stripe_subscription_id as string);
  if (!read.ok) {
    if (!fresh) throw new Error("Stripe could not read the renewed subscription.");
    // customer.subscription.updated brings the other fields.
    console.error(
      "[membership] could not read the renewed subscription",
      row.id,
    );
    await updateLive(admin, row.id, { status: "active", past_due_since: null, ...stale });
    return;
  }
  const sub = read.data as unknown as StripeSubscriptionObject;
  const periodEnd = periodEndOf(sub);
  const terms = await billingTerms(admin, row, sub);
  const declinedSince = !fresh && statusOf(sub.status) === "past_due";
  await updateLive(admin, row.id, {
    ...(declinedSince ? {} : { status: "active", past_due_since: null }),
    cancel_at_period_end: stopsAtPeriodEnd(sub) ?? false,
    ...(periodEnd ? { current_period_end: periodEnd } : {}),
    ...terms,
    ...stale,
  });
  if ((terms.plan ?? row.plan) !== "season" || !periodEnd) return;
  const membership = await loadMembershipSettings(admin);
  const year = seasonAt(new Date(paidAtIso), membership).year;
  const next = seasonWindow(year + 1, membership).startsAt;
  // Within a day and a half counts as the same calendar day.
  if (Math.abs(Date.parse(periodEnd) - next.getTime()) > 36 * 3_600_000) {
    await insertMembershipEvent(admin, {
      userId: row.user_id,
      kind: "renewal_date_off",
      subscriptionId: row.id,
      orderId,
      title: "The next season pass charge is not on the next season's first day",
      data: { nextChargeAt: periodEnd, seasonStartsAt: next.toISOString() },
    });
  }
}

/** True when Stripe still runs this subscription. A failed read counts as running. */
async function stillRuns(stripeId: string): Promise<boolean> {
  const read = await retrieveSubscription(stripeId);
  return !read.ok || statusOf(read.data.status) !== "canceled";
}

/** What Stripe has already given back of a payment, and when it last did. */
async function refundedAtStripe(
  paymentIntentId: string,
): Promise<{ cents: number; atIso: string } | null> {
  const list = await stripeRequest<{
    data?: Array<{ amount?: number; status?: string | null; created?: number }>;
  }>(`/refunds?payment_intent=${encodeURIComponent(paymentIntentId)}&limit=100`, {
    method: "GET",
  });
  if (!list.ok) throw new Error("Stripe could not list the refunds of a renewal.");
  const refunds = (list.data.data ?? []).filter(
    (r) => r.status !== "failed" && r.status !== "canceled",
  );
  const cents = refunds.reduce((sum, r) => sum + (r.amount ?? 0), 0);
  if (cents <= 0) return null;
  const last = Math.max(...refunds.map((r) => r.created ?? 0));
  return { cents, atIso: last > 0 ? iso(last) : new Date().toISOString() };
}

/**
 * Record a refund made before the renewal was recorded. Its own event found no
 * order and is not sent again. Read after the payment is recorded: a refund made
 * from then on finds the order. Null when there is nothing new.
 */
async function recordEarlierRefund(
  admin: Client,
  invoiceId: string,
): Promise<{ full: boolean; email: () => Promise<void> } | null> {
  const order = await orderForInvoice(admin, invoiceId);
  if (!order?.stripe_payment_intent_id || order.payment_status !== "paid") return null;
  const refunded = await refundedAtStripe(order.stripe_payment_intent_id);
  if (!refunded) return null;
  const result = await recordRefund(admin, order, {
    deltaCents: Math.min(refunded.cents, order.amount_cents) - order.refunded_cents,
    note: null,
    refundedAtIso: refunded.atIso,
    actor: "system",
    visibleToCustomer: true,
  });
  if (!result.applied) {
    if (result.error) throw new Error(result.error);
    return null;
  }
  return {
    full: result.full,
    email: async () => {
      const fresh = (await orderForInvoice(admin, invoiceId)) ?? order;
      await emailCustomer(admin, fresh, "E8", {
        refundDeltaCents: result.deltaCents,
        refundTotalCents: result.totalCents,
        refundedAtIso: refunded.atIso,
      });
    },
  };
}

async function handleInvoicePaid(
  admin: Client,
  event: RenewalEvent,
  settings: CommerceSettings,
  metadata: Json,
): Promise<RenewalHandled> {
  const invoice = (event.data?.object ?? {}) as Invoice;
  const ours = ourInvoice(invoice);
  if (!ours) return ignored("not-membership");
  if (invoice.billing_reason !== "subscription_cycle")
    return ignored("not-a-renewal");
  const row = await rowForInvoice(admin, ours);
  if (!row) return unrecognizedRenewal(admin, invoice, ours, settings, event.livemode ?? null);
  const { invoiceId } = ours;
  const paidAt = invoice.status_transitions?.paid_at;
  const paidAtIso = paidAt ? iso(paidAt) : eventIso(event);

  const order =
    (await orderForInvoice(admin, invoiceId)) ??
    (await createRenewalOrder(admin, row, invoice, invoiceId, paidAtIso));

  let followUp: (() => Promise<void>) | undefined;
  let recordedNow = false;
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
    if (marked.won) {
      followUp = marked.followUp;
      recordedNow = true;
    } else if (marked.error) throw new Error(marked.error);
  }

  // From here the payment is recorded, and only this call has its emails.
  let refundUnread = false;
  try {
    const refund = await recordEarlierRefund(admin, invoiceId);
    if (refund) {
      const receipt = followUp;
      followUp = async () => {
        // A full refund took the access and the review code back, so neither is announced.
        if (!refund.full) await receipt?.();
        await refund.email();
      };
    }
  } catch (err) {
    console.error(
      "[membership] earlier refund not checked",
      order.id,
      err instanceof Error ? err.message : err,
    );
    refundUnread = true;
  }

  const result: RenewalHandled = {
    handled: true,
    reason: "renewed",
    orderId: order.id,
    followUp,
    ...(refundUnread ? { retry: true } : {}),
  };
  if (row.status === "canceled" || row.stripe_subscription_id !== ours.stripeId) {
    // The row is not this subscription's to update.
    if (!recordedNow || !followUp) return result;
    const emails = followUp;
    return {
      ...result,
      followUp: async () => {
        try {
          await emails();
        } finally {
          if (await stillRuns(ours.stripeId)) await strayRenewal(admin, row, ours, order, settings);
        }
      },
    };
  }
  try {
    await syncPaidRenewal(admin, row, order.id, paidAtIso, recordedNow);
  } catch (err) {
    console.error(
      "[membership] renewal sync failed",
      row.id,
      err instanceof Error ? err.message : err,
    );
    return { ...result, retry: true };
  }
  return result;
}

async function handlePaymentFailed(
  admin: Client,
  event: RenewalEvent,
): Promise<RenewalHandled> {
  const ours = ourInvoice((event.data?.object ?? {}) as Invoice);
  if (!ours) return ignored("not-membership");
  const row = await rowForInvoice(admin, ours);
  if (!row || row.stripe_subscription_id !== ours.stripeId) return ignored("no-subscription");
  const { invoiceId } = ours;
  if (row.status === "canceled") return ignored("canceled");
  // A late retry notice for an invoice that has since been paid.
  if (await orderForInvoice(admin, invoiceId)) return ignored("already-paid");

  const pastDueSince = row.past_due_since ?? eventIso(event);
  await updateLive(admin, row.id, { status: "past_due", past_due_since: pastDueSince });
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
  const periods = await loadPeriods(admin, row.user_id);
  const { graceDays } = await loadMembershipSettings(admin);
  // With no paid window standing there is nothing for the grace days to extend.
  const graceEnd = periods.some((p) => !p.revokedAt)
    ? graceEndsAt(
        { id: row.id, originOrderId: row.origin_order_id, pastDueSince },
        periods,
        graceDays,
      )
    : null;
  // Other access can run longer than the grace days, or go on from inside them.
  const now = new Date();
  const { endsAt } = accessOutline(periods, now, graceEnd?.toISOString() ?? null);
  const until = endsAt && Date.parse(endsAt) > now.getTime() ? endsAt : null;
  const hold = await readCardHold(admin, row.user_id);
  // A suspended account has no button to update its card.
  const suspended = await isAccountSuspended(row.user_id, (task) => void task());
  const newCard = suspended
    ? hold === "open"
      ? "suspended-disputed"
      : "suspended"
    : hold === "open"
      ? "disputed"
      : hold === "lost"
          ? "blocked"
          : newCardCharges(row)
            ? "charges"
            : "off";
  return {
    handled: true,
    reason: "past-due",
    followUp: () =>
      sendMembershipEmail(admin, {
        userId: row.user_id,
        subscriptionId: row.id,
        template: "payment_failed",
        key: invoiceId,
        email: buildPaymentFailedEmail(until, newCard),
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

/**
 * Events can arrive late and out of order, so the event only says which
 * subscription changed. What is written is what Stripe says now.
 */
async function handleUpdated(
  admin: Client,
  event: RenewalEvent,
): Promise<RenewalHandled> {
  const named = (event.data?.object ?? {}) as StripeSubscriptionObject;
  const row = await subscriptionRow(admin, named);
  if (!("user_id" in row)) return row;
  if (row.status === "canceled") return ignored("canceled");
  const read = await retrieveSubscription(row.stripe_subscription_id as string);
  if (!read.ok) throw new Error("Stripe could not read the changed subscription.");
  const sub = read.data as unknown as StripeSubscriptionObject;
  // Every retry failed and Stripe keeps the subscription open without charging. It
  // sends no deleted event for that, so the renewal is ended here.
  if (sub.status === "unpaid") {
    if (!(await cancelSubscriptionNow(admin, row, "payment_failed"))) {
      throw new Error("An unpaid subscription could not be canceled at Stripe.");
    }
    return handleDeleted(admin, event);
  }
  const status = statusOf(sub.status);
  // Already over at Stripe, so this ends the way its deleted event does.
  if (status === "canceled") {
    return handleDeleted(admin, { ...event, created: sub.ended_at ?? event.created });
  }
  const periodEnd = periodEndOf(sub);
  // The grace days are counted from this date, so an older event's is not used.
  const declinedAt = named.status === "past_due" ? eventIso(event) : new Date().toISOString();
  await updateLive(admin, row.id, {
    ...(status ? { status } : {}),
    ...(status === "past_due" ? { past_due_since: row.past_due_since ?? declinedAt } : {}),
    // Paid again. A date left here would use up the next decline's grace days.
    ...(status === "active" ? { past_due_since: null } : {}),
    ...(await billingTerms(admin, row, sub)),
    cancel_at_period_end: stopsAtPeriodEnd(sub) ?? row.cancel_at_period_end,
    ...(periodEnd ? { current_period_end: periodEnd } : {}),
  });
  return { handled: true, reason: "synced" };
}

/** The hourly run stops the invoice. The owner is told, as it may be charged first. */
async function reportOpenInvoice(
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
  await notifyMembershipAdmin(null, {
    subject: "A canceled renewal may still have an invoice to charge",
    lines: [
      "A Beacon Plus renewal was canceled, and its waiting invoice could not be checked or stopped. The member may still be charged.",
      `Stripe subscription: ${row.stripe_subscription_id}. Account: ${row.user_id}.`,
      "The hourly check tries again. Open the subscription in Stripe, void any invoice that is waiting, and refund it if it was already paid.",
    ],
  });
}

async function handleDeleted(
  admin: Client,
  event: RenewalEvent,
): Promise<RenewalHandled> {
  const sub = (event.data?.object ?? {}) as StripeSubscriptionObject;
  const row = await subscriptionRow(admin, sub);
  if (!("user_id" in row)) return row;

  // past_due_since outlives an "updated" event that already marked the row canceled.
  const stopsAt = scheduledEnd(row);
  // Monthly kept until a season that has now begun. A few minutes either way.
  const reachedSeason =
    stopsAt !== null && Date.parse(row.canceled_at ?? eventIso(event)) >= Date.parse(stopsAt) - 600_000;
  const reason =
    row.cancel_reason ??
    (reachedSeason
      ? "upgrade"
      : row.renewal_held_at
        ? "admin" // Stopped by the site, so it is not put down to the member.
        : row.status === "past_due" || row.past_due_since
          ? "payment_failed"
          : "customer");
  const { error } = await admin
    .from("membership_subscriptions")
    .update({
      status: "canceled",
      canceled_at: row.canceled_at ?? eventIso(event),
      cancel_reason: reason,
      // Ended by another path than a chargeback hold, so a hold has nothing to keep.
      ...(row.cancel_reason && row.cancel_reason !== "admin" ? { renewal_held_at: null } : {}),
    })
    .eq("id", row.id);
  if (error) throw new Error(error.message);

  // We asked for this end and may not have heard the answer, so an invoice Stripe
  // had already drafted is still waiting. One with no reason of ours is left alone:
  // monthly's last short month before a season is still collected.
  if (row.status !== "canceled" && row.cancel_reason && !(await stopInvoices(sub.id as string))) {
    await reportOpenInvoice(admin, row, row.cancel_reason as CancelReason);
  }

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
  const now = new Date();
  const access = accessOutline(await loadPeriods(admin, row.user_id), now);
  // The season pass it stopped for was refunded, so nothing took its place.
  const nothingFollows =
    stopsAt !== null && access.next === null && (!access.endsAt || new Date(access.endsAt) <= now);
  if (
    (reason === "upgrade" && !nothingFollows) ||
    reason === "plan_change" ||
    reason === "refund"
  ) {
    return { handled: true, reason: "ended" };
  }
  const [season, cardHold] = await Promise.all([
    loadWaitingRenewal(admin, row.user_id, now),
    readCardHold(admin, row.user_id),
  ]);
  const membership = await loadMembershipSettings(admin);
  const boardsFreeLimit =
    isFeaturePremium(membership, "ranking-boards", now) && boardLimitsDiffer(membership.rankingBoards)
      ? membership.rankingBoards.freeLimit
      : null;
  const canPayByHand = cardHold !== null && membership.sales.enabled;
  const manualMethods = canPayByHand
    ? manualMethodWords((await loadCommerceSettings(admin)).payments)
    : "";
  return {
    handled: true,
    reason: "ended",
    followUp: () =>
      sendMembershipEmail(admin, {
        userId: row.user_id,
        subscriptionId: row.id,
        template: "membership_ended",
        key: `ended:${row.id}`,
        email: buildMembershipEndedEmail(access, now, season, cardHold, manualMethods, boardsFreeLimit),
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
