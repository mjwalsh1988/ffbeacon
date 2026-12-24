/**
 * The reads behind the membership analytics page. Service role only. Every read
 * that can pass 1,000 rows is paged over an order that ends in a unique column,
 * and a failed read throws, so a figure is never worked out from part of a table.
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { REDEEMING_STATUSES } from "@/lib/commerce/coupons";
import type { Database } from "@/lib/database.types";
import { fetchAllRows, fetchAllRowsInChunks } from "@/lib/supabase/fetch-all";
import type { AnalyticsData, AnalyticsOrder } from "./analytics";
import { toPeriod } from "./store";

type Client = SupabaseClient<Database>;

export const RECENT_LIMIT = 50;

/** The event kinds the monthly figures are counted from. */
const MOVEMENT_KINDS = [
  "payment_failed",
  "renewal_turned_off",
  "renewal_turned_on",
  "subscription_canceled",
  "subscription_ended",
  "plan_changed",
];

export async function loadAnalyticsData(admin: Client): Promise<AnalyticsData> {
  const [orders, subscriptions, periods, events, coupons] = await Promise.all([
    fetchAllRows("membership orders", (from, to) =>
      admin
        .from("orders")
        .select(
          "id, user_id, amount_cents, refunded_cents, payment_method, payment_status, paid_at, refunded_at, livemode, stripe_invoice_id, context",
        )
        .eq("context->>kind", "membership")
        .in("payment_status", ["paid", "refunded"])
        .order("id")
        .range(from, to),
    ),
    fetchAllRows("membership subscriptions", (from, to) =>
      admin
        .from("membership_subscriptions")
        .select(
          "id, user_id, plan, status, cancel_at_period_end, current_period_end, renewal_amount_cents, livemode, origin_order_id, past_due_since, canceled_at, cancel_reason, renewal_held_at, metadata",
        )
        .order("id")
        .range(from, to),
    ),
    fetchAllRows("membership periods", (from, to) =>
      admin.from("membership_periods").select("*").order("id").range(from, to),
    ),
    fetchAllRows("membership events", (from, to) =>
      admin
        .from("membership_events")
        .select("id, kind, actor, user_id, subscription_id, order_id, data, created_at")
        .in("kind", MOVEMENT_KINDS)
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    fetchAllRows("review codes", (from, to) =>
      admin
        .from("coupons")
        .select("id, source_order_id, is_active, expires_at")
        .not("source_order_id", "is", null)
        .order("id")
        .range(from, to),
    ),
  ]);

  const redeemed = await fetchAllRowsInChunks(
    "review code redemptions",
    coupons.map((c) => c.id),
    (chunk, from, to) =>
      admin
        .from("orders")
        .select("id, coupon_id")
        .in("coupon_id", chunk)
        .in("payment_status", [...REDEEMING_STATUSES])
        .order("id")
        .range(from, to),
  );
  const used = new Set(redeemed.map((o) => o.coupon_id));

  return {
    orders: orders as unknown as AnalyticsOrder[],
    subscriptions,
    periods: periods.map(toPeriod),
    events,
    codes: coupons.map((c) => ({
      id: c.id,
      source_order_id: c.source_order_id as string,
      is_active: c.is_active,
      expires_at: c.expires_at,
      used: used.has(c.id),
    })),
  };
}

export interface RecentEvent {
  id: string;
  user_id: string | null;
  order_id: string | null;
  subscription_id: string | null;
  actor: string;
  /** With the title, what eventWords puts in plain words. */
  kind: string;
  title: string;
  note: string | null;
  data: unknown;
  created_at: string;
}

/** The latest events, newest first. Capped on purpose. */
export async function loadRecentEvents(admin: Client): Promise<RecentEvent[]> {
  const { data, error } = await admin
    .from("membership_events")
    .select("id, user_id, order_id, subscription_id, actor, kind, title, note, data, created_at")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(RECENT_LIMIT);
  if (error) throw new Error(error.message);
  return data ?? [];
}
