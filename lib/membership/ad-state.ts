import "server-only";

/**
 * The reads behind the Beacon Plus ads (docs/beacon-plus-design.md section 4).
 * Ads exist only while membership sales are on and the feature's switch is on:
 * "before" until the paywall date, "on" from it. Every read that fails answers
 * "show no ad" and never throws.
 */

import { cache } from "react";
import { loadOfferState } from "@/lib/commerce/offer";
import { loadMonthlyPriceCents } from "@/lib/commerce/products";
import type { Product } from "@/lib/commerce/types";
import { formatEasternLongDate } from "@/lib/datetime";
import { isMockDraftEnabled } from "@/lib/mock-draft/settings-store";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getMembershipAccess } from "./access";
import { boardCostSentence, boardLimitsDiffer, gamePlanCostSentence } from "./copy";
import type { MembershipSettings } from "./default-settings";
import { featureState, isFeaturePremium, programStart } from "./features";
import { effectiveEnd } from "./periods";
import { loadMembershipSettings, loadMembershipSettingsStrict } from "./settings";
import { loadPeriods } from "./store";
import type { FeatureKey } from "./types";

export interface AdWindow {
  state: "before" | "on";
  /** The paywall date, written out. */
  startDate: string;
}

/** Null while sales or the feature switch is off. */
export async function loadAdWindow(
  now: Date = new Date(),
  feature: FeatureKey = "game-plan",
): Promise<AdWindow | null> {
  try {
    const settings = await loadMembershipSettings(createAdminClient());
    const state = featureState(settings, feature, now);
    if (!settings.sales.enabled || state === "free") return null;
    return { state, startDate: formatEasternLongDate(programStart(settings).toISOString()) };
  } catch {
    return null;
  }
}

const startDateOf = (settings: MembershipSettings) =>
  formatEasternLongDate(programStart(settings).toISOString());

const boardCost = (settings: MembershipSettings, now: Date) =>
  boardCostSentence(featureState(settings, "ranking-boards", now), startDateOf(settings), settings.rankingBoards);

/** The mock draft feature switch. A failed read is off, so nothing is said about mock drafts. */
async function mockDraftOn(): Promise<boolean> {
  try {
    return await isMockDraftEnabled();
  } catch {
    return false;
  }
}

/** What ranking boards in mock drafts cost, or null while they are free or mock drafts are off. */
async function mockBoardCost(settings: MembershipSettings, now: Date): Promise<string | null> {
  const state = featureState(settings, "mock-draft-boards", now);
  if (state === "free" || !(await mockDraftOn())) return null;
  return state === "before"
    ? `Mock drafts are free with an account. Until ${startDateOf(settings)}, everyone can use their own rankings, or a staff member's, in them. From that date you need Beacon Plus to do that.`
    : "Mock drafts are free with an account. You need Beacon Plus to use your own rankings, or a staff member's, in them.";
}

/**
 * Ranking boards in mock drafts for a place that lists what Beacon Plus has.
 * `from` is the paywall date while it is ahead. Null while they are free, or mock
 * drafts are off or their switch cannot be read. A failed settings read follows
 * the gate's own fallback (loadMembershipSettings).
 */
export async function loadMockBoards(now: Date = new Date()): Promise<{ from: string | null } | null> {
  try {
    const settings = await loadMembershipSettings(createAdminClient());
    const state = featureState(settings, "mock-draft-boards", now);
    if (state === "free" || !(await mockDraftOn())) return null;
    return { from: state === "before" ? startDateOf(settings) : null };
  } catch {
    return null;
  }
}

/** The same as the cost sentence, for an ad shown before the paywall date. */
export async function loadMockBoardCost(now: Date = new Date()): Promise<string | null> {
  try {
    return await mockBoardCost(await loadMembershipSettings(createAdminClient()), now);
  } catch {
    return null;
  }
}

/** What the premium features cost today, in sentences that follow the settings. */
export async function loadMembershipCost(
  now: Date = new Date(),
  load = loadMembershipSettings,
): Promise<string> {
  const settings = await load(createAdminClient());
  return [
    gamePlanCostSentence(featureState(settings, "game-plan", now), startDateOf(settings)),
    boardCost(settings, now),
    await mockBoardCost(settings, now),
  ]
    .filter(Boolean)
    .join(" ");
}

/** The same, or null when the settings cannot be read. For files that are cached for an hour. */
export const loadMembershipCostOrNull = (): Promise<string | null> =>
  loadMembershipCost(new Date(), loadMembershipSettingsStrict).catch(() => null);

/** The ranking board limits in one or two sentences, or null while everyone has the same. */
export async function loadBoardCost(now: Date = new Date()): Promise<string | null> {
  return boardCost(await loadMembershipSettings(createAdminClient()), now);
}

/** A member's board limit, for a page that lists what Beacon Plus has. Null while its switch is off. */
export async function loadBoardBenefit(): Promise<number | null> {
  try {
    const settings = await loadMembershipSettings(createAdminClient());
    const sold = settings.features["ranking-boards"]?.premium && boardLimitsDiffer(settings.rankingBoards);
    return sold ? settings.rankingBoards.memberLimit : null;
  } catch {
    return null;
  }
}

/**
 * Who is reading, for ads only. "member" covers an admin, a window that has not
 * started yet, a renewal still being charged and a declined card still being
 * retried. "pending" is a membership order not yet paid or confirmed.
 * Null is a failed read.
 *
 * Built on getMembershipAccess, which the league shell has usually run already,
 * and shared by every ad in one render.
 */
export type AdReader = "sell" | "member" | "pending" | null;

export const loadAdReader = cache(async (): Promise<AdReader> => {
  try {
    const access = await getMembershipAccess();
    if (access.isAdmin || access.isMember) return "member";
    if (access.checkFailed) return null;
    const { userId } = access;
    if (!userId) return "sell";
    const now = new Date();
    const supabase = await createClient();
    const [periods, declined, pending] = await Promise.all([
      loadPeriods(supabase, userId),
      supabase
        .from("membership_subscriptions")
        .select("id")
        .eq("user_id", userId)
        .eq("status", "past_due")
        .limit(1),
      supabase
        .from("orders")
        .select("id")
        .eq("user_id", userId)
        .in("payment_status", ["unpaid", "awaiting_confirmation"])
        .eq("context->>kind", "membership")
        .limit(1),
    ]);
    // Access paid for that has not begun yet.
    if (periods.some((p) => !p.revokedAt && effectiveEnd(p) > now)) return "member";
    if (declined.error) throw new Error(declined.error.message);
    // A declined card is still being retried: fixing the card is the next step, not a new purchase.
    if (declined.data && declined.data.length > 0) return "member";
    if (pending.error) throw new Error(pending.error.message);
    return pending.data && pending.data.length > 0 ? "pending" : "sell";
  } catch (err) {
    console.error("[membership] ad state read failed", err instanceof Error ? err.message : err);
    return null;
  }
});

/** The monthly price in cents, or null when it cannot be read or is off sale. */
export async function loadMonthlyCents(): Promise<number | null> {
  try {
    return await loadMonthlyPriceCents(createAdminClient());
  } catch (err) {
    console.error("[membership] monthly price read failed", err instanceof Error ? err.message : err);
    return null;
  }
}

export interface HomeAd {
  variant: "before" | "after";
  startDate: string;
  monthlyCents: number;
  reviewCents: number | null;
  boardLimit: number | null;
  /** The mock draft switch, for the line that says what stays free. */
  mockDraft?: boolean;
  mockBoards?: { from: string | null } | null;
}

/** What the home page offer needs, or null when it cannot be shown. */
export async function loadHomeAd(): Promise<HomeAd | null> {
  const adWindow = await loadAdWindow();
  if (!adWindow) return null;
  // Only the "after" strip prints a price, so only it reads one.
  const [monthlyCents, review, boardLimit, mockDraft, mockBoards] = await Promise.all([
    adWindow.state === "on" ? loadMonthlyCents() : null,
    loadCheapestReview(),
    loadBoardBenefit(),
    mockDraftOn(),
    loadMockBoards(),
  ]);
  if (monthlyCents === null && adWindow.state === "on") return null;
  return {
    variant: adWindow.state === "on" ? "after" : "before",
    startDate: adWindow.startDate,
    monthlyCents: monthlyCents ?? 0,
    reviewCents: review?.price_cents ?? null,
    boardLimit,
    mockDraft,
    mockBoards,
  };
}

/**
 * What the home page shows about the Game Plan: the Beacon Plus offer, the free
 * strip, or nothing. The free strip says "Free with an account", so it is shown
 * only while that is known to be true.
 */
export async function loadHomeStrip(now: Date = new Date()): Promise<HomeAd | "free" | null> {
  const ad = await loadHomeAd();
  if (ad) return ad;
  try {
    const settings = await loadMembershipSettings(createAdminClient());
    return isFeaturePremium(settings, "game-plan", now) ? null : "free";
  } catch {
    return null;
  }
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
