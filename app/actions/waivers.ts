"use server";

/**
 * The Waivers page's two actions (/leagues/[id]/waivers, cockpit CK-T231).
 *
 * Both hand off to the standalone FAAB calculator's own actions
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
 *   2. a signed-in reader and the cockpit switch on;
 *   3. one rate limit slot (the "waivers_reader" bucket), before any roster read;
 *   4. the reader's saved handle, the league row and the derived roster;
 *   5. the calculator's action, with the derived roster.
 * Every failure is a typed result with words. Nothing throws to the page.
 */

import { createAdminClient, createClient } from "@/lib/supabase/server";
import { leagueReaderId } from "@/lib/league-reader";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { resolveSleeperViewer } from "@/lib/sleeper-handle/resolve";
import { loadViewerCandidates } from "@/lib/league-positional-war-data";
import { matchViewerRoster } from "@/lib/league-viewer";
import { loadFaabSettings } from "@/lib/faab/settings";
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

/**
 * Steps 2 and 3: who is asking, and which roster in this league is theirs.
 * Returns the derived roster id, or a failure in words.
 */
async function deriveReaderRoster(
  sleeperLeagueId: string,
): Promise<{ ok: true; rosterId: number } | Failure> {
  try {
    if (!(await leagueReaderId())) {
      return { ok: false, error: "Sign in to price a bid in this league." };
    }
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

    const supabase = await createClient();
    // The reader's own saved handle only. A `?username=` link names somebody
    // else's handle, and a bid is priced for the reader's own roster.
    const viewer = await resolveSleeperViewer(supabase, undefined);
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
      return {
        ok: false,
        error: `We could not find a team owned by ${viewer.username} in this league.`,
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
