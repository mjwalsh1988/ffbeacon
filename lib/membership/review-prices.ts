/**
 * The two team reviews as a membership sells them: their live product prices,
 * and the discounted price of one added to a membership a coupon made free.
 * No price is written here; each one is read from the products table.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { MembershipSettings } from "./default-settings";
import { perkProductSlug } from "./perks";
import type { IncludedReview } from "./types";

/** Each review's live price, or null when it is off sale. */
export type ReviewPrices = Record<IncludedReview, number | null>;

export interface AddOnOffer {
  kind: IncludedReview;
  listCents: number;
  priceCents: number;
}

const KINDS: IncludedReview[] = ["basic", "premium"];

/** A review's price as an add-on: its list price less the percentage. */
export function addOnPriceCents(listCents: number, discountPercent: number): number {
  return listCents - Math.round((listCents * discountPercent) / 100);
}

/** One offer for each review on sale. */
export function addOnOffers(prices: ReviewPrices, discountPercent: number): AddOnOffer[] {
  return KINDS.flatMap((kind) => {
    const listCents = prices[kind];
    if (listCents === null) return [];
    return [{ kind, listCents, priceCents: addOnPriceCents(listCents, discountPercent) }];
  });
}

export async function readReviewPrices(
  admin: SupabaseClient<Database>,
  settings: MembershipSettings,
): Promise<ReviewPrices> {
  const { data, error } = await admin
    .from("products")
    .select("slug, price_cents")
    .in(
      "slug",
      KINDS.map((kind) => perkProductSlug(kind, settings)),
    )
    .eq("is_active", true);
  if (error) throw new Error(error.message);
  const priceOf = (kind: IncludedReview) =>
    data?.find((p) => p.slug === perkProductSlug(kind, settings))?.price_cents ?? null;
  return { basic: priceOf("basic"), premium: priceOf("premium") };
}
