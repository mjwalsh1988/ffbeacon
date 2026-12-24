import "server-only";

/**
 * The reads behind the Beacon Plus ads (docs/beacon-plus-design.md section 4).
 * Ads exist only while membership sales are on and the Game Plan switch is on:
 * "before" until the paywall date, "on" from it. Every read that fails answers
 * "show no ad" and never throws.
 */

import { loadOfferState } from "@/lib/commerce/offer";
import { loadMembershipProducts } from "@/lib/commerce/products";
import type { Product } from "@/lib/commerce/types";
import { formatEasternLongDate } from "@/lib/datetime";
import { getIsAdmin } from "@/lib/admin-auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { isFeaturePremium, programStart } from "./features";
import { effectiveEnd } from "./periods";
import { loadRenewalUnderway } from "./renewing";
import { loadMembershipSettings } from "./settings";
import { loadPeriods } from "./store";

export interface AdWindow {
  state: "before" | "on";
  /** The paywall date, written out. */
  startDate: string;
}

/** Null while sales or the feature switch is off. */
export async function loadAdWindow(now: Date = new Date()): Promise<AdWindow | null> {
  try {
    const settings = await loadMembershipSettings(createAdminClient());
    if (!settings.sales.enabled || settings.features["game-plan"]?.premium !== true) return null;
    const state = isFeaturePremium(settings, "game-plan", now) ? "on" : "before";
    return { state, startDate: formatEasternLongDate(programStart(settings).toISOString()) };
  } catch {
    return null;
  }
}

/**
 * Who is reading, for ads only. "member" covers an admin, a window that has not
 * started yet, a renewal still being charged and a declined card still being
 * retried. "pending" is a membership order not yet paid or confirmed.
 * Null is a failed read.
 */
export type AdReader = "sell" | "member" | "pending" | null;

export async function loadAdReader(now: Date = new Date()): Promise<AdReader> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (!user) {
      return userError && userError.name !== "AuthSessionMissingError" ? null : "sell";
    }
    if (await getIsAdmin(supabase)) return "member";
    const periods = await loadPeriods(supabase, user.id);
    if (periods.some((p) => !p.revokedAt && effectiveEnd(p) > now)) return "member";
    const settings = () => loadMembershipSettings(createAdminClient());
    if (await loadRenewalUnderway(supabase, user.id, periods, settings, now)) return "member";
    // A declined card is still being retried: fixing the card is the next step, not a new purchase.
    const declined = await supabase
      .from("membership_subscriptions")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "past_due")
      .limit(1);
    if (declined.error) throw new Error(declined.error.message);
    if (declined.data && declined.data.length > 0) return "member";
    const { data, error } = await supabase
      .from("orders")
      .select("id")
      .eq("user_id", user.id)
      .in("payment_status", ["unpaid", "awaiting_confirmation"])
      .eq("context->>kind", "membership")
      .limit(1);
    if (error) throw new Error(error.message);
    return data && data.length > 0 ? "pending" : "sell";
  } catch (err) {
    console.error("[membership] ad state read failed", err instanceof Error ? err.message : err);
    return null;
  }
}

/** The monthly price in cents, or null when it cannot be read or is off sale. */
export async function loadMonthlyCents(): Promise<number | null> {
  try {
    return (await loadMembershipProducts(createAdminClient())).monthly?.price_cents ?? null;
  } catch {
    return null;
  }
}

/** What the home page strip needs, or null to keep the free strip. */
export async function loadHomeAd(): Promise<{
  variant: "before" | "after";
  startDate: string;
  monthlyCents: number;
  reviewCents: number | null;
} | null> {
  const adWindow = await loadAdWindow();
  if (!adWindow) return null;
  const monthlyCents = await loadMonthlyCents();
  // Only the "after" strip prints a price.
  if (monthlyCents === null && adWindow.state === "on") return null;
  const review = await loadCheapestReview();
  return {
    variant: adWindow.state === "on" ? "after" : "before",
    startDate: adWindow.startDate,
    monthlyCents: monthlyCents ?? 0,
    reviewCents: review?.price_cents ?? null,
  };
}

/**
 * The cheapest team review on sale, or null when reviews are closed, fully
 * booked, not placed where asked, or cannot be read. A placement follows its
 * own admin switch.
 */
export async function loadCheapestReview(placement?: "league-overview" | "blueprint"): Promise<Product | null> {
  try {
    const offer = await loadOfferState(createAdminClient());
    if (offer.availability.reason === "closed" || offer.availability.reason === "fully_booked") return null;
    if (placement === "league-overview" && !offer.settings.placements.overviewStrip) return null;
    if (placement === "blueprint" && !offer.settings.placements.blueprintSection) return null;
    const reviews = offer.products.filter(
      (p) => p.family === "team-review" && (!placement || p.placements.includes(placement)),
    );
    if (reviews.length === 0) return null;
    return reviews.reduce((low, p) => (p.price_cents < low.price_cents ? p : low));
  } catch {
    return null;
  }
}
