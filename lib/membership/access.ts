import "server-only";

/**
 * The one place a page asks who may use a premium feature.
 *
 * Admin status is the same rule as requireAdmin (lib/admin-auth.ts). Periods are
 * read with the SESSION client, so RLS scopes them to the reader. A failed read
 * is logged and denies for this request only: nothing is cached past it.
 */

import { cache } from "react";
import { getIsAdmin } from "@/lib/admin-auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { isFeaturePremium } from "./features";
import { activePeriod } from "./periods";
import { loadMembershipSettings } from "./settings";
import { loadPeriods } from "./store";
import type { FeatureKey, MembershipPeriod } from "./types";

export interface MembershipAccess {
  signedIn: boolean;
  userId: string | null;
  isAdmin: boolean;
  isMember: boolean;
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
  let current: MembershipPeriod | null = null;
  try {
    current = activePeriod(await loadPeriods(supabase, user.id), new Date());
  } catch (err) {
    console.error("[membership] period read failed", err instanceof Error ? err.message : err);
  }
  return {
    signedIn: true,
    userId: user.id,
    isAdmin,
    isMember: current !== null,
    activePeriod: current,
  };
});

export async function hasFeatureAccess(key: FeatureKey): Promise<boolean> {
  const settings = await loadMembershipSettings(createAdminClient());
  if (!isFeaturePremium(settings, key, new Date())) return true;
  const access = await getMembershipAccess();
  return access.isAdmin || access.isMember;
}
