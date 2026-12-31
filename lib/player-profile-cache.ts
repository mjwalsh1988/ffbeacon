/**
 * Cached wrappers around the player-profile data loaders (#1 performance).
 *
 * The profile route stays dynamic (auth + format/source resolution vary per
 * request), but the heavy player-scoped reads behind it change at most nightly.
 * Each wrapper memoizes its loader in the Next data cache keyed by the loader's
 * inputs, so repeat views (and the page + stats-tab both needing finishes) are
 * cache hits instead of re-running the query waterfall. unstable_cache forbids
 * cookies(), so every wrapper reads through the cookie-less anon client
 * (createCachedReadClient); all of these loaders read public, RLS-public tables.
 *
 * Invalidation: the nightly sync routes call revalidateTag() on the matching
 * CACHE_TAGS domain; the `revalidate` TTL is the time-based backstop.
 */

import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSeasonClock } from "@/lib/start-sit/clock";
import { markFinishesToDate } from "@/lib/player-profile/finish-to-date";
import { createCachedReadClient } from "@/lib/supabase/server";
import { CACHE_TAGS, CACHE_TTL } from "@/lib/cache-tags";
import { currentProjectionSourceCached } from "@/lib/projections/current-source";
import {
  loadPositionalFinishes,
  loadWeeklyStats,
  loadWeeklyProjections,
  loadProjectionsMap,
  loadDepthChart,
  loadValueSeries,
  loadTrends,
  loadLatestValue,
  loadLatestArticle,
  type PlayerRow,
} from "@/lib/player-profile";
import { findPlayerTrades, type PlayerTrade } from "@/lib/player-trades";
import { loadDefenderProfile, type DefenderProfileData } from "@/lib/player-profile/defender";

export async function loadPositionalFinishesCached(playerId: string) {
  const [finishes, clock] = await Promise.all([
    unstable_cache(
      () => loadPositionalFinishes(createCachedReadClient(), playerId),
      ["player-positional-finishes", "v2", playerId],
      { revalidate: CACHE_TTL.daily, tags: [CACHE_TAGS.playerFinishes] },
    )(),
    resolveSeasonClock(createAdminClient()),
  ]);
  // Marked outside the day-long cache, so the mark goes when the season ends.
  return markFinishesToDate(finishes, clock);
}

export function loadWeeklyStatsCached(playerId: string) {
  return unstable_cache(
    () => loadWeeklyStats(createCachedReadClient(), playerId),
    ["player-weekly-stats", "v2", playerId],
    { revalidate: CACHE_TTL.daily, tags: [CACHE_TAGS.playerStats] },
  )();
}

/**
 * Which projection engine the profile shows.
 *
 * A thin re-export of lib/projections/current-source.ts, kept under this name
 * because the profile's two loaders need it as part of THEIR cache key and a
 * reader of this file should not have to go looking for where it comes from.
 * The resolution, the hourly cache and the reasons for both live in that
 * module; there is deliberately only one copy of them.
 *
 * It has to be awaited BEFORE the two projection reads below, because it is
 * part of their key. Resolving it inside them would key each cached entry on a
 * value the key could not see, which is the exact shape of a cache that serves
 * the old engine's numbers for a day after the switch.
 */
export function resolveProfileProjectionSourceCached(): Promise<string> {
  return currentProjectionSourceCached();
}

export function loadWeeklyProjectionsCached(playerId: string, source: string) {
  return unstable_cache(
    () => loadWeeklyProjections(createCachedReadClient(), playerId, source),
    // The source is IN THE KEY. Without it, flipping the engine would serve
    // the previous one's rows out of this cache for a full day.
    ["player-weekly-projections", playerId, source],
    { revalidate: CACHE_TTL.daily, tags: [CACHE_TAGS.playerProjections] },
  )();
}

/**
 * NO SOURCE IN THE KEY, because there is no source in the read. This map grades
 * published history across every season, and only Sleeper has one; see the
 * block comment above loadProjectionsMap.
 */
export async function loadProjectionsMapCached(playerId: string) {
  // unstable_cache JSON-serializes its result, and a Map does not survive that
  // round trip (it comes back as {} with no .get). Cache the entries array
  // instead and rebuild the Map on the way out so callers get a real Map.
  const entries = await unstable_cache(
    async () =>
      Array.from((await loadProjectionsMap(createCachedReadClient(), playerId)).entries()),
    ["player-projections-map", playerId],
    { revalidate: CACHE_TTL.daily, tags: [CACHE_TAGS.playerProjections] },
  )();
  return new Map(entries);
}

export function loadDepthChartCached(player: Pick<PlayerRow, "slug" | "team" | "position">) {
  return unstable_cache(
    () => loadDepthChart(createCachedReadClient(), player),
    ["player-depth-chart-v2", player.team ?? "none", player.position, player.slug],
    { revalidate: CACHE_TTL.daily, tags: [CACHE_TAGS.playerDepth] },
  )();
}

export function loadValueSeriesCached(
  playerId: string,
  formatConfigId: string | null,
  source: string | null,
  days = 30,
) {
  return unstable_cache(
    () => loadValueSeries(createCachedReadClient(), playerId, formatConfigId, source, days),
    ["player-value-series", playerId, formatConfigId ?? "none", source ?? "none", String(days)],
    { revalidate: CACHE_TTL.hourly, tags: [CACHE_TAGS.playerValues] },
  )();
}

export function loadTrendsCached(
  playerId: string,
  formatConfigId: string | null,
  source: string | null,
) {
  return unstable_cache(
    () => loadTrends(createCachedReadClient(), playerId, formatConfigId, source),
    ["player-value-trends", playerId, formatConfigId ?? "none", source ?? "none"],
    { revalidate: CACHE_TTL.hourly, tags: [CACHE_TAGS.playerValues] },
  )();
}

export function loadLatestValueCached(
  playerId: string,
  formatConfigId: string | null,
  source: string | null,
) {
  return unstable_cache(
    () => loadLatestValue(createCachedReadClient(), playerId, formatConfigId, source),
    ["player-latest-value", playerId, formatConfigId ?? "none", source ?? "none"],
    { revalidate: CACHE_TTL.hourly, tags: [CACHE_TAGS.playerValues] },
  )();
}

export function loadLatestArticleCached(playerId: string) {
  return unstable_cache(
    () => loadLatestArticle(createCachedReadClient(), playerId),
    ["player-latest-article", playerId],
    { revalidate: CACHE_TTL.fiveMinutes, tags: [CACHE_TAGS.playerArticles] },
  )();
}

/**
 * Cross-league trades for a player.
 *
 * This is the most expensive read on the profile and it was the only one not
 * cached: a jsonb key-match across league_transactions, then roster and user
 * identities for every league that came back, then a name lookup for every
 * player on both sides of every trade. It ran on every Overview render and again
 * on every Trades tab render.
 *
 * Cached per (sleeperId, limit) so the Overview's short list and the Trades tab's
 * long list are separate entries rather than one evicting the other. Reads only
 * public, RLS-public tables, so the cookie-less anon client is enough; the Signal
 * Check grading layered on top in the Trades tab reads service-role config and
 * has its own short cache in lib/player-trade-grades.ts.
 *
 * TTL only, no tag revalidation: trades arrive through lib/league-pulse.ts, which
 * runs inside a page render, and revalidateTag() cannot be called from there.
 */
export function findPlayerTradesCached(sleeperId: string, limit: number): Promise<PlayerTrade[]> {
  return unstable_cache(
    () => findPlayerTrades(createCachedReadClient(), sleeperId, { limit }),
    ["player-trades", sleeperId, String(limit)],
    { revalidate: CACHE_TTL.hourly, tags: [CACHE_TAGS.playerTrades] },
  )();
}

/**
 * The defender profile's data (plan IDP-202). Keyed on the player, the season
 * and the projection source, because the source decides which lines the page
 * shows and a flip must not serve the old engine's rows for a day. The "v"
 * part of the key is a version: bump it when DefenderProfileData changes shape
 * or what it holds, so an old cached entry is never handed to new code.
 *
 * A result built on a failed snap count or team slate read is returned but not
 * cached: it is thrown past the cache and caught here, so one timeout is not
 * kept for a day. Every other failed read throws out of this function.
 */
export function loadDefenderProfileCached(
  player: { id: string; team: string | null },
  season: number,
  projectionSource: string,
): Promise<DefenderProfileData> {
  return unstable_cache(
    async () => {
      const data = await loadDefenderProfile(createCachedReadClient(), player, {
        season,
        projectionSource,
      });
      if (data.snapCountsUnavailable || data.slateUnavailable) throw new UncachedDefenderProfile(data);
      return data;
    },
    [
      "player-defender-profile",
      player.id,
      "v4",
      player.team ?? "none",
      String(season),
      projectionSource,
    ],
    {
      revalidate: CACHE_TTL.daily,
      tags: [CACHE_TAGS.playerStats, CACHE_TAGS.playerProjections],
    },
  )().catch((err: unknown) => {
    if (err instanceof UncachedDefenderProfile) return err.data;
    throw err;
  });
}

class UncachedDefenderProfile extends Error {
  constructor(readonly data: DefenderProfileData) {
    super("defender profile built on a failed read");
  }
}
