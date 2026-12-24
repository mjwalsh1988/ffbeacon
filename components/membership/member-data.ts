/**
 * The membership page's reads of the reader's own rows. Every function takes the
 * signed-in (session) client, so RLS scopes it, and names the user id as well.
 * A failed read throws: an empty answer would say "not a member". The payments
 * list alone says that it failed, so the rest of the page still opens.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { laterStartSentence } from "@/lib/commerce/describe";
import type { OrderContext, PaymentStatus } from "@/lib/commerce/types";
import { hasAccess } from "@/lib/membership/periods";
import { loadRenewalUnderway } from "@/lib/membership/renewing";
import { scheduledEnd } from "@/lib/membership/season-switch";
import { loadMembershipSettings } from "@/lib/membership/settings";
import type { MembershipPeriod, MembershipPlan, IncludedReview } from "@/lib/membership/types";
import { createAdminClient } from "@/lib/supabase/server";
import type { MemberSubscription, WaitingOrder } from "./member-state";

type Client = SupabaseClient<Database>;

export const PAYMENTS_PAGE_SIZE = 10;

/** The live renewal, or else the latest canceled one. */
export async function readMemberSubscription(
  session: Client,
  userId: string,
): Promise<MemberSubscription | null> {
  const { data, error } = await session
    .from("membership_subscriptions")
    .select(
      "id, plan, status, cancel_at_period_end, current_period_end, renewal_amount_cents, origin_order_id, cancel_reason, past_due_since, renewal_held_at, metadata",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(20);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  const row = rows.find((r) => r.status !== "canceled") ?? rows[0];
  if (!row) return null;
  return {
    id: row.id,
    plan: row.plan as MembershipPlan,
    status: row.status as MemberSubscription["status"],
    cancelAtPeriodEnd: row.cancel_at_period_end,
    currentPeriodEnd: row.current_period_end,
    renewalAmountCents: row.renewal_amount_cents,
    originOrderId: row.origin_order_id,
    cancelReason: row.cancel_reason,
    pastDueSince: row.past_due_since,
    held: !!row.renewal_held_at,
    // A held renewal charges nothing up to that day either.
    stopsAt: row.renewal_held_at && row.cancel_at_period_end ? null : scheduledEnd(row),
  };
}

/**
 * True in the hour or so after a renewal date, while access is on and its payment
 * is not recorded yet. The same answer the paywall and the ads use.
 */
export async function readRenewing(
  session: Client,
  userId: string,
  periods: MembershipPeriod[],
  subscription: MemberSubscription | null,
  now: Date,
): Promise<boolean> {
  if (subscription?.status !== "active" || hasAccess(periods, now)) return false;
  try {
    return await loadRenewalUnderway(
      session,
      userId,
      periods,
      () => loadMembershipSettings(createAdminClient()),
      now,
    );
  } catch (err) {
    console.error("[membership] renewal check failed", err instanceof Error ? err.message : err);
    return false;
  }
}

export async function readWaitingOrder(
  session: Client,
  userId: string,
): Promise<WaitingOrder | null> {
  const { data, error } = await session
    .from("orders")
    .select("id, order_number, customer_reported_paid_at, created_at, context")
    .eq("user_id", userId)
    .eq("product_snapshot->>intake_form", "membership")
    .in("payment_method", ["paypal", "venmo"])
    .in("payment_status", ["unpaid", "awaiting_confirmation"])
    .order("created_at", { ascending: false })
    .order("id")
    .limit(1);
  if (error) throw new Error(error.message);
  const row = data?.[0];
  return row
    ? {
        id: row.id,
        number: row.order_number,
        reportedAt: row.customer_reported_paid_at,
        laterStart: laterStartSentence({
          created_at: row.created_at,
          context: row.context as unknown as OrderContext,
        }),
      }
    : null;
}

export interface PeriodOrder {
  method: string;
  amountCents: number;
  includedReview: IncludedReview | null;
  reductionCents: number;
  freeByCoupon: boolean;
}

/** The orders that bought the account's periods, by order id. */
export async function readPeriodOrders(
  session: Client,
  userId: string,
  orderIds: string[],
): Promise<Record<string, PeriodOrder>> {
  const found: Record<string, PeriodOrder> = {};
  // Chunked so a long history cannot build an oversized `.in()` list.
  for (let from = 0; from < orderIds.length; from += 100) {
    const { data, error } = await session
      .from("orders")
      .select(
        "id, payment_method, amount_cents, included:context->>includedReview, reduction:context->>seasonReductionCents, free:context->>freeByCoupon",
      )
      .eq("user_id", userId)
      .in("id", orderIds.slice(from, from + 100));
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as unknown as Array<{
      id: string;
      payment_method: string;
      amount_cents: number;
      included: string | null;
      reduction: string | null;
      free: string | null;
    }>) {
      found[row.id] = {
        method: row.payment_method,
        amountCents: row.amount_cents,
        includedReview:
          row.included === "basic" || row.included === "premium" ? row.included : null,
        reductionCents: Number(row.reduction ?? 0),
        freeByCoupon: row.free === "true",
      };
    }
  }
  return found;
}

export interface MembershipOrderRow {
  id: string;
  order_number: string;
  amount_cents: number;
  refunded_cents: number;
  payment_status: PaymentStatus;
  created_at: string;
  summary: string | null;
}

export interface MembershipPayments {
  rows: MembershipOrderRow[];
  total: number;
  /** The page read, which is the last one when the page asked for is past it. */
  page: number;
  failed: boolean;
}

/** PostgREST's answer to a range that starts past the last row. */
const PAST_THE_END = "PGRST103";

/** One page of membership orders, newest first. */
export async function readMembershipPayments(
  session: Client,
  userId: string,
  page: number,
): Promise<MembershipPayments> {
  const from = (page - 1) * PAYMENTS_PAGE_SIZE;
  const to = from + PAYMENTS_PAGE_SIZE - 1;
  const { data, count, error } = await session
    .from("orders")
    .select(
      "id, order_number, amount_cents, refunded_cents, payment_status, created_at, summary:context->>summary",
      { count: "exact" },
    )
    .eq("user_id", userId)
    .eq("product_snapshot->>intake_form", "membership")
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, to);
  const rows = (data ?? []) as unknown as MembershipOrderRow[];
  const pastEnd = page > 1 && (error ? error.code === PAST_THE_END : rows.length === 0);
  if (pastEnd) {
    const all = await session
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("product_snapshot->>intake_form", "membership");
    if (!all.error) {
      const last = Math.max(1, Math.ceil((all.count ?? 0) / PAYMENTS_PAGE_SIZE));
      // Always an earlier page, so this ends even if rows change between reads.
      return readMembershipPayments(session, userId, Math.min(last, page - 1));
    }
    console.error("[membership] payments count failed", all.error.message);
    return { rows: [], total: 0, page, failed: true };
  }
  if (error) {
    console.error("[membership] payments read failed", error.message);
    return { rows: [], total: 0, page, failed: true };
  }
  return { rows, total: count ?? 0, page, failed: false };
}

/** The reader's orders that used review codes, by order number. */
export async function readUsedOrders(
  session: Client,
  userId: string,
  numbers: string[],
): Promise<Record<string, { id: string; createdAt: string }>> {
  if (numbers.length === 0) return {};
  const { data, error } = await session
    .from("orders")
    .select("id, order_number, created_at")
    .eq("user_id", userId)
    .in("order_number", numbers.slice(0, 100));
  if (error) throw new Error(error.message);
  return Object.fromEntries(
    (data ?? []).map((o) => [o.order_number, { id: o.id, createdAt: o.created_at }]),
  );
}
