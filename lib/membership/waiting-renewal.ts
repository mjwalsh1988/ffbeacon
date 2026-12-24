/**
 * The renewal of a season pass bought ahead, while monthly runs until the season:
 * the buyer kept it (monthlyEnding on the pass's order), or bought it after the pass,
 * and it stops for the pass (monthlyStopsForPass in stripe.ts). An account has one
 * live renewal, so the pass's own is not set up until monthly has stopped
 * (startWaitingRenewals in maintenance.ts). Until then only the order says it is
 * coming, and this is the one place that reads it.
 *
 * Canceling monthly leaves this renewal on (owner decision, 2026-12-23): the
 * member is told so, with its date and amount, and can stop it too, in the same
 * step or later. Stopping it never touches the pass already paid for.
 *
 * `loadWaitingRenewal` takes the session client as well: the reader's own orders,
 * periods and subscriptions are all it reads. A signed-in account may select only
 * some columns of orders (OWNER_ORDER_COLUMNS in lib/commerce/orders.ts), and
 * naming any other one, such as subscription_id, fails the whole read. A renewal
 * already set up is found by its origin_order_id instead, which is written with
 * the renewal's row and before the order is linked to it.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { stripeMode } from "@/lib/stripe/client";
import { insertMembershipEvent } from "./events";
import { scheduledEnd } from "./season-switch";
import { cancelRenewal, type Actor, type SubscriptionRow } from "./stripe";
import type { MembershipContext } from "./types";

type Client = SupabaseClient<Database>;

/** Which renewals a cancel is for. "current" is the live one, and nothing else. */
export const CANCEL_SCOPES = ["current", "season", "both"] as const;
export type CancelScope = (typeof CANCEL_SCOPES)[number];

export interface WaitingRenewal {
  orderId: string;
  /** ISO instant of the first charge. */
  renewsAt: string;
  /** Null when the order did not keep the amount. */
  amountCents: number | null;
}

const LIVE = ["pending", "active", "past_due"];

/**
 * Monthly bought after this pass, set to stop by the day it starts. One that has
 * ended still counts, because the pass's renewal is set up by the next hourly run.
 */
function stopsForPass(
  monthly: Pick<SubscriptionRow, "id" | "plan" | "status" | "created_at" | "metadata">,
  order: { paid_at: string | null; context: MembershipContext },
): boolean {
  const { windowStartsAt, replacesSubscriptionId } = order.context;
  const stops = scheduledEnd(monthly);
  if (monthly.plan !== "monthly" || monthly.id === replacesSubscriptionId) return false;
  if (!stops || !windowStartsAt || Date.parse(stops) > Date.parse(windowStartsAt)) return false;
  return (
    LIVE.includes(monthly.status) ||
    (order.paid_at !== null && Date.parse(monthly.created_at) > Date.parse(order.paid_at))
  );
}

/** The season pass renewal still to be set up, or null. Throws on a failed read. */
export async function loadWaitingRenewal(
  client: Client,
  userId: string,
  now: Date = new Date(),
): Promise<WaitingRenewal | null> {
  const orders = await client
    .from("orders")
    .select("id, context, livemode, paid_at")
    .eq("user_id", userId)
    .eq("context->>kind", "membership")
    .eq("context->>plan", "season")
    .eq("payment_status", "paid")
    .eq("payment_method", "stripe")
    .order("paid_at", { ascending: false })
    .order("id")
    .limit(100);
  if (orders.error) throw new Error(orders.error.message);
  const candidates = (orders.data ?? []).filter((order) => {
    const context = order.context as unknown as MembershipContext;
    return (
      context.autoRenew &&
      // The order of a renewal's own charge: that renewal is already set up.
      !context.renewal &&
      context.renewsAt !== null &&
      Date.parse(context.renewsAt) > now.getTime() &&
      stripeMode(order.livemode) !== "other"
    );
  });
  if (candidates.length === 0) return null;

  const [periods, subscriptions] = await Promise.all([
    client
      .from("membership_periods")
      .select("order_id, revoked_at")
      .eq("user_id", userId)
      .in(
        "order_id",
        candidates.map((order) => order.id),
      ),
    client
      .from("membership_subscriptions")
      .select("id, plan, status, origin_order_id, created_at, metadata")
      .eq("user_id", userId)
      .limit(500),
  ]);
  if (periods.error) throw new Error(periods.error.message);
  if (subscriptions.error) throw new Error(subscriptions.error.message);
  const renewals = subscriptions.data ?? [];
  // Another plan bought since takes the place of this renewal.
  if (renewals.some((r) => LIVE.includes(r.status) && r.plan !== "monthly")) return null;

  const order = candidates.find(({ id, paid_at, context: json }) => {
    const context = json as unknown as MembershipContext;
    return (
      (context.monthlyEnding?.choice === "until-season" ||
        renewals.some((r) => stopsForPass(r, { paid_at, context }))) &&
      !renewals.some((r) => r.origin_order_id === id) &&
      (periods.data ?? []).some((p) => p.order_id === id && !p.revoked_at)
    );
  });
  if (!order) return null;
  const context = order.context as unknown as MembershipContext;
  return {
    orderId: order.id,
    renewsAt: context.renewsAt as string,
    amountCents: context.renewalCents,
  };
}

/**
 * Turn the waiting renewal off for good. The order is what every later run reads,
 * so once it says no renewal none can be made from it. A run that read the order
 * a moment earlier has written its row by the time it is looked for here, or
 * reads the order again after writing it (createSubscriptionForOrder).
 */
export async function stopWaitingRenewal(
  admin: Client,
  userId: string,
  orderId: string,
  by: Actor,
): Promise<boolean> {
  try {
    const read = await admin
      .from("orders")
      .select("context")
      .eq("id", orderId)
      .eq("user_id", userId)
      .maybeSingle();
    if (read.error) throw new Error(read.error.message);
    if (!read.data) return false;
    const context = {
      ...(read.data.context as unknown as MembershipContext),
      autoRenew: false,
      renewsAt: null,
      renewalCents: null,
    };
    const { error } = await admin
      .from("orders")
      .update({ context: context as unknown as JsonColumn })
      .eq("id", orderId)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);

    const made = await admin
      .from("membership_subscriptions")
      .select("*")
      .eq("origin_order_id", orderId)
      .in("status", LIVE)
      .maybeSingle();
    if (made.error) throw new Error(made.error.message);
    if (made.data && !(await cancelRenewal(admin, made.data, by)).ok) return false;
  } catch (err) {
    console.error(
      "[membership] season renewal not stopped",
      orderId,
      err instanceof Error ? err.message : err,
    );
    return false;
  }
  await insertMembershipEvent(admin, {
    userId,
    kind: "season_renewal_stopped",
    orderId,
    title: "The season pass renewal was turned off before it was set up",
    ...by,
  });
  return true;
}
