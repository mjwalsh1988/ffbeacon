import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { currentNflSeason, type SleeperLeague } from "@/lib/sleeper";
import { getMemberLeagueListOrNull } from "@/lib/sleeper-leagues/cached-league-list";
import {
  ensureSleeperUserId,
  loadSavedSleeperHandle,
} from "@/lib/sleeper-handle/resolve";
import type { SavedSleeperHandle } from "@/lib/sleeper-handle/types";
import { deriveStatusVariant } from "@/lib/sleeper-to-format";
import { resolveSourceSlug } from "@/lib/preferences";
import {
  loadSearchedTeamStatuses,
  type LeagueTeamStatusSummary,
} from "@/lib/league-team-status-data";
import { loadBulkSyncState } from "@/lib/league-bulk-sync";
import type { BulkSyncState } from "@/lib/league-bulk-sync-types";
import {
  loadPlayerExposure,
  EMPTY_PLAYER_EXPOSURE,
  type PlayerExposure,
} from "@/lib/player-exposure";

/**
 * A signed-in member's league list and everything the league table needs to
 * draw it, loaded once. Used by /my-beacon/sleeper-leagues and by the cockpit
 * home (CK-T130).
 *
 * ONE SLEEPER LEAGUE REQUEST, AT MOST
 *   The saved identity carries the Sleeper user id, so the league list is
 *   fetched straight from it: one request. There is none when no handle is
 *   saved or the handle has no id. `ensureSleeperUserId` fills the id in for a
 *   row saved before migration 0268 (one metered lookup, written back, so the
 *   next visit skips it). The league list itself is kept for 15 minutes
 *   (lib/sleeper-leagues/cached-league-list.ts), so most visits make no
 *   request. Nothing else here is cached, so a caller that needs the result in
 *   two places starts this ONCE and shares the promise.
 *
 * A FAILED REQUEST IS NOT AN EMPTY LIST
 *   `leaguesFailed` is true when Sleeper did not answer the league request.
 *   `leagues` is then [] only because there is nothing to list; it does not
 *   mean the reader has no leagues. Every caller decides what to show:
 *   the cockpit home shows the failure, and /my-beacon/sleeper-leagues, which
 *   has always read a failure as "no active leagues", ignores the flag.
 *
 * Reads run through the caller's session client, so row level security scopes
 * every one of them to the reader. `userId` is the signed-in reader's own id
 * from supabase.auth.getUser(), never a value from the request.
 */

export type MemberLeaguesOptions = {
  /**
   * The My Beacon only extra: player exposure across the reader's leagues,
   * read in parallel with the team statuses. Off by default, so the cockpit
   * home does not pay for a read it never shows. When off, `exposure` is
   * EMPTY_PLAYER_EXPOSURE.
   */
  includeExposure?: boolean;
};

export type MemberLeagues = {
  /**
   * The saved Sleeper handle, after the one attempt to fill in a missing
   * Sleeper user id. Null when the reader has saved nothing.
   */
  handle: SavedSleeperHandle | null;
  /** The Sleeper user id the league request was made with, or null. */
  sleeperUserId: string | null;
  /**
   * A handle is saved but Sleeper could not confirm an id for it. This is the
   * HANDLE lookup, not the league request: no league request was made.
   */
  handleLookupFailed: boolean;
  /**
   * Set beside `handleLookupFailed` when Sleeper did confirm the account and
   * another FF Beacon account has it saved. Reloading does not help.
   */
  handleTaken?: true;
  /**
   * The saved handle could not be read. `handle` is then null, and it does not
   * mean the reader has saved nothing.
   */
  handleReadFailed?: true;
  /** The NFL season the list is for, as Sleeper names it ("2026"). */
  season: string;
  /**
   * The reader's leagues for `season`. Empty when there is no id, when
   * Sleeper answered with none, and when the request failed: read
   * `leaguesFailed` to tell the last one apart.
   */
  leagues: SleeperLeague[];
  /** True when the Sleeper league request itself failed. */
  leaguesFailed: boolean;
  /**
   * Standing per league id, from stored rows only (this never starts a sync,
   * so a league nobody has opened has no entry). Empty with no leagues.
   */
  teamStatuses: Record<string, LeagueTeamStatusSummary>;
  /**
   * True when the standings read failed. `teamStatuses` is then empty and says
   * nothing about any league.
   */
  teamStatusesFailed: boolean;
  /** The reader's resolved value source slug (DB, then cookie, then default). */
  sourceSlug: string | null;
  /**
   * The reader's newest Sync all batch. Always loaded, handle or not. Passing
   * it to LeagueResults is what turns the Sync all button on. Null when the
   * read failed.
   */
  bulkSync: BulkSyncState | null;
  /** Player exposure, or EMPTY_PLAYER_EXPOSURE when the option is off. */
  exposure: PlayerExposure;
};

export async function loadMemberLeagues(
  supabase: SupabaseClient<Database>,
  userId: string,
  options: MemberLeaguesOptions = {},
): Promise<MemberLeagues> {
  const includeExposure = options.includeExposure ?? false;

  let handleReadFailed = false;
  // None of these needs another's answer, so they go together.
  const [saved, resolvedSource, bulkSync] = await Promise.all([
    loadSavedSleeperHandle(supabase, { onReadFailed: () => void (handleReadFailed = true) }),
    resolveSourceSlug(supabase, undefined),
    // The reader's newest Sync all batch, read through their own session client
    // (the owner-select policies on both queue tables are what scope it).
    loadBulkSyncState(supabase, userId),
  ]);

  const season = currentNflSeason();

  // A row written before migration 0268 has no id yet. One lookup fills it in
  // and stores it; a failed lookup returns the handle unchanged, which is the
  // "no longer resolves" state, never a reason to clear anything.
  let handleTaken = false;
  const handle =
    saved && !saved.sleeperUserId
      ? await ensureSleeperUserId(supabase, saved, { onTaken: () => void (handleTaken = true) })
      : saved;
  const sleeperUserId = handle?.sleeperUserId ?? null;
  const handleLookupFailed = Boolean(handle) && !sleeperUserId;

  let leagues: SleeperLeague[] = [];
  let leaguesFailed = false;
  // Standing per league, read from cache only. Same contract as the public
  // tool: this never triggers a sync, so unopened leagues report pending.
  let teamStatuses: Record<string, LeagueTeamStatusSummary> = {};
  let teamStatusesFailed = false;
  let exposure: PlayerExposure = EMPTY_PLAYER_EXPOSURE;

  if (sleeperUserId) {
    // At most one Sleeper request. Null is a failed request, [] is an answer.
    const answer = await getMemberLeagueListOrNull(sleeperUserId, season);
    leaguesFailed = answer === null;
    leagues = answer ?? [];
    if (leagues.length > 0) {
      const leagueIds = leagues.map((l) => l.league_id);
      // Independent reads against the same synced rows, so they go together.
      const [statusMap, exposureResult] = await Promise.all([
        loadSearchedTeamStatuses(
          supabase,
          leagueIds,
          sleeperUserId,
          Number(season),
          resolvedSource.slug,
          // Redraft rooms get the redraft wording on their tag. Read off the
          // Sleeper payload we already have, not our own table.
          Object.fromEntries(
            leagues.map((l) => [l.league_id, deriveStatusVariant(l)]),
          ),
        ),
        includeExposure
          ? loadPlayerExposure(supabase, leagueIds, sleeperUserId)
          : Promise.resolve(EMPTY_PLAYER_EXPOSURE),
      ]);
      teamStatuses = Object.fromEntries(statusMap);
      teamStatusesFailed = statusMap.readFailed === true;
      exposure = exposureResult;
    }
  }

  return {
    handle,
    sleeperUserId,
    handleLookupFailed,
    ...(handleTaken ? { handleTaken } : {}),
    ...(handleReadFailed ? { handleReadFailed } : {}),
    season,
    leagues,
    leaguesFailed,
    teamStatuses,
    teamStatusesFailed,
    sourceSlug: resolvedSource.slug,
    bulkSync,
    exposure,
  };
}

/**
 * What a reader is told when their saved handle could not be confirmed. The
 * lookup may only have timed out, so it never says the account is gone. Pass
 * `handleTaken` for the one case where Sleeper did answer: the words are the
 * save form's own.
 */
export function handleUnconfirmedMessage(username: string, taken = false): string {
  if (taken) {
    return `The Sleeper account "${username}" is already saved on another FF Beacon account. If it is yours, contact us.`;
  }
  return `We could not confirm "${username}" with Sleeper just now. If you have changed your Sleeper username, save the new one here. If not, Sleeper may be slow, so reload the page in a minute.`;
}

/**
 * The name a league table or a cross-league panel matches a roster against.
 * Sleeper's display name is what league_users stores, so it leads; the handle
 * is the fallback for an identity saved before a display name was captured.
 *
 * This is for matching and for the My Beacon page's existing links. The
 * cockpit home passes null as the league table's sleeperUsername, so a saved
 * member's league links stay clean URLs.
 */
export function memberRosterMatchName(
  handle: SavedSleeperHandle | null,
): string | null {
  return handle?.displayName ?? handle?.username ?? null;
}
