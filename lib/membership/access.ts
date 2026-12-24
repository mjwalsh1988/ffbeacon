import "server-only";

/**
 * The one place a page asks who may use a premium feature.
 *
 * Admin status is the same rule as requireAdmin (lib/admin-auth.ts). Periods are
 * read with the SESSION client, so RLS scopes them to the reader. A failed read
 * is logged and denies for this request only: nothing is cached past it.
 *
 * A renewal whose card was declined keeps feature access for the grace days
 * (graceEndsAt), which the hourly run also uses to decide when to end it. A
 * renewal whose date has just passed and whose payment is still on its way keeps
 * the member a member (renewing.ts).
 */

import { cache } from "react";
import { getIsAdmin } from "@/lib/admin-auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { isFeaturePremium } from "./features";
import { activePeriod } from "./periods";
import { loadRenewalUnderway, paidBySubscription } from "./renewing";
import { loadMembershipSettings } from "./settings";
import { loadPeriods } from "./store";
import type { FeatureKey, MembershipPeriod } from "./types";

const DAY_MS = 86_400_000;

/**
 * When a declined renewal stops giving access: graceDays after the later of the
 * first decline and the end of what the renewal had paid for. A season pass is
 * charged months after its season ends, so the decline is what counts there.
 * Null when there is neither date.
 */
export function graceEndsAt(
  subscription: { id: string; originOrderId: string | null; pastDueSince: string | null },
  periods: MembershipPeriod[],
  graceDays: number,
): Date | null {
  const times = periods
    .filter((p) => !p.revokedAt && paidBySubscription(p, subscription))
    .map((p) => Date.parse(p.endsAt));
  if (subscription.pastDueSince) times.push(Date.parse(subscription.pastDueSince));
  return times.length ? new Date(Math.max(...times) + graceDays * DAY_MS) : null;
}

/** Read with the session client, so RLS scopes both reads to the reader. */
async function inGrace(userId: string, graceDays: number, now: Date): Promise<boolean> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("membership_subscriptions")
      .select("id, origin_order_id, past_due_since")
      .eq("user_id", userId)
      .eq("status", "past_due")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return false;
    const periods = await loadPeriods(supabase, userId);
    // Nothing paid for and still standing means there is nothing to extend.
    if (!periods.some((p) => !p.revokedAt)) return false;
    const end = graceEndsAt(
      { id: data.id, originOrderId: data.origin_order_id, pastDueSince: data.past_due_since },
      periods,
      graceDays,
    );
    return end !== null && now < end;
  } catch (err) {
    console.error("[membership] grace read failed", err instanceof Error ? err.message : err);
    return false;
  }
}

export interface MembershipAccess {
  signedIn: boolean;
  userId: string | null;
  isAdmin: boolean;
  /** In a paid period, or between a renewal date and its payment. */
  isMember: boolean;
  /** Null for a member whose renewal is still being charged. */
  activePeriod: MembershipPeriod | null;
}

export const getMembershipAccess = cache(async (): Promise<MembershipAccess> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { signedIn: false, userId: null, isAdmin: false, isMember: false, activePeriod: null };
  }

  const isAdmin = await getIsAdmin(supabase);
  const now = new Date();
  let current: MembershipPeriod | null = null;
  let renewing = false;
  try {
    const periods = await loadPeriods(supabase, user.id);
    current = activePeriod(periods, now);
    if (!current) {
      const settings = () => loadMembershipSettings(createAdminClient());
      renewing = await loadRenewalUnderway(supabase, user.id, periods, settings, now);
    }
  } catch (err) {
    console.error("[membership] access read failed", err instanceof Error ? err.message : err);
  }
  return {
    signedIn: true,
    userId: user.id,
    isAdmin,
    isMember: current !== null || renewing,
    activePeriod: current,
  };
});

export async function hasFeatureAccess(key: FeatureKey): Promise<boolean> {
  const settings = await loadMembershipSettings(createAdminClient());
  if (!isFeaturePremium(settings, key, new Date())) return true;
  const access = await getMembershipAccess();
  if (access.isAdmin || access.isMember) return true;
  return access.userId !== null && inGrace(access.userId, settings.graceDays, new Date());
}
