/**
 * The gap between a renewal date and its payment.
 *
 * Stripe can hold a renewal invoice as a draft for about an hour before it
 * charges, and the payment is recorded only when its event arrives. For that
 * short time a member in good standing has no paid period. This is the one rule
 * that says they are still a member: feature access, the Plus mark and the ads
 * all ask it.
 *
 * The stored current_period_end cannot answer it, because Stripe moves it to the
 * next period at the renewal date, before anything is charged. The date comes
 * from the periods instead.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { MembershipSettings } from "./default-settings";
import { scheduledEnd } from "./season-switch";
import { seasonAt, seasonWindow } from "./seasons";
import type { MembershipPeriod } from "./types";

type Client = SupabaseClient<Database>;

/** How long after its date a renewal may still be on its way. */
export const RENEWAL_WINDOW_MS = 24 * 3_600_000;

/** Whether a period was paid for by this subscription or by the order that began it. */
export function paidBySubscription(
  period: Pick<MembershipPeriod, "subscriptionId" | "orderId">,
  subscription: { id: string; originOrderId: string | null },
): boolean {
  return (
    period.subscriptionId === subscription.id ||
    (period.orderId !== null && period.orderId === subscription.originOrderId)
  );
}

export interface RenewingSubscription {
  id: string;
  plan: string;
  status: string;
  cancelAtPeriodEnd: boolean;
  /** When monthly kept until a season stops (scheduledEnd); its last part month is still charged. */
  stopsAt?: string | null;
  originOrderId: string | null;
}

/** True while a renewal's date has just passed and its payment is not recorded yet. */
export function renewalUnderway(
  subscription: RenewingSubscription,
  periods: MembershipPeriod[],
  settings: MembershipSettings,
  now: Date,
): boolean {
  if (subscription.status !== "active") return false;
  const stopsAt = subscription.stopsAt ? Date.parse(subscription.stopsAt) : null;
  if (subscription.cancelAtPeriodEnd && stopsAt === null) return false;
  const newest = periods
    .filter((p) => paidBySubscription(p, subscription))
    .sort((a, b) => Date.parse(b.endsAt) - Date.parse(a.endsAt))[0];
  // Access that was taken back is not waiting for a renewal.
  if (!newest || newest.revokedAt) return false;

  let due = Date.parse(newest.endsAt);
  // A season is charged when the next one starts, months after the last ended.
  // That date stays when the renewal has since moved from the pass to monthly.
  if (subscription.plan === "season" || newest.plan === "season") {
    const { year, inSeason } = seasonAt(now, settings);
    if (!inSeason) return false;
    const start = seasonWindow(year, settings).startsAt.getTime();
    // Paid past this season's start, so the charge is at the next season's.
    if (due - start >= RENEWAL_WINDOW_MS) return false;
    due = Math.max(due, start);
  }
  // Stripe marks the last part month as ending before it has charged for it.
  if (stopsAt !== null && stopsAt <= due) return false;
  return due <= now.getTime() && now.getTime() < due + RENEWAL_WINDOW_MS;
}

/**
 * renewalUnderway for one account. Pass the session client, so RLS scopes the
 * read. Throws when the read fails; the caller decides what that means.
 */
export async function loadRenewalUnderway(
  client: Client,
  userId: string,
  periods: MembershipPeriod[],
  loadSettings: () => Promise<MembershipSettings>,
  now: Date,
): Promise<boolean> {
  if (periods.length === 0) return false;
  const { data, error } = await client
    .from("membership_subscriptions")
    .select("id, plan, status, cancel_at_period_end, origin_order_id, metadata")
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return false;
  return renewalUnderway(
    {
      id: data.id,
      plan: data.plan,
      status: data.status,
      cancelAtPeriodEnd: data.cancel_at_period_end,
      originOrderId: data.origin_order_id,
      stopsAt: scheduledEnd(data),
    },
    periods,
    await loadSettings(),
    now,
  );
}
