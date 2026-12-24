import "server-only";

/**
 * What the locked Game Plan page says about the reader's own membership: a
 * PayPal or Venmo order still waiting, a later window already held, or one that
 * has ended. It never grants access. "unread" is a failed read: an order may be
 * waiting, so the page sells nothing.
 */

import { formatEasternLongDate } from "@/lib/datetime";
import { lastCoveredDay } from "@/lib/email/membership-change-emails";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { effectiveEnd } from "./periods";
import { loadMembershipSettings } from "./settings";
import { loadPeriods } from "./store";

export type LockedNotice =
  /** `withinHours` is how long a payment confirmed by hand may take, from the membership settings. */
  | { kind: "pending"; orderId: string; orderNumber: string; withinHours: number }
  | { kind: "between"; startsOn: string }
  | { kind: "ended"; through: string }
  | { kind: "unread" }
  | null;

export async function loadLockedNotice(userId: string, now = new Date()): Promise<LockedNotice> {
  try {
    // The session client: RLS keeps both reads to the reader's own rows.
    const supabase = await createClient();
    const { data: order, error } = await supabase
      .from("orders")
      .select("id, order_number")
      .eq("user_id", userId)
      .eq("payment_status", "awaiting_confirmation")
      .eq("context->>kind", "membership")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (order) {
      const { manualActivationHours } = await loadMembershipSettings(createAdminClient());
      return {
        kind: "pending",
        orderId: order.id,
        orderNumber: order.order_number,
        withinHours: manualActivationHours,
      };
    }

    const periods = await loadPeriods(supabase, userId);
    const ahead = periods
      .filter((p) => p.plan === "season" && !p.revokedAt && new Date(p.startsAt) > now)
      .map((p) => p.startsAt)
      .sort();
    if (ahead.length > 0) return { kind: "between", startsOn: formatEasternLongDate(ahead[0]) };

    const ended = periods
      .map((p) => effectiveEnd(p).getTime())
      .filter((end) => end <= now.getTime());
    if (ended.length === 0) return null;
    return { kind: "ended", through: lastCoveredDay(new Date(Math.max(...ended)).toISOString()) };
  } catch (err) {
    console.error("[membership] locked page read failed", err instanceof Error ? err.message : err);
    return { kind: "unread" };
  }
}
