"use server";

/**
 * The trade calculator's league picker: a Sleeper username in, that user's
 * leagues out, then a sync of the one they pick.
 *
 * Thin wrappers over the shared cores the FAAB calculator uses
 * (lib/sleeper-leagues/**). Open to guests and nothing is saved to the account.
 * The order is validate, claim, work, so a typo costs none of the minute's
 * budget.
 */

import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { categorizeLeague, type LeagueCategoryKey } from "@/lib/league-category";
import { isLookupUsername } from "@/lib/lookup-username";
import { currentNflSeason } from "@/lib/nfl-season";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { getSleeperLeaguesOrNull, getSleeperUser } from "@/lib/sleeper";
import { listMemberLeagues } from "@/lib/sleeper-leagues/list-member-leagues";
import { syncMemberLeague } from "@/lib/sleeper-leagues/sync-member-league";

const CONNECT_RATE_MAX = 10;
const RATE_WINDOW_SECONDS = 60;

export type CalculatorLeagueChoice = {
  sleeperLeagueId: string;
  name: string;
  season: string;
  avatar: string | null;
  totalRosters: number | null;
  categoryKey: LeagueCategoryKey;
};

export type FindCalculatorLeaguesResult =
  | {
      ok: true;
      sleeperUserId: string;
      username: string;
      leagues: CalculatorLeagueChoice[];
    }
  | {
      ok: false;
      error: string;
      reason:
        | "invalid-input"
        | "rate-limited"
        | "unknown-user"
        | "lookup-failed"
        | "no-leagues"
        | "suspended";
    };

export async function findCalculatorLeagues(input: {
  username: string;
}): Promise<FindCalculatorLeaguesResult> {
  const username = String(input.username ?? "").trim();
  if (!isLookupUsername(username)) {
    return {
      ok: false,
      error: "That does not look like a Sleeper username.",
      reason: "invalid-input",
    };
  }

  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked, reason: "suspended" };

  // Fails closed: a limit we cannot evaluate is not a limit that passes.
  const claimed = await claimRateLimitSlot({
    bucket: "trade_calculator_connect",
    max: CONNECT_RATE_MAX,
    windowSeconds: RATE_WINDOW_SECONDS,
  });
  if (!claimed) {
    return {
      ok: false,
      error: "That is a lot of lookups in one minute. Give it a moment.",
      reason: "rate-limited",
    };
  }

  const sleeperUserId = (await getSleeperUser(username))?.user_id ?? null;
  if (!sleeperUserId) {
    return {
      ok: false,
      // Sleeper's lookup answers null for a failure too, so this must be true
      // of both.
      error: `We could not find a Sleeper user called ${username}. Check the spelling, or try again in a moment if Sleeper is slow.`,
      reason: "unknown-user",
    };
  }

  // Not the calendar year: from January it is still last year's season.
  const season = currentNflSeason();
  let { leagues } = await listMemberLeagues({ sleeperUserId, season });
  if (leagues.length === 0) {
    // The shared list reads a failed request as no leagues. Ask once more, only
    // on this path, so a failure is never reported as an empty account.
    const retry = await getSleeperLeaguesOrNull(sleeperUserId, season);
    if (retry === null) {
      return {
        ok: false,
        error: "Sleeper did not answer, so we could not load those leagues. Try again in a moment.",
        reason: "lookup-failed",
      };
    }
    if (retry.length === 0) {
      return {
        ok: false,
        error: `No ${season} leagues found for ${username}.`,
        reason: "no-leagues",
      };
    }
    leagues = retry;
  }

  return {
    ok: true,
    sleeperUserId,
    username,
    leagues: leagues
      .map((league) => ({
        sleeperLeagueId: league.league_id,
        name: league.name,
        season: league.season,
        avatar: league.avatar ?? null,
        totalRosters: league.total_rosters ?? null,
        categoryKey: categorizeLeague(league),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })),
  };
}

export type SyncCalculatorLeagueResult = { ok: true } | { ok: false; error: string };

/**
 * Sync the picked league so its stored rosters are there to load. The
 * per-visitor claim inside the on-demand sync is the gate, as it is for FAAB.
 */
export async function syncCalculatorLeague(input: {
  sleeperLeagueId: string;
  sleeperUserId: string;
}): Promise<SyncCalculatorLeagueResult> {
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };

  const result = await syncMemberLeague(input, {
    actorRequestUrl: "https://ffbeacon.internal/trade-calculator",
    actorKeyFailedLog: "[trade-calculator] could not derive a sync limit key",
    withBudget: false,
  });
  if (!result.ok) return result;
  if (result.standing.rosterCount === 0) {
    return {
      ok: false,
      error:
        "Sleeper gave us no rosters for that league, so there is nothing to build a trade from yet.",
    };
  }
  return { ok: true };
}
