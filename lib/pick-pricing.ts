import "server-only";

import { unstable_cache } from "next/cache";
import { CACHE_TAGS, CACHE_TTL } from "@/lib/cache-tags";
import { loadLatestPickSnapshot } from "@/lib/draft-pick-snapshot";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { getAvailableSources } from "@/lib/source";
import type { PickPricing, PickSlot } from "@/lib/pick-price";
import { createCachedReadClient } from "@/lib/supabase/server";

/**
 * The one rule for pricing a draft pick in a trade tool.
 *
 * Each pick is priced by the reader's value source when that source has a value
 * for it, and by FF Beacon when it does not (players stay on the reader's
 * source), which the screen says. A pick neither one prices has no market
 * value. What a source publishes is read from the stored prices, so no source
 * is assumed either way. pickPrice (lib/pick-price.ts) applies it to one pick.
 */

export { pickPrice, pricesAnyPick } from "@/lib/pick-price";
export type { PickPrice, PickPricing, PickSource } from "@/lib/pick-price";

const POSITIONS = ["early", "mid", "late"] as const;

/** Public data, identical for every reader, so cached across requests. */
async function loadPrices(formatConfigId: string, source: string): Promise<Record<string, number>> {
  return unstable_cache(
    async () => {
      const { rows } = await loadLatestPickSnapshot(createCachedReadClient(), formatConfigId, source);
      const out: Record<string, number> = {};
      for (const row of rows) out[`${row.season}|${row.round}|${row.pick_position}`] = row.value;
      return out;
    },
    ["pick-pricing:values", formatConfigId, source],
    { revalidate: CACHE_TTL.hourly, tags: [CACHE_TAGS.playerValues] },
  )();
}

export async function loadPickPricing(
  formatConfigId: string,
  chosenSourceSlug: string,
): Promise<PickPricing> {
  const own = await loadPrices(formatConfigId, chosenSourceSlug);
  const none: PickPricing = { own, backup: {}, backupSource: null };
  if (chosenSourceSlug === FFBEACON_SOURCE_SLUG) return none;

  // Switched off in the registry means it prices nothing for anybody.
  const registry = await getAvailableSources(createCachedReadClient());
  const site = registry.find((s) => s.slug === FFBEACON_SOURCE_SLUG);
  if (!site) return none;
  const backup = await loadPrices(formatConfigId, site.slug);
  if (Object.keys(backup).length === 0) return none;
  return { own, backup, backupSource: { slug: site.slug, display: site.display_name } };
}

/**
 * Early, mid or late. A stored slot is a fact; otherwise the league's draft
 * order or the original team's place in the standings (`placed`, from
 * lib/league-pick-position.ts), and mid only when neither can say.
 */
export function placePick(
  stored: string | null | undefined,
  placed: { position: PickSlot; estimated: boolean } | null,
): { pickPosition: PickSlot; positionEstimated: boolean } {
  const known = POSITIONS.find((p) => p === stored);
  if (known) return { pickPosition: known, positionEstimated: false };
  return {
    pickPosition: placed?.position ?? "mid",
    positionEstimated: placed?.estimated ?? true,
  };
}
