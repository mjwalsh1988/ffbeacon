/**
 * The guarded entry point for league mode on the Beacon Breakdown page.
 *
 * League mode is genuinely expensive: a projection pass over every roster in the
 * league plus three season simulations. It is also driven by a URL parameter, so
 * it can be triggered by anyone who can construct a link. That combination needs
 * three guards, and the order they fail in matters.
 *
 *   1. Cache. The same (league, roster, player, player) question inside a short
 *      window returns the stored answer. Rosters do not change minute to minute,
 *      and a reader flipping between lenses must not pay for the work again.
 *   2. Rate limit. Counted per actor (auth user, else salted IP hash) using the
 *      same ledger as every other public endpoint here.
 *   3. Graceful degradation. A limited or failed run does NOT error the page. It
 *      returns a notice and the reader gets the ordinary comparison, because a
 *      broken league lookup should never cost them the thing they came for.
 *
 * Nothing here writes. See lib/breakdown/league-impact.ts for why that matters.
 */

import "server-only";
import { headers } from "next/headers";
import { SLEEPER_ID_PATTERN } from "@/lib/sleeper-id-pattern";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { resolveRateLimitActorKey } from "@/lib/rate-limit-actor";
import { resolveLiveWeek, WeekUnknownError } from "@/lib/live-week";
import { startedKickoffs } from "@/lib/game-day";
import { loadGameEnvironment } from "@/lib/nfl-game-environment";
import { loadLiveLineups } from "@/lib/league-schedule/live-lineups";
import { rawStarterIds, readRosteredPlayerPoints } from "@/lib/league-schedule/lineups";
import type { LeagueImpactInput } from "./league-impact";
import { DEFAULT_PLAYOFF_WEEK_START } from "@/lib/power-pulse/playoff-defaults";
import { loadPowerPulseSettings } from "@/lib/power-pulse/settings";
import { resolveProjectionSourceForWindow } from "@/lib/projections/source";
import { MIN_START_SIT_PLAYERS, MAX_START_SIT_PLAYERS } from "@/lib/start-sit/types";
import {
  calculateLeagueImpact,
  type LeagueImpactReport,
} from "./league-impact";

const RATE_BUCKET = "breakdown_league";
const RATE_WINDOW_SECONDS = 60;

/**
 * Deliberately generous, because the limit is checked before the cache and
 * therefore counts cache HITS as well as real computations.
 *
 * The reason it has to sit there is that resolving the actor calls `headers()`,
 * a dynamic API that cannot run inside `unstable_cache`. So the honest tradeoff
 * is: either the limit is tight and a reader who flips between the three lenses
 * twice gets throttled for work we never actually did, or it is loose and a few
 * cache hits pass through freely. The real cost is bounded by DISTINCT (league,
 * roster, player, player) tuples, and each of those computes at most once per
 * five minutes, so twenty requests a minute is nowhere near twenty computations
 * a minute unless someone is deliberately walking the input space.
 */
const RATE_MAX = 20;

/**
 * How long one computed answer is reused.
 *
 * Five minutes is long enough that flipping lenses, opening a tab, or sharing a
 * link with a leaguemate all land on the cached answer, and short enough that a
 * waiver claim processed this morning shows up in the numbers this afternoon.
 */
const CACHE_TTL_SECONDS = 300;

export { SLEEPER_ID_PATTERN };
export const SLEEPER_PLAYER_ID_PATTERN = /^[A-Za-z0-9]{1,32}$/;

export type LeagueModeResult = {
  report: LeagueImpactReport | null;
  /** Rendered as a status banner when league mode could not be delivered. */
  notice: string | null;
};

/** Fails closed: a limit we cannot evaluate is not a limit that passes. */
async function claimSlot(): Promise<boolean> {
  try {
    const requestHeaders = await headers();
    const actorKey = await resolveRateLimitActorKey(
      new Request("https://ffbeacon.internal/breakdown", { headers: requestHeaders }),
    );
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("try_claim_rate_limit" as never, {
      p_bucket: RATE_BUCKET,
      p_key: actorKey,
      p_max_requests: RATE_MAX,
      p_window_seconds: RATE_WINDOW_SECONDS,
    } as never);
    if (error) throw new Error(error.message);
    return Boolean(data);
  } catch (err) {
    console.error("[breakdown] league rate-limit check failed", err);
    return false;
  }
}

/**
 * The cached computation. Keyed on everything that can change the answer, so two
 * different questions never share an entry. The arguments are part of the key,
 * so a changed lineup or a new score in a live week is a new entry too.
 */
const cachedImpact = (key: string) =>
  unstable_cache(
    async (input: LeagueImpactInput) => calculateLeagueImpact(createAdminClient(), input),
    ["breakdown-league-impact", key],
    { revalidate: CACHE_TTL_SECONDS, tags: ["breakdown-league-impact"] },
  );

export type LeagueModeRequest = {
  /** Sleeper league id from the URL. */
  sleeperLeagueId: string;
  /** Sleeper roster id from the URL. */
  rosterId: number;
  /**
   * Sleeper ids of the players on the board, two to eight, in board order. A
   * pairwise call passes a two-element array; nothing below branches on
   * length, so that call keeps behaving exactly as it did when this took
   * `sleeperA` and `sleeperB` separately.
   */
  sleeperIds: (string | null)[];
};

/**
 * Resolve league mode for one page render. Never throws, never blocks the rest
 * of the page: every failure path returns a notice and a null report.
 */
export async function loadLeagueMode(
  request: LeagueModeRequest,
): Promise<LeagueModeResult> {
  if (!SLEEPER_ID_PATTERN.test(request.sleeperLeagueId)) {
    return { report: null, notice: "That league link does not look right." };
  }
  if (!Number.isInteger(request.rosterId) || request.rosterId <= 0) {
    return { report: null, notice: "That team link does not look right." };
  }
  if (
    request.sleeperIds.length < MIN_START_SIT_PLAYERS ||
    request.sleeperIds.length > MAX_START_SIT_PLAYERS
  ) {
    return { report: null, notice: "That comparison link does not look right." };
  }
  const sleeperIds = request.sleeperIds.map((id) =>
    id && SLEEPER_PLAYER_ID_PATTERN.test(id) ? id : null,
  );
  if (sleeperIds.every((id) => !id)) {
    return {
      report: null,
      notice:
        sleeperIds.length === 2
          ? "Neither of these players maps to a Sleeper id, so we cannot place them on a roster."
          : "None of these players maps to a Sleeper id, so we cannot place them on a roster.",
    };
  }

  const admin = createAdminClient();
  const { data: league, error: leagueError } = await admin
    .from("leagues")
    .select("id, season")
    .eq("sleeper_league_id", request.sleeperLeagueId)
    .maybeSingle();

  // A failed read is not a league that never synced.
  if (leagueError) {
    console.error("[breakdown] league read failed", leagueError);
    return {
      report: null,
      notice:
        "We could not load that league just now. The general comparison is below. Reload the page to try again.",
    };
  }

  if (!league) {
    return {
      report: null,
      notice:
        "That league did not finish syncing. Pick it again from the league list and it will fill in.",
    };
  }

  if (!(await claimSlot())) {
    return {
      report: null,
      notice:
        "Comparing against a live roster is heavy work and you have run a few in the last minute. The general comparison is below; try the league view again shortly.",
    };
  }

  try {
    // The report is for the live week, so an entry never outlives a rollover.
    const week = await resolveLiveWeek(admin, Number(league.season), DEFAULT_PLAYOFF_WEEK_START);
    if (week === null) return { report: null, notice: new WeekUnknownError().message };
    // In the key so a change of projection source does not serve the old one's
    // answer. calculateLeagueImpact resolves it the same way, from the same memos.
    const source = await resolveProjectionSourceForWindow({
      supabase: admin,
      season: Number(league.season),
      fromWeek: week,
      settings: (await loadPowerPulseSettings(admin)).beaconProjections,
    });
    // In the key too, so a kickoff is never answered with a report from before it.
    const slate = await loadGameEnvironment(admin, Number(league.season), week);
    if (slate.failed) throw new Error("the week's games could not be read");
    const started = startedKickoffs(slate.byTeam, Date.now());
    const startedTeams = Object.keys(started);
    const key = `${league.id}:${request.rosterId}:w${week}:${source}:${sleeperIds.map((id) => id ?? "-").join(":")}${startedTeams.length > 0 ? `:started-${startedTeams.join(",")}` : ""}`;
    const input: LeagueImpactInput = {
      leagueRowId: league.id,
      sleeperRosterId: request.rosterId,
      candidateSleeperIds: sleeperIds,
      startedKickoffs: started,
    };
    // Read outside the cache, because a failed read must never be stored.
    if (startedTeams.length > 0) {
      const rows = await loadLiveLineups(admin, {
        leagueRowId: league.id,
        sleeperLeagueId: request.sleeperLeagueId,
        season: Number(league.season),
        week,
        latestKickoffMs: Math.max(...Object.values(started)),
        nowMs: Date.now(),
      });
      input.liveLineups =
        rows?.map((row) => ({
          rosterId: Number(row.sleeper_roster_id),
          starters: rawStarterIds(row),
          points: Object.fromEntries(readRosteredPlayerPoints(row)),
        })) ?? null;
    }
    const outcome =
      input.liveLineups === null
        ? await calculateLeagueImpact(admin, input)
        : await cachedImpact(key)(input);
    if (!outcome.ok) return { report: null, notice: outcome.error };
    return { report: outcome.report, notice: null };
  } catch (err) {
    console.error("[breakdown] league impact failed", err);
    return {
      report: null,
      notice: "Something went wrong reading that league. The general comparison is below.",
    };
  }
}
