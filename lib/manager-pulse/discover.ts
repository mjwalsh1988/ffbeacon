/**
 * Manager Pulse: handle to user id to league-seasons.
 *
 * docs/manager-pulse/manager-pulse-plan.md sections 2.1, 4.1-4.5 and 9.
 *
 * HANDLE VALIDATION HAPPENS BEFORE ANY NETWORK CALL. A handle reaches this
 * from a URL segment, so it is untrusted input. Sleeper's own handle grammar
 * is lowercase alphanumeric plus underscore, 1 to 32 characters
 * (HANDLE_PATTERN), and `isValidSleeperHandle` checks that shape directly on
 * whatever string it is given, with no internal case-folding: a mixed-case or
 * out-of-shape string is rejected outright rather than normalized and
 * accepted. A caller that wants to be forgiving about case should lowercase
 * before calling in, and `resolveManagerHandle` calls `encodeURIComponent` at
 * the point it builds a request regardless of what the pattern already
 * guarantees, as a second, independent guard on the same string.
 *
 * PREVIOUS_LEAGUE_ID IS FOR LINKING, NOT DISCOVERY. Sleeper sets
 * `previous_league_id` on any league continued season to season, redraft
 * included (see the comment on `categorizeLeague` in lib/league-category.ts),
 * so walking that chain here would misfile a continued redraft league as
 * dynasty and would double-count leagues the per-season user endpoint already
 * finds directly. Discovery is `GET /v1/user/{id}/leagues/nfl/{season}`,
 * walked one season at a time; `previousLeagueId` is carried on the output
 * only so a future league-continuity feature has it without a second sync.
 */

import { categorizeLeague, type LeagueCategoryKey } from "@/lib/league-category";
import { lookupSleeperUser, getSleeperLeaguesOrNull, mapLimit } from "@/lib/sleeper";
import type { ManagerLeagueCategory, ManagerPulseSettings } from "./types";

/**
 * Re-exported from `./handle`, which holds the single copy of the grammar. It
 * was moved out of this file because this file imports `lib/sleeper.ts`, which
 * now carries the Sleeper call budget and therefore `node:async_hooks`, which
 * webpack cannot bundle for a browser. The search form is a client component
 * and imports `@/lib/manager-pulse/handle` directly.
 */
import { isValidSleeperHandle } from "./handle";
import { sleeperAvatarUrl } from "@/lib/sleeper-avatar-url";

export { HANDLE_PATTERN, isValidSleeperHandle } from "./handle";

/** How many Sleeper season requests run at once while walking a discovery window. */
const SEASON_FETCH_CONCURRENCY = 3;

export type DiscoveredLeagueSeason = {
  sleeperLeagueId: string;
  season: number;
  leagueName: string | null;
  category: ManagerLeagueCategory | null;
  previousLeagueId: string | null;
};

export type ManagerHandleSubject = {
  sleeperUserId: string;
  handle: string;
  avatarUrl: string | null;
};

export type ManagerHandleLookup =
  | { status: "found"; subject: ManagerHandleSubject }
  | { status: "not_found" }
  | { status: "failed" };

/**
 * Resolve a validated handle to the Sleeper account it names.
 *
 * `not_found` is an invalid handle shape (no network call at all) or a handle
 * Sleeper answered that it does not know. `failed` is no usable answer from
 * Sleeper, which says nothing about the handle. `handle` on the result is Sleeper's
 * own `username`, which may differ in case or content from what the caller
 * typed if Sleeper renamed the account; downstream code keys on
 * `sleeperUserId`, never on the typed string, for exactly that reason.
 */
export async function resolveManagerHandle(handle: string): Promise<ManagerHandleLookup> {
  if (!isValidSleeperHandle(handle)) return { status: "not_found" };

  // encodeURIComponent at the call site regardless of what HANDLE_PATTERN
  // already guarantees about the characters in play. lookupSleeperUser encodes
  // again internally; encoding an already-safe [a-z0-9_] string is a no-op,
  // so the double encoding costs nothing and removes one place this could
  // ever drift.
  const lookup = await lookupSleeperUser(encodeURIComponent(handle));
  if (lookup.status !== "found") return lookup;

  const { user } = lookup;
  return {
    status: "found",
    subject: {
      sleeperUserId: user.user_id,
      handle: user.username || handle,
      // Through the shared builder, which validates the id. Sleeper returns this
      // value, so it is trusted in practice, but there is one place that decides
      // what a Sleeper avatar URL looks like and this is not a second one.
      avatarUrl: sleeperAvatarUrl(user.avatar),
    },
  };
}

/**
 * Every league-season this Sleeper user shows up in across the window,
 * discovered by walking `GET /v1/user/{id}/leagues/nfl/{season}` one season
 * at a time, fetched CONCURRENTLY but bounded (SEASON_FETCH_CONCURRENCY),
 * then capped by `selectLeagueSeasons`.
 *
 * Best ball leagues are dropped entirely, before capping, when
 * `settings.capture.includeBestBall` is false: they should not count against
 * either cap for a reader who has turned them off.
 *
 * A SEASON WHOSE REQUEST FAILED IS NOT A SEASON WITH NO LEAGUES.
 * `getSleeperLeaguesOrNull` returns null when the request itself failed (a
 * timeout, a 5xx, a 429) and `[]` only when Sleeper genuinely answered with
 * nothing. Collapsing those two would cache "no leagues this season" for a
 * season Sleeper never actually spoke about, for as long as the report's TTL
 * holds. A failed season contributes no leagues to the result and its number
 * is reported back in `failedSeasons`, so the caller can refuse to proceed
 * rather than quietly serving an undercounted report.
 */
export async function discoverLeagueSeasons(params: {
  sleeperUserId: string;
  seasonFrom: number;
  seasonTo: number;
  settings: ManagerPulseSettings;
}): Promise<{
  leagueSeasons: DiscoveredLeagueSeason[];
  skipped: number;
  failedSeasons: number[];
}> {
  const { sleeperUserId, seasonFrom, seasonTo, settings } = params;

  const seasons: number[] = [];
  for (let season = seasonTo; season >= seasonFrom; season -= 1) {
    seasons.push(season);
  }

  const perSeason = await mapLimit(seasons, SEASON_FETCH_CONCURRENCY, async (season) => ({
    season,
    leagues: await getSleeperLeaguesOrNull(sleeperUserId, String(season)),
  }));

  const found: DiscoveredLeagueSeason[] = [];
  const failedSeasons: number[] = [];
  for (const { season, leagues } of perSeason) {
    if (leagues === null) {
      failedSeasons.push(season);
      continue;
    }
    for (const league of leagues) {
      if (!league.league_id) continue;
      const category: LeagueCategoryKey = categorizeLeague(league);
      const isBestBall = category === "best-ball-dynasty" || category === "best-ball-redraft";
      if (isBestBall && !settings.capture.includeBestBall) continue;

      found.push({
        sleeperLeagueId: league.league_id,
        season,
        leagueName: league.name ?? null,
        category,
        previousLeagueId: league.previous_league_id ?? null,
      });
    }
  }

  const { kept, skipped } = selectLeagueSeasons(found, settings);
  return { leagueSeasons: kept, skipped, failedSeasons };
}

/**
 * Cap a discovered list at `maxLeaguesPerRun`, MOST RECENT SEASON FIRST, and
 * at `maxLeaguesPerSeason` within any one season. Pure, so a run's cap
 * behavior is testable without a Sleeper call, and reused by the capture
 * step, which needs the same cap applied to the same input.
 *
 * A manager in 200 leagues gets their most recent seasons' worth rather than
 * an arbitrary slice of the whole list, so the report is always the newest
 * evidence available rather than whatever order Sleeper happened to answer
 * in.
 */
export function selectLeagueSeasons(
  found: DiscoveredLeagueSeason[],
  settings: ManagerPulseSettings,
): { kept: DiscoveredLeagueSeason[]; skipped: number } {
  const { maxLeaguesPerRun, maxLeaguesPerSeason } = settings.capture;

  const bySeason = new Map<number, DiscoveredLeagueSeason[]>();
  for (const leagueSeason of found) {
    const existing = bySeason.get(leagueSeason.season);
    if (existing) existing.push(leagueSeason);
    else bySeason.set(leagueSeason.season, [leagueSeason]);
  }

  const seasonsDesc = [...bySeason.keys()].sort((a, b) => b - a);

  const kept: DiscoveredLeagueSeason[] = [];
  let skipped = 0;

  for (const season of seasonsDesc) {
    const leagues = bySeason.get(season) ?? [];

    if (kept.length >= maxLeaguesPerRun) {
      skipped += leagues.length;
      continue;
    }

    const roomLeftInRun = maxLeaguesPerRun - kept.length;
    const perSeasonCap = Math.max(0, Math.min(maxLeaguesPerSeason, roomLeftInRun));
    const keepFromSeason = leagues.slice(0, perSeasonCap);

    kept.push(...keepFromSeason);
    skipped += leagues.length - keepFromSeason.length;
  }

  return { kept, skipped };
}
