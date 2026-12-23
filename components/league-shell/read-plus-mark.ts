/**
 * Whether the league menu marks Game Plan as part of Beacon Plus, and for whom.
 * The mark follows the feature's premium switch, before and after the paywall
 * date. A failed read means no mark.
 */
import { getMembershipAccess } from "@/lib/membership/access";
import { isFeaturePremium } from "@/lib/membership/features";
import { loadMembershipSettings } from "@/lib/membership/settings";
import { createAdminClient } from "@/lib/supabase/server";
import type { NavPlusMark } from "@/lib/nav-types";

export interface PlusMarkState {
  mark?: NavPlusMark;
  /** The paywall date has arrived, so "free account" no longer describes Game Plan. */
  paywallOn: boolean;
}

export async function readPlusMark(now: Date = new Date()): Promise<PlusMarkState> {
  try {
    const settings = await loadMembershipSettings(createAdminClient());
    if (settings.features["game-plan"]?.premium !== true) return { paywallOn: false };
    const access = await getMembershipAccess();
    return {
      mark: access.isAdmin || access.isMember ? "plus-included" : "plus-feature",
      paywallOn: isFeaturePremium(settings, "game-plan", now),
    };
  } catch {
    return { paywallOn: false };
  }
}
