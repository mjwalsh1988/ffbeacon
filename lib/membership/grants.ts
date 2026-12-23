/**
 * Giving and taking away access for an order.
 *
 * One period per order (a unique index), so running a grant twice is safe. An
 * upgrade revokes the periods it replaces before its own window is worked out,
 * which is what lets the new one start now. The order's context then records the
 * window that was really granted, which the receipt and the order page read.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { membershipSummary } from "@/lib/commerce/describe";
import { isMembershipContext, type Order } from "@/lib/commerce/types";
import { insertMembershipEvent } from "./events";
import { deactivateUnusedPerkCodes } from "./perk-codes";
import { nextPeriodWindow } from "./periods";
import { seasonWindow } from "./seasons";
import { loadMembershipSettings } from "./settings";
import { loadPeriods, toPeriod } from "./store";
import { cancelRenewalForOrder } from "./stripe";
import type { MembershipContext, MembershipPeriod } from "./types";

type Client = SupabaseClient<Database>;

async function periodForOrder(admin: Client, orderId: string): Promise<MembershipPeriod | null> {
  const { data, error } = await admin
    .from("membership_periods")
    .select("*")
    .eq("order_id", orderId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toPeriod(data) : null;
}

export async function grantPeriodForOrder(admin: Client, order: Order): Promise<MembershipPeriod> {
  const context = order.context;
  const userId = order.user_id;
  if (!isMembershipContext(context) || order.payment_status !== "paid" || !order.paid_at) {
    throw new Error("Only a paid membership order can be granted.");
  }
  if (!userId) throw new Error("The order has no account.");

  const existing = await periodForOrder(admin, order.id);
  if (existing) return existing;

  if (context.replacesPeriodIds.length > 0) {
    const { error } = await admin
      .from("membership_periods")
      .update({ revoked_at: order.paid_at, revoked_reason: "upgrade" })
      .in("id", context.replacesPeriodIds)
      .eq("user_id", userId)
      .is("revoked_at", null);
    if (error) throw new Error(error.message);
  }

  const settings = await loadMembershipSettings(admin);
  const window = nextPeriodWindow({
    plan: context.plan,
    periods: await loadPeriods(admin, userId),
    paidAt: new Date(order.paid_at),
    settings,
    seasonYear: context.seasonYear,
  });

  const { data, error } = await admin
    .from("membership_periods")
    .insert({
      user_id: userId,
      plan: context.plan,
      starts_at: window.startsAt.toISOString(),
      ends_at: window.endsAt.toISOString(),
      season_year: window.seasonYear,
      source: "order",
      order_id: order.id,
      subscription_id: order.subscription_id,
    })
    .select("*")
    .single();
  if (error?.code === "23505") {
    const row = await periodForOrder(admin, order.id);
    if (row) return row;
  }
  if (error || !data) throw new Error(error?.message ?? "The period was not written.");
  const period = toPeriod(data);

  const granted: MembershipContext = {
    ...context,
    windowStartsAt: period.startsAt,
    windowEndsAt: period.endsAt,
    // A season renews on the next season's first day, the other plans at the end.
    renewsAt: !context.autoRenew
      ? null
      : context.plan === "season" && window.seasonYear !== null
        ? seasonWindow(window.seasonYear + 1, settings).startsAt.toISOString()
        : period.endsAt,
    summary: membershipSummary(context.plan, period.startsAt, period.endsAt),
  };
  const { error: contextError } = await admin
    .from("orders")
    .update({ context: granted as unknown as JsonColumn })
    .eq("id", order.id);
  if (contextError) {
    console.error("[membership] context write failed", order.id, contextError.message);
  }

  await insertMembershipEvent(admin, {
    userId,
    kind: "period_granted",
    orderId: order.id,
    periodId: period.id,
    subscriptionId: order.subscription_id,
    title: `${granted.summary} granted`,
    data: {
      plan: context.plan,
      renewal: context.renewal,
      replaced: context.replacesPeriodIds,
      amountCents: order.amount_cents,
    },
  });
  return period;
}

/**
 * A full refund or a lost chargeback: the access stops, and an included review
 * code not yet used stops with it. Never throws, so a refund is never undone by it.
 */
export async function revokePeriodForOrder(
  admin: Client,
  orderId: string,
  reason: "refund" | "dispute",
  atIso: string,
): Promise<void> {
  try {
    const { data, error } = await admin
      .from("membership_periods")
      .update({ revoked_at: atIso, revoked_reason: reason })
      .eq("order_id", orderId)
      .is("revoked_at", null)
      .select("id, user_id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (data) {
      await insertMembershipEvent(admin, {
        userId: data.user_id,
        kind: "period_revoked",
        orderId,
        periodId: data.id,
        title: reason === "refund" ? "Access ended by a refund" : "Access ended by a chargeback",
      });
    }
    await deactivateUnusedPerkCodes(admin, [orderId]);
  } catch (err) {
    console.error("[membership] revoke failed", orderId, err instanceof Error ? err.message : err);
  }
  await cancelRenewalForOrder(admin, orderId);
}
