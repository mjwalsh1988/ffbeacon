/**
 * The membership reads. A failed read throws: an empty answer would say "not a
 * member", and a purchase priced on that would be wrong.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { stripeMode } from "@/lib/stripe/client";
import type { MembershipSettings } from "./default-settings";
import { loadUsedReviews } from "./perk-codes";
import { includesFreeReview } from "./perks";
import { readReviewPrices } from "./review-prices";
import { scheduledEnd } from "./season-switch";
import { loadMembershipSettingsStrict } from "./settings";
import type {
  CreditDispute,
  MembershipContext,
  MembershipPeriod,
  MembershipPlan,
  PeriodPlan,
} from "./types";

type Client = SupabaseClient<Database>;
type PeriodRow = Database["public"]["Tables"]["membership_periods"]["Row"];

export function toPeriod(row: PeriodRow): MembershipPeriod {
  return {
    id: row.id,
    userId: row.user_id,
    plan: row.plan as PeriodPlan,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    seasonYear: row.season_year,
    source: row.source as MembershipPeriod["source"],
    orderId: row.order_id,
    subscriptionId: row.subscription_id,
    revokedAt: row.revoked_at,
    revokedReason: row.revoked_reason as MembershipPeriod["revokedReason"],
  };
}

/** An account's periods, and what identifies that exact set of rows. */
export interface PeriodBasis {
  periods: MembershipPeriod[];
  count: number;
  /**
   * The latest updated_at as the database wrote it, to the microsecond; null with
   * no rows. Kept as text, because a Date would drop the microseconds.
   */
  updatedAt: string | null;
}

/**
 * One account's periods, latest end first. Not paged: an account gains at most
 * about one row a month, so 500 is decades of history and under the row cap.
 */
export async function loadPeriodBasis(client: Client, userId: string): Promise<PeriodBasis> {
  const { data, error } = await client
    .from("membership_periods")
    .select("*")
    .eq("user_id", userId)
    .order("ends_at", { ascending: false })
    .order("id")
    .limit(500);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  let updatedAt: string | null = null;
  for (const row of rows) {
    // One format and one zone, so text order is time order.
    if (row.updated_at && (updatedAt === null || row.updated_at > updatedAt)) {
      updatedAt = row.updated_at;
    }
  }
  return { periods: rows.map(toPeriod), count: rows.length, updatedAt };
}

export async function loadPeriods(client: Client, userId: string): Promise<MembershipPeriod[]> {
  return (await loadPeriodBasis(client, userId)).periods;
}

export interface LiveSubscription {
  id: string;
  plan: MembershipPlan;
  status: "pending" | "active" | "past_due";
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  /** What the next renewal charges. */
  renewalCents: number;
  /** The date Stripe counts the renewals from; null when it was not kept. */
  billingAnchor: string | null;
  /** When a monthly renewal kept until a season is set to stop, else null. */
  endsAt: string | null;
  /** The site stopped it for an open chargeback, and may turn it back on. */
  held?: boolean;
}

/** The one live renewal an account may have, or null. */
export async function loadLiveSubscription(
  client: Client,
  userId: string,
): Promise<LiveSubscription | null> {
  const { data, error } = await client
    .from("membership_subscriptions")
    .select(
      "id, plan, status, cancel_at_period_end, current_period_end, renewal_amount_cents, renewal_held_at, metadata",
    )
    .eq("user_id", userId)
    .in("status", ["pending", "active", "past_due"])
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  // The trial the renewal was set up with ends on its first charge.
  const anchor = (data.metadata as { trial_end?: unknown } | null | undefined)?.trial_end;
  return {
    id: data.id,
    plan: data.plan as MembershipPlan,
    status: data.status as LiveSubscription["status"],
    cancelAtPeriodEnd: data.cancel_at_period_end,
    currentPeriodEnd: data.current_period_end,
    renewalCents: data.renewal_amount_cents,
    billingAnchor: typeof anchor === "number" ? new Date(anchor * 1000).toISOString() : null,
    endsAt: scheduledEnd(data),
    held: !!data.renewal_held_at,
  };
}

/** What an order paid for a period, which upgrade credit is worked out from. */
export interface PeriodPayment {
  /**
   * What was paid for the time: the charge plus the credit the order itself used,
   * less a review bought with it and any refund. Zero once another order was
   * credited for the period, and while a chargeback is open on the payment: money
   * the bank may take back buys no credit (owner decision, 2026-12-24). Credit the
   * order itself used is left out when a payment behind it has an open or a lost one.
   */
  netPaidCents: number;
  paidAt: string | null;
  /** The disputed payments netPaidCents already leaves out; absent when none. */
  disputes?: CreditDispute[];
  /** The value of the team review this payment included, set once it is used. */
  usedReviewCents?: number;
}

interface PeriodOrder {
  id: string;
  amount_cents: number;
  refunded_cents: number;
  paid_at: string | null;
  payment_status: string;
  dispute_status: string | null;
  livemode: boolean | null;
  context: Partial<MembershipContext> | null;
}

/** The same rule as open-chargebacks.ts: the other Stripe mode never counts. */
const disputeOf = (order: PeriodOrder): "open" | "lost" | null =>
  (order.dispute_status === "open" || order.dispute_status === "lost") &&
  stripeMode(order.livemode) !== "other"
    ? order.dispute_status
    : null;

/** The orders that bought these periods. */
async function readPeriodOrders(
  admin: Client,
  periods: MembershipPeriod[],
): Promise<PeriodOrder[]> {
  const orderIds = periods.flatMap((p) => (p.orderId ? [p.orderId] : []));
  const orders: PeriodOrder[] = [];
  // Chunked so a long history cannot build an oversized `.in()` list.
  for (let from = 0; from < orderIds.length; from += 100) {
    const { data, error } = await admin
      .from("orders")
      .select(
        "id, amount_cents, refunded_cents, paid_at, payment_status, dispute_status, livemode, context",
      )
      .in("id", orderIds.slice(from, from + 100));
    if (error) throw new Error(error.message);
    orders.push(...((data ?? []) as unknown as PeriodOrder[]));
  }
  return orders;
}

/**
 * Periods whose unused time an order was already credited for, by period id. Most
 * were ended by that order, but one it left running still reads as paid for. An
 * order that was refunded gave its credit back.
 */
function creditedPeriods(orders: PeriodOrder[]): Map<string, string> {
  const credited = new Map<string, string>();
  for (const { id, payment_status: status, context } of orders) {
    if (status === "refunded" || context?.kind !== "membership") continue;
    if (!context.creditCents) continue;
    for (const periodId of context.replacesPeriodIds ?? []) credited.set(periodId, id);
  }
  return credited;
}

/** Order ids whose money is in a credit, and which of them have a dispute. */
interface CreditSources {
  all: string[];
  open: string[];
  lost: string[];
}

/**
 * The orders whose money paid for these periods: the ones that bought them, and the
 * ones whose credit those orders used in turn. `known` holds the disputes the credit
 * was worked out around. An order none of whose money is in it is passed over, with
 * everything behind it, and a partly lost one is not named again while what the bank
 * took back is the same.
 */
function ordersBehind(
  periodIds: string[],
  known: CreditDispute[] | undefined,
  periods: MembershipPeriod[],
  orders: PeriodOrder[],
): CreditSources {
  const found: CreditSources = { all: [], open: [], lost: [] };
  const seen = new Set<string>();
  const walk = (ids: string[], around: CreditDispute[]) => {
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      const orderId = periods.find((p) => p.id === id)?.orderId;
      const order = orders.find((o) => o.id === orderId);
      if (!order) continue;
      const counted = around.find((d) => d.orderId === order.id);
      if (counted?.lostCents === null) continue;
      found.all.push(order.id);
      const dispute = disputeOf(order);
      if (dispute === "open") found.open.push(order.id);
      if (dispute === "lost" && counted?.lostCents !== order.refunded_cents) {
        found.lost.push(order.id);
      }
      const { context } = order;
      if (!context?.creditCents) continue;
      // What the outer price left out stays out, beside what this order's own did.
      const left = around.filter((d) => d.lostCents === null);
      walk(context.replacesPeriodIds ?? [], [...left, ...(context.creditDisputes ?? [])]);
    }
  };
  walk(periodIds, known ?? []);
  return found;
}

/**
 * The disputed payments behind the credit of an order, by order id, less the ones
 * its price already left out. `periods` is all the account has.
 */
export async function loadDisputedCredit(
  admin: Client,
  periods: MembershipPeriod[],
  context: Pick<MembershipContext, "replacesPeriodIds" | "creditDisputes">,
): Promise<{ open: string[]; lost: string[] }> {
  const { replacesPeriodIds, creditDisputes } = context;
  if (replacesPeriodIds.length === 0) return { open: [], lost: [] };
  const orders = await readPeriodOrders(admin, periods);
  return ordersBehind(replacesPeriodIds, creditDisputes, periods, orders);
}

/** The same as creditedPeriods, read for one account's periods. */
export async function loadCreditedPeriods(
  admin: Client,
  periods: MembershipPeriod[],
): Promise<Map<string, string>> {
  return creditedPeriods(await readPeriodOrders(admin, periods));
}

/**
 * The part of a payment that bought a review add-on. An upgrade never credits it
 * and never switches its code off, used or not: the review stays the customer's.
 * With a discount it is the add-on's share of the price, rounded up.
 */
function addOnPaidCents(context: Partial<MembershipContext>, chargedCents: number): number {
  const addOn = context.reviewAddOnCents ?? 0;
  if (addOn <= 0) return 0;
  const price = (context.listCents ?? 0) - (context.seasonReductionCents ?? 0) + addOn;
  // A membership that is free by coupon leaves only the add-on to pay for.
  if (context.freeByCoupon || price <= 0) return chargedCents;
  return Math.min(chargedCents, Math.ceil((chargedCents * addOn) / price));
}

/**
 * Adds the value of each used included review to the payment that included it. A
 * review bought as an add-on is left out, because its price is already off
 * netPaidCents, and a membership that is free by coupon includes none.
 */
async function addUsedReviews(
  admin: Client,
  periods: MembershipPeriod[],
  orders: PeriodOrder[],
  paid: Record<string, PeriodPayment>,
): Promise<void> {
  const including = orders.flatMap((order) => {
    const { context } = order;
    const period = periods.find((p) => p.orderId === order.id);
    const kind = context?.includedReview;
    if (!period || period.revokedAt || !kind || !includesFreeReview(context)) return [];
    return paid[period.id]?.netPaidCents > 0 ? [{ orderId: order.id, periodId: period.id, kind }] : [];
  });
  const used = await loadUsedReviews(
    admin,
    including.map((i) => i.orderId),
  );
  if (used.size === 0) return;
  const prices = [...used.values()].includes(null)
    ? await readReviewPrices(admin, await loadMembershipSettingsStrict(admin))
    : null;
  for (const { orderId, periodId, kind } of including) {
    if (!used.has(orderId)) continue;
    const cents = used.get(orderId) ?? prices?.[kind] ?? 0;
    if (cents > 0) paid[periodId].usedReviewCents = cents;
  }
}

/** The used reviews these periods came with, by the order that bought the period. */
export async function loadUsedIncludedReviews(
  admin: Client,
  periods: MembershipPeriod[],
): Promise<Map<string, number | null>> {
  const orders = await readPeriodOrders(admin, periods);
  return loadUsedReviews(
    admin,
    orders.filter((o) => includesFreeReview(o.context)).map((o) => o.id),
  );
}

/** Payments by period id, for the periods that an order bought. */
export async function loadPeriodPayments(
  admin: Client,
  periods: MembershipPeriod[],
): Promise<Record<string, PeriodPayment>> {
  const orders = await readPeriodOrders(admin, periods);
  const credited = creditedPeriods(orders);
  const paid: Record<string, PeriodPayment> = {};
  for (const order of orders) {
    const period = periods.find((p) => p.orderId === order.id);
    if (!period) continue;
    const context = order.context?.kind === "membership" ? order.context : {};
    const carried = context.creditCents ?? 0;
    const carriedIds = carried > 0 ? (context.replacesPeriodIds ?? []) : [];
    const behind = ordersBehind(carriedIds, context.creditDisputes, periods, orders);
    // How much of the credit each of them made up was not kept, so all of it goes.
    const standing = behind.open.length + behind.lost.length === 0;
    const dispute = disputeOf(order);
    const disputes: CreditDispute[] = [
      ...(dispute
        ? [{ orderId: order.id, lostCents: dispute === "lost" ? order.refunded_cents : null }]
        : []),
      ...(standing ? [] : behind.all.map((orderId) => ({ orderId, lostCents: null }))),
    ];
    const charged = order.amount_cents + (standing ? carried : 0);
    const forTime = charged - addOnPaidCents(context, charged) - order.refunded_cents;
    paid[period.id] = {
      netPaidCents: credited.has(period.id) || dispute === "open" ? 0 : Math.max(0, forTime),
      paidAt: order.paid_at ?? null,
      ...(disputes.length > 0 ? { disputes } : {}),
    };
  }
  await addUsedReviews(admin, periods, orders, paid);
  return paid;
}

/** The live price of the review a season pass includes, or null when not sold. */
export async function readBasicReviewPriceCents(
  admin: Client,
  settings: MembershipSettings,
): Promise<number | null> {
  const { data, error } = await admin
    .from("products")
    .select("price_cents")
    .eq("slug", settings.perks.season)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.price_cents ?? null;
}
