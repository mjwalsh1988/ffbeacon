"use server";

import { createAdminClient, createClient } from "@/lib/supabase/server";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { refreshStaleLeagues } from "@/lib/league-on-demand-sync";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { staleRostersNotice } from "@/lib/stale-rosters-notice";
import {
  findFreeAgentLeagues,
  MAX_SEARCHED_LEAGUES,
  type FreeAgentReport,
} from "@/lib/free-agent-finder";
import { loadReserveNotice } from "@/lib/free-agent-reserve-notice";

/**
 * The Free Agent Finder's one server call.
 *
 * A server action rather than a route handler because this is a dashboard-only
 * lookup with no shareable URL and no cache to key: the reader picks a player,
 * we answer, and the answer is worth nothing to anyone else.
 *
 * WHY THE LEAGUE IDS COME FROM THE CLIENT
 *   We do not store which Sleeper leagues a reader is in; the page learns that
 *   from Sleeper at render time and hands it down. Deriving it again here would
 *   mean a second Sleeper round trip on every keystroke-driven search, which is
 *   exactly what this feature is supposed to avoid.
 *
 *   That is safe because it grants nothing. Rosters are public data under RLS
 *   and the public League Pulse tool already renders any league's rosters to
 *   anyone who asks, so a caller passing a league id they are not in learns
 *   nothing they could not read from /leagues/<id>. The auth gate below is
 *   about keeping this a member surface, not about protecting the rows.
 *
 * REFRESHES, NEVER IMPORTS. A stored league last synced over an hour ago is
 * resynced before its rosters are read, the same 60-minute rule League Pulse
 * runs on, so "he is free there" is not an answer from last week. A league
 * nobody has pulsed is still not pulled in: it comes back counted as
 * unanswered, never as "he is available".
 */

/**
 * How many stale leagues one search refreshes. A portfolio can run to
 * MAX_SEARCHED_LEAGUES, and four Sleeper calls each for all of them would turn a
 * search into a minute-long wait. The stalest go first, so a few searches work
 * through a large portfolio; the rest are read as stored meanwhile.
 */
const MAX_REFRESHED_PER_SEARCH = 12;

/** Sleeper player ids are numeric strings; team defenses are alphabetic codes. */
const PLAYER_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
/** League and user ids are Sleeper's own long numeric ids. */
const SLEEPER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export type FreeAgentSearchResult =
  | {
      ok: true;
      report: FreeAgentReport;
      reserveNotice: string | null;
      /** Set when some leagues were read from rosters that could not be refreshed. */
      staleNotice: string | null;
    }
  | { ok: false; error: string };

export async function searchFreeAgent(input: {
  sleeperPlayerId: string;
  sleeperLeagueIds: string[];
  sleeperUserId: string | null;
}): Promise<FreeAgentSearchResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in" };
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };

  const sleeperPlayerId = String(input.sleeperPlayerId ?? "");
  if (!PLAYER_ID_PATTERN.test(sleeperPlayerId)) {
    return { ok: false, error: "Invalid player id" };
  }

  const sleeperUserId =
    input.sleeperUserId && SLEEPER_ID_PATTERN.test(String(input.sleeperUserId))
      ? String(input.sleeperUserId)
      : null;

  const sleeperLeagueIds = (
    Array.isArray(input.sleeperLeagueIds) ? input.sleeperLeagueIds : []
  )
    .filter((id): id is string => typeof id === "string")
    .filter((id) => SLEEPER_ID_PATTERN.test(id))
    .slice(0, MAX_SEARCHED_LEAGUES);
  if (sleeperLeagueIds.length === 0) {
    return { ok: false, error: "No leagues to search" };
  }

  // One search can refresh a dozen leagues from Sleeper, and the league list
  // comes from the browser, so each member gets a per-minute limit. A claim
  // that cannot be checked is refused too, so the sentence fits both.
  if (
    !(await claimRateLimitSlot({ bucket: "free_agent_search", max: 20, windowSeconds: 60 }))
  ) {
    return { ok: false, error: "We could not run that search just now. Try again in a minute." };
  }

  // Rosters are the only thing read, so the core half is enough.
  const refresh = await refreshStaleLeagues(createAdminClient(), sleeperLeagueIds, {
    derived: false,
    max: MAX_REFRESHED_PER_SEARCH,
    concurrency: 4,
  });

  const [report, reserveNotice] = await Promise.all([
    findFreeAgentLeagues(supabase, {
      sleeperPlayerId,
      sleeperLeagueIds,
      sleeperUserId,
    }),
    loadReserveNotice(createAdminClient(), sleeperPlayerId),
  ]);
  return { ok: true, report, reserveNotice, staleNotice: staleRostersNotice(refresh) };
}
