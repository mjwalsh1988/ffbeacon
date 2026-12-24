import "server-only";

/**
 * The one place a page asks who may use a premium feature.
 *
 * Admin status is the same rule as requireAdmin (lib/admin-auth.ts). Periods are
 * read with the SESSION client, so RLS scopes them to the reader. A failed read
 * is logged and denies for this request only: nothing is cached past it.
 *
 * A renewal whose card was declined keeps the member a member for the grace days
 * (graceEndsAt), which the hourly run also uses to decide when to end it. So does
 * a renewal whose date has just passed and whose payment is still on its way
 * (renewing.ts). readStanding is the one place that adds these up.
 *
 * "Not a member" and "could not check" both deny. `checkFailed` tells them
 * apart, so nobody is sold what they may already have.
 */

import { isAuthRetryableFetchError, type SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { cache } from "react";
import { isAccountSuspended } from "@/lib/account-tracking/suspension";
import { getIsAdmin } from "@/lib/admin-auth";
import type { Database } from "@/lib/database.types";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { isFeaturePremium } from "./features";
import { activePeriod } from "./periods";
import { loadRenewalUnderway, paidBySubscription } from "./renewing";
import type { MembershipSettings } from "./default-settings";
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

/** Throws when the read fails. */
async function inGrace(
  client: SupabaseClient<Database>,
  userId: string,
  periods: MembershipPeriod[],
  loadSettings: () => Promise<MembershipSettings>,
  now: Date,
): Promise<boolean> {
  const { data, error } = await client
    .from("membership_subscriptions")
    .select("id, origin_order_id, past_due_since")
    .eq("user_id", userId)
    .eq("status", "past_due")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return false;
  const end = graceEndsAt(
    { id: data.id, originOrderId: data.origin_order_id, pastDueSince: data.past_due_since },
    periods,
    (await loadSettings()).graceDays,
  );
  return end !== null && now < end;
}

interface Standing {
  period: MembershipPeriod | null;
  isMember: boolean;
  /** Not known to be a member, because a read failed. */
  failed: boolean;
}

const reasonOf = (err: unknown) => (err instanceof Error ? err.message : err);

/** Pass the session client for the reader, so RLS scopes every read to them. Never throws. */
async function readStanding(
  client: SupabaseClient<Database>,
  userId: string,
  loadSettings: () => Promise<MembershipSettings>,
  now: Date,
): Promise<Standing> {
  let periods: MembershipPeriod[];
  try {
    periods = await loadPeriods(client, userId);
  } catch (err) {
    console.error("[membership] access read failed", reasonOf(err));
    return { period: null, isMember: false, failed: true };
  }
  const period = activePeriod(periods, now);
  if (period) return { period, isMember: true, failed: false };
  // Nothing paid for and still standing means there is nothing to extend.
  if (!periods.some((p) => !p.revokedAt)) return { period: null, isMember: false, failed: false };
  // Either one is enough, so one failed read does not undo the other's yes.
  const checks = await Promise.allSettled([
    loadRenewalUnderway(client, userId, periods, loadSettings, now),
    inGrace(client, userId, periods, loadSettings, now),
  ]);
  for (const check of checks) {
    if (check.status === "rejected") console.error("[membership] renewal read failed", reasonOf(check.reason));
  }
  const isMember = checks.some((c) => c.status === "fulfilled" && c.value);
  return { period: null, isMember, failed: !isMember && checks.some((c) => c.status === "rejected") };
}

export interface MembershipAccess {
  signedIn: boolean;
  userId: string | null;
  isAdmin: boolean;
  /**
   * In a paid period, between a renewal date and its payment, or in the grace
   * days after a declined card.
   */
  isMember: boolean;
  /** Null for a member whose renewal is still being charged. */
  activePeriod: MembershipPeriod | null;
  /**
   * Set when a read failed, so `isMember: false` is not known to be true. Deny,
   * and sell nothing.
   */
  checkFailed?: true;
}

export const getMembershipAccess = cache(async (): Promise<MembershipAccess> => {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      signedIn: false,
      userId: null,
      isAdmin: false,
      isMember: false,
      activePeriod: null,
      ...(isAuthRetryableFetchError(authError) ? { checkFailed: true as const } : {}),
    };
  }

  const settings = () => loadMembershipSettings(createAdminClient());
  const [isAdmin, standing] = await Promise.all([
    getIsAdmin(supabase),
    readStanding(supabase, user.id, settings, new Date()),
  ]);
  return {
    signedIn: true,
    userId: user.id,
    isAdmin,
    isMember: standing.isMember,
    activePeriod: standing.period,
    ...(standing.failed ? { checkFailed: true as const } : {}),
  };
});

export async function hasFeatureAccess(key: FeatureKey): Promise<boolean> {
  const settings = await loadMembershipSettings(createAdminClient());
  if (!isFeaturePremium(settings, key, new Date())) return true;
  const access = await getMembershipAccess();
  return access.isAdmin || access.isMember;
}

/** "unknown" is a failed read. Every caller denies on it. */
export type FeatureAnswer = "yes" | "no" | "unknown";

/**
 * The same question about one account, with no session: for a request nobody is
 * signed in to, such as a chat app fetching a member's picture link. The caller
 * must have got the id from something the server signed. A suspended account is a
 * no.
 */
export async function readFeatureAccessForUser(userId: string, key: FeatureKey): Promise<FeatureAnswer> {
  try {
    const admin = createAdminClient();
    const settings = await loadMembershipSettings(admin);
    const now = new Date();
    if (!isFeaturePremium(settings, key, now)) return "yes";
    if (await isAccountSuspended(userId, after)) return "no";
    const [prefs, standing] = await Promise.all([
      admin.from("user_preferences").select("is_admin").eq("user_id", userId).maybeSingle(),
      readStanding(admin, userId, async () => settings, now),
    ]);
    if (standing.isMember || prefs.data?.is_admin) return "yes";
    if (prefs.error) throw new Error(prefs.error.message);
    return standing.failed ? "unknown" : "no";
  } catch (err) {
    console.error("[membership] account access read failed", reasonOf(err));
    return "unknown";
  }
}

/** The same, for a caller that only needs the yes. A failed read is a no. */
export async function hasFeatureAccessForUser(userId: string, key: FeatureKey): Promise<boolean> {
  return (await readFeatureAccessForUser(userId, key)) === "yes";
}
