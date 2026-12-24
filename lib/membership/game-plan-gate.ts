import "server-only";

/**
 * What the Game Plan paywall needs beside hasFeatureAccess("game-plan"), which
 * stays the only rule for who may open the page.
 *
 * Page metadata and share images have no reader, so they ask only whether the
 * feature is premium right now: from that moment they show nothing beyond the
 * overall grade, to everyone.
 */

import { formatMoney } from "@/lib/commerce/constants";
import { loadMembershipProducts } from "@/lib/commerce/products";
import { createAdminClient } from "@/lib/supabase/server";
import { isFeaturePremium, programStart } from "./features";
import { loadMembershipSettings } from "./settings";

export interface GamePlanPaywall {
  premium: boolean;
  /** The instant the program starts, from the membership settings. */
  startsAt: Date;
}

export async function loadGamePlanPaywall(): Promise<GamePlanPaywall> {
  const settings = await loadMembershipSettings(createAdminClient());
  return {
    premium: isFeaturePremium(settings, "game-plan", new Date()),
    startsAt: programStart(settings),
  };
}

/** The monthly price as sold today, or null when the plan is off sale. */
export async function loadMonthlyPrice(): Promise<string | null> {
  const product = (await loadMembershipProducts(createAdminClient())).monthly;
  return product ? formatMoney(product.price_cents) : null;
}

/** A grade-only picture: no stale-while-revalidate, so a change shows within the hour. */
export const GRADE_ONLY_CACHE = "public, max-age=300, s-maxage=3600";

/**
 * The cache header for a FULL share picture drawn before the paywall: no copy may
 * stay fresh past the start of the program. The admin can move that start earlier
 * or turn the switch on, and a copy already handed out cannot be called back, so
 * it is kept for minutes only and never served stale.
 */
export function fullPictureCache(now: Date, startsAt: Date): string {
  const left = Math.floor((startsAt.getTime() - now.getTime()) / 1000);
  // Already past the start and still not premium: the switch is off.
  const room = left > 0 ? left : Number.POSITIVE_INFINITY;
  const maxAge = Math.min(300, room);
  const shared = Math.min(600, room);
  return `public, max-age=${maxAge}, s-maxage=${shared}`;
}
