/**
 * Whether the league menu marks Game Plan as part of Beacon Plus, and for whom.
 * There is a mark only while the paywall is in force: the switch is on and its
 * start date has passed. A failed read means no mark. Who counts as a member,
 * grace days included, is getMembershipAccess's rule and not decided here.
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
    if (!isFeaturePremium(settings, "game-plan", now)) return { paywallOn: false };
    const access = await getMembershipAccess();
    if (access.isAdmin || access.isMember) return { mark: "plus-included", paywallOn: true };
    // Not known to be a non-member, so the menu does not say so.
    if (access.checkFailed) return { paywallOn: true };
    return { mark: "plus-feature", paywallOn: true };
  } catch {
    return { paywallOn: false };
  }
}
