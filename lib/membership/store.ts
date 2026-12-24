/**
 * The membership reads. A failed read throws: an empty answer would say "not a
 * member", and a purchase priced on that would be wrong.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { MembershipSettings } from "./default-settings";
import type { MembershipContext, MembershipPeriod, MembershipPlan, PeriodPlan } from "./types";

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
}

/** The one live renewal an account may have, or null. */
export async function loadLiveSubscription(
  client: Client,
  userId: string,
): Promise<LiveSubscription | null> {
  const { data, error } = await client
    .from("membership_subscriptions")
    .select("id, plan, status, cancel_at_period_end, current_period_end")
    .eq("user_id", userId)
    .in("status", ["pending", "active", "past_due"])
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    id: data.id,
    plan: data.plan as MembershipPlan,
    status: data.status as LiveSubscription["status"],
    cancelAtPeriodEnd: data.cancel_at_period_end,
    currentPeriodEnd: data.current_period_end,
  };
}

/** What an order paid for a period, which upgrade credit is worked out from. */
export interface PeriodPayment {
  /** The charge, plus the credit the order itself used, less any refund. */
  netPaidCents: number;
  paidAt: string | null;
}

/** Payments by period id, for the periods that an order bought. */
export async function loadPeriodPayments(
  admin: Client,
  periods: MembershipPeriod[],
): Promise<Record<string, PeriodPayment>> {
  const orderIds = periods.flatMap((p) => (p.orderId ? [p.orderId] : []));
  const paid: Record<string, PeriodPayment> = {};
  // Chunked so a long history cannot build an oversized `.in()` list.
  for (let from = 0; from < orderIds.length; from += 100) {
    const { data, error } = await admin
      .from("orders")
      .select("id, amount_cents, refunded_cents, paid_at, context")
      .in("id", orderIds.slice(from, from + 100));
    if (error) throw new Error(error.message);
    for (const order of data ?? []) {
      const period = periods.find((p) => p.orderId === order.id);
      if (!period) continue;
      const context = order.context as unknown as Partial<MembershipContext> | null;
      const creditUsed = context?.kind === "membership" ? (context.creditCents ?? 0) : 0;
      paid[period.id] = {
        netPaidCents: Math.max(0, order.amount_cents + creditUsed - order.refunded_cents),
        paidAt: order.paid_at ?? null,
      };
    }
  }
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
