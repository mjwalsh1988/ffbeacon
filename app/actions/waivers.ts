"use server";

/**
 * The Waivers page's actions (/leagues/[id]/waivers, cockpit CK-T231 and
 * CK-T421).
 *
 * The list and the bid hand off to the standalone FAAB calculator's own actions
 * (app/tools/faab/actions.ts), so the free agent list and the bid are the
 * numbers /tools/faab gives for the same league, roster and player: the same
 * validation, the same rate-limit buckets claimed by those actions, the same
 * pricing. Nothing is calculated a second way here.
 *
 * What this file adds is WHOSE roster. The calculator's `runLeagueBid` takes a
 * roster id from the browser. These actions never do: the roster is derived on
 * the server from the signed-in reader's own saved Sleeper handle and the stored
 * rosters, through `matchViewerRoster`, the one rule every league page uses.
 *
 * Order in each action, and it matters:
 *   1. the input shapes, before anything is read;
 *   2. a signed-in reader whose account is not suspended, and the cockpit switch on;
 *   3. one rate limit slot (the "waivers_reader" bucket), before any roster read;
 *   4. the reader's saved handle, the league row and the derived roster;
 *   5. the calculator's action, with the derived roster.
 * Every failure is a typed result with words. Nothing throws to the page.
 *
 * "Also free in" (findAlsoFreeLeagues) keeps steps 1 to 3, then reads STORED
 * rosters only: no Sleeper request and no league sync.
 */

import { createAdminClient, createClient } from "@/lib/supabase/server";
import { leagueReaderId } from "@/lib/league-reader";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { loadSavedSleeperHandle, resolveSleeperViewer } from "@/lib/sleeper-handle/resolve";
import { ACCOUNT_UNREAD_RETRY } from "@/lib/sleeper-handle/types";
import { findFreeAgentLeagues } from "@/lib/free-agent-finder";
import { fetchAllRowsInChunks } from "@/lib/supabase/fetch-all";
import { fetchOwnedRosters } from "@/lib/owned-rosters";
import { sameNameDetails } from "@/lib/same-name-leagues";
import { loadViewerCandidates } from "@/lib/league-positional-war-data";
import { matchViewerRoster } from "@/lib/league-viewer";
import { loadFaabSettings } from "@/lib/faab/settings";
import { loadChoppedOutTeam } from "@/lib/chopped/reader-out";
import { leagueUsesFaab } from "@/lib/league-waivers/faab-budget";
import {
  fetchLeagueFreeAgents,
  runLeagueBid,
  type FreeAgentsResult,
  type LeagueBidResult,
} from "@/app/tools/faab/actions";

/** Same window and ceiling as the calculator's free agent action (app/tools/faab/actions.ts). */
const READER_RATE_MAX = 30;
const READER_RATE_WINDOW_SECONDS = 60;

const LEAGUE_ID_PATTERN = /^\d{1,32}$/;
const PLAYER_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
const SLUG_PATTERN = /^[a-z0-9-]{1,64}$/;

type Failure = { ok: false; error: string };

/** A slug that is a preference, not a permission: absent is null, bad is false. */
function readSlug(value: unknown): string | null | false {
  if (value === null || value === undefined || value === "") return null;
  const slug = String(value);
  return SLUG_PATTERN.test(slug) ? slug : false;
}

/** Steps 2 and 3: a signed-in reader in good standing, the switch on, one rate limit slot. */
async function admitReader(signedOutError: string): Promise<Failure | null> {
  if (!(await leagueReaderId())) {
    return { ok: false, error: signedOutError };
  }
  const suspended = await suspendedRefusal();
  if (suspended) return { ok: false, error: suspended };
  if (!(await loadSiteLayout()).cockpit.leagueJobs) {
    return { ok: false, error: "Waivers is not open yet." };
  }
  if (
    !(await claimRateLimitSlot({
      bucket: "waivers_reader",
      max: READER_RATE_MAX,
      windowSeconds: READER_RATE_WINDOW_SECONDS,
    }))
  ) {
    return { ok: false, error: "Slow down a moment and try that again." };
  }
  return null;
}

/**
 * Who is asking, and which roster in this league is theirs.
 * Returns the derived roster id, or a failure in words.
 */
async function deriveReaderRoster(
  sleeperLeagueId: string,
): Promise<{ ok: true; rosterId: number } | Failure> {
  try {
    const refused = await admitReader("Sign in to price a bid in this league.");
    if (refused) return refused;

    const supabase = await createClient();
    // The reader's own saved handle only. A `?username=` link names somebody
    // else's handle, and a bid is priced for the reader's own roster.
    let accountUnread = false;
    const viewer = await resolveSleeperViewer(supabase, undefined, {
      onReadFailed: () => void (accountUnread = true),
    });
    if (!viewer && accountUnread) return { ok: false, error: ACCOUNT_UNREAD_RETRY };
    if (!viewer) {
      return {
        ok: false,
        error: "Save your Sleeper username in your account and we can find your team in this league.",
      };
    }

    const { data: league } = await createAdminClient()
      .from("leagues")
      .select("id, metadata")
      .eq("sleeper_league_id", sleeperLeagueId)
      .maybeSingle();
    if (!league) {
      return { ok: false, error: "We do not hold this league yet. Open its page again in a moment." };
    }
    if (!leagueUsesFaab(league.metadata)) {
      return {
        ok: false,
        error: "This league does not use a FAAB budget, so there is no bid to price here.",
      };
    }

    const candidates = await loadViewerCandidates(supabase, league.id);
    const rosterId = matchViewerRoster(
      candidates,
      viewer.username,
      null,
      viewer.sleeperUserId,
    );
    if (rosterId === null) {
      // With no confirmed Sleeper id only the name was compared, which misses a
      // team whose owner shows another name.
      if (accountUnread) {
        return {
          ok: false,
          error: `We could not confirm "${viewer.username}" with Sleeper just now, so we could not find your team. Try again in a moment.`,
        };
      }
      return {
        ok: false,
        error: `We could not find a team owned by ${viewer.username} in this league.`,
      };
    }
    // The metadata in hand answers a league that cannot chop with no read.
    const out = await loadChoppedOutTeam(
      createAdminClient(),
      league.id,
      rosterId,
      league.metadata,
    );
    if (out) {
      return {
        ok: false,
        error: `Your team was chopped in week ${out.week}, so there are no waiver bids to price.`,
      };
    }
    return { ok: true, rosterId };
  } catch (err) {
    console.error("[waivers] could not find the reader's roster", err);
    return { ok: false, error: "Something went wrong finding your team. Try again." };
  }
}

/** The league's free agents, the list the calculator shows for this league. */
export async function loadWaiverFreeAgents(input: {
  sleeperLeagueId: string;
  /** The header's format, used only for a league with no board of its own. */
  formatSlug: string;
  /** The reader's resolved source, the one the page's masthead used. */
  sourceSlug: string | null;
}): Promise<FreeAgentsResult> {
  const sleeperLeagueId = String(input?.sleeperLeagueId ?? "");
  if (!LEAGUE_ID_PATTERN.test(sleeperLeagueId)) {
    return { ok: false, error: "Invalid league id" };
  }
  const formatSlug = readSlug(input.formatSlug);
  const sourceSlug = readSlug(input.sourceSlug);
  if (!formatSlug || sourceSlug === false) {
    return { ok: false, error: "Invalid format or source" };
  }

  const roster = await deriveReaderRoster(sleeperLeagueId);
  if (!roster.ok) return roster;

  try {
    return await fetchLeagueFreeAgents({ sleeperLeagueId, formatSlug, sourceSlug });
  } catch (err) {
    console.error("[waivers] free agent list failed", err);
    return { ok: false, error: "Something went wrong reading that league's rosters." };
  }
}

/** Price one bid for the reader's own roster in this league. */
export async function priceWaiverBid(input: {
  sleeperLeagueId: string;
  playerId: string;
  sourceSlug: string | null;
}): Promise<LeagueBidResult> {
  const sleeperLeagueId = String(input?.sleeperLeagueId ?? "");
  if (!LEAGUE_ID_PATTERN.test(sleeperLeagueId)) {
    return { ok: false, error: "Invalid league id" };
  }
  const playerId = String(input.playerId ?? "");
  if (!PLAYER_ID_PATTERN.test(playerId)) {
    return { ok: false, error: "Invalid player id" };
  }
  const sourceSlug = readSlug(input.sourceSlug);
  if (sourceSlug === false) return { ok: false, error: "Invalid source" };

  const roster = await deriveReaderRoster(sleeperLeagueId);
  if (!roster.ok) return roster;

  try {
    // The calculator's default need, which is what its league mode sends
    // before a reader touches the manual form. A league here always has its
    // own budget (deriveReaderRoster), so no fallback budget is sent.
    const settings = await loadFaabSettings(createAdminClient());
    return await runLeagueBid({
      sleeperLeagueId,
      sleeperRosterId: roster.rosterId,
      candidateSleeperId: playerId,
      needLevel: settings.userDefaults.defaultNeed,
      sourceSlug,
    });
  } catch (err) {
    console.error("[waivers] bid failed", err);
    return { ok: false, error: "Something went wrong pricing that bid. Try again." };
  }
}

export type AlsoFreeResult =
  | {
      ok: true;
      /**
       * The reader's other leagues where the player is on no stored roster.
       * `detail` is set only when the name collides (lib/same-name-leagues.ts).
       */
      free: { sleeperLeagueId: string; name: string; detail?: string }[];
      /** How many other leagues were answered. Zero means we hold none. */
      checked: number;
      /** All the other leagues we hold, set only when some were not checked. */
      held?: number;
    }
  | Failure;

const ALSO_FREE_ERROR = "Something went wrong checking your other leagues. Try again.";

/**
 * "Also free in" for one player (CK-T421).
 *
 * The other leagues are the ones of this league's season in which a stored
 * roster is owned or co-owned by the reader's saved Sleeper id. A league with
 * no stored rosters cannot appear, so it is never reported as free.
 */
export async function findAlsoFreeLeagues(input: {
  sleeperLeagueId: string;
  playerId: string;
}): Promise<AlsoFreeResult> {
  const sleeperLeagueId = String(input?.sleeperLeagueId ?? "");
  if (!LEAGUE_ID_PATTERN.test(sleeperLeagueId)) {
    return { ok: false, error: "Invalid league id" };
  }
  const playerId = String(input.playerId ?? "");
  if (!PLAYER_ID_PATTERN.test(playerId)) {
    return { ok: false, error: "Invalid player id" };
  }

  try {
    const refused = await admitReader("Sign in to check your other leagues.");
    if (refused) return refused;

    const supabase = await createClient();
    // The stored id only. Resolving a handle would be a Sleeper request.
    let accountUnread = false;
    const saved = await loadSavedSleeperHandle(supabase, {
      onReadFailed: () => void (accountUnread = true),
    });
    if (accountUnread) return { ok: false, error: ACCOUNT_UNREAD_RETRY };
    const sleeperUserId = saved?.sleeperUserId;
    if (!sleeperUserId) {
      return {
        ok: false,
        error: "Save your Sleeper username in your account and we can check your other leagues.",
      };
    }

    const { data: league, error: leagueError } = await supabase
      .from("leagues")
      .select("season, name")
      .eq("sleeper_league_id", sleeperLeagueId)
      .maybeSingle();
    if (leagueError) throw new Error(leagueError.message);
    const season = league?.season;
    if (season == null) {
      return { ok: false, error: "We do not hold this league yet. Open its page again in a moment." };
    }

    const owned = await fetchOwnedRosters<{
      wins: number | null;
      losses: number | null;
      ties: number | null;
    }>(supabase, {
      sleeperUserId,
      columns: "wins, losses, ties",
      label: "also free in: rosters",
    });
    const others = await fetchAllRowsInChunks(
      "also free in: leagues",
      [...new Set(owned.map((r) => r.league_id))],
      (chunk, from, to) =>
        supabase
          .from("leagues")
          .select("id, sleeper_league_id, total_rosters")
          .in("id", chunk)
          .eq("season", season)
          .neq("sleeper_league_id", sleeperLeagueId)
          .order("id", { ascending: true })
          .range(from, to),
    );
    if (others.length === 0) return { ok: true, free: [], checked: 0 };

    const report = await findFreeAgentLeagues(supabase, {
      sleeperPlayerId: playerId,
      sleeperLeagueIds: others.map((l) => l.sleeper_league_id),
      sleeperUserId,
    });
    // Every id above has a stored roster, so no answered league is a failure.
    if (report.leagues.length === 0) return { ok: false, error: ALSO_FREE_ERROR };
    const free = report.leagues.filter((l) => l.isFreeAgent);
    // The record is read from the roster row that matched the reader.
    const rosterByLeague = new Map(owned.map((r) => [r.league_id, r]));
    const otherBySleeperId = new Map(others.map((l) => [l.sleeper_league_id, l]));
    const details = sameNameDetails(
      free.map((l) => {
        const other = otherBySleeperId.get(l.sleeperLeagueId);
        const roster = other ? rosterByLeague.get(other.id) : undefined;
        return {
          id: l.sleeperLeagueId,
          name: l.leagueName,
          teams: other?.total_rosters ?? null,
          wins: roster?.wins ?? null,
          losses: roster?.losses ?? null,
          ties: roster?.ties ?? null,
        };
      }),
      league?.name ?? null,
    );
    return {
      ok: true,
      free: free.map((l) => {
        const detail = details.get(l.sleeperLeagueId);
        return { sleeperLeagueId: l.sleeperLeagueId, name: l.leagueName, ...(detail ? { detail } : {}) };
      }),
      checked: report.leagues.length,
      // The finder stops at its ceiling, so say so when it did.
      ...(others.length > report.leagues.length ? { held: others.length } : {}),
    };
  } catch (err) {
    console.error("[waivers] also free in failed", err);
    return { ok: false, error: ALSO_FREE_ERROR };
  }
}
