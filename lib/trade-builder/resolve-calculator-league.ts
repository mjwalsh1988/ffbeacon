import "server-only";

import { isSleeperLeagueId, loadCurrentLeague } from "@/lib/cockpit/current-league";
import { ownsRosterIn } from "@/lib/cockpit/remember-league-decision";
import { refreshStaleLeagues } from "@/lib/league-on-demand-sync";
import { loadViewerCandidates } from "@/lib/league-positional-war-data";
import { isLookupUsername } from "@/lib/lookup-username";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { loadSavedSleeperHandle } from "@/lib/sleeper-handle/resolve";
import type { SavedSleeperHandle } from "@/lib/sleeper-handle/types";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import {
  loadCalculatorLeague,
  type CalculatorLeague,
  type StoredCalculatorLeague,
} from "./load-calculator-league";

/**
 * Which face the trade calculator shows: a stored league, or open mode with the
 * league picker.
 *
 * THE ROSTERS ARE CURRENT FOR A MEMBER, by owner rule: a league last synced
 * outside the league cache window is synced again before it is read. A guest never
 * causes a sync, so a crawler cannot spend the shared Sleeper budget. Either way
 * the stored row decides afterwards: not fresh means the stale rosters notice.
 * With no league there is no Sleeper request.
 *
 * The address is a stranger's input. `league` and `user` must be digits and
 * `username` must look like a Sleeper name, or each is ignored. `user` only
 * preselects which team is the reader's, so nothing private depends on it.
 * `league=none` is the reader asking for no league. With no league in the
 * address, a member's stored current league is opened only if the hint still
 * holds (currentLeagueHint below).
 *
 * A league is loaded only past the league page budget, which the caller hands in
 * as `allowLeague` (refuseLeagueView, lib/league-view-gate.ts): anyone can ask
 * for a league here, so it costs the database what a league page does.
 */

export type CalculatorLeagueParams = {
  league?: string | string[];
  username?: string | string[];
  user?: string | string[];
};

export type CalculatorLeagueView =
  | { mode: "open"; picker: { initialUsername: string | null; notice: string | null } }
  | {
      mode: "league";
      league: CalculatorLeague;
      username: string | null;
      /** What links to the league carry: null for a reader on their own saved
       *  handle, who moves between league pages on clean addresses. */
      linkUsername: string | null;
      signedIn: boolean;
      noLeagueHref: string;
      staleRosters: boolean;
    };

const NO_LEAGUE_HREF = "/tools/trade-calculator?league=none";
const NOT_STORED_NOTICE =
  "That league is not loaded yet. Enter a Sleeper username and choose it to load it.";
const FAILED_NOTICE = "That league could not be read. Try again in a moment.";
const BUSY_NOTICE = "League mode is busy right now. Try again in a minute.";

export type CalculatorReader = {
  userId: string | null;
  savedUsername?: string | null;
  /** The whole saved handle, so the loader does not read it a second time. */
  savedHandle?: SavedSleeperHandle | null;
  /** Claims one league load. False means the league must not be read. */
  allowLeague: (sleeperLeagueId: string) => Promise<boolean>;
};

/** A repeated parameter arrives as an array and is ignored, like any other junk. */
const digits = (value: unknown) => (isSleeperLeagueId(value) ? value : null);

/**
 * The member's current league is only a hint, so it is re-derived here as the
 * league bar does: the member home switch is on and the STORED rosters say the
 * saved handle's Sleeper user id still holds a roster there. Anything else,
 * a failed read included, is no league.
 */
async function currentLeagueHint(reader: CalculatorReader): Promise<string | null> {
  try {
    if (!(await loadSiteLayout()).cockpit.memberHome) return null;
    const supabase = await createClient();
    const current = await loadCurrentLeague(supabase);
    if (!current) return null;
    const handle =
      reader.savedHandle === undefined
        ? await loadSavedSleeperHandle(supabase)
        : reader.savedHandle;
    if (!handle?.sleeperUserId) return null;
    const candidates = await loadViewerCandidates(supabase, current.leagueRowId);
    return ownsRosterIn(candidates, handle.sleeperUserId) ? current.sleeperLeagueId : null;
  } catch {
    return null;
  }
}

export async function resolveCalculatorLeague(
  params: CalculatorLeagueParams,
  reader: CalculatorReader,
): Promise<CalculatorLeagueView> {
  const named =
    typeof params.username === "string" && isLookupUsername(params.username)
      ? params.username
      : null;
  const username = named ?? reader.savedUsername ?? null;
  const own = reader.savedUsername ?? reader.savedHandle?.username;
  const linkUsername =
    named && named.trim().toLowerCase() !== own?.trim().toLowerCase() ? named : null;
  const open = (notice: string | null): CalculatorLeagueView => ({
    mode: "open",
    picker: { initialUsername: username, notice },
  });

  if (params.league === "none") return open(null);

  let leagueId = digits(params.league);
  if (!leagueId && reader.userId) leagueId = await currentLeagueHint(reader);
  if (!leagueId) return open(null);

  let stored: StoredCalculatorLeague | null;
  try {
    if (!(await reader.allowLeague(leagueId))) return open(BUSY_NOTICE);
    if (reader.userId) {
      // The derived half runs too, as on Trade Ideas: the core half alone drops
      // the stored playoff brackets and leaves transactions an hour behind.
      // Never throws, and a failure leaves the stored row not fresh.
      await refreshStaleLeagues(createAdminClient(), [leagueId], {
        derived: true,
        max: 1,
        concurrency: 1,
      });
    }
    stored = await loadCalculatorLeague(leagueId, {
      username: named,
      sleeperUserId: digits(params.user),
      userId: reader.userId,
      savedHandle: reader.savedHandle,
    });
  } catch (err) {
    console.error("[trade-calculator] league read failed", err);
    return open(FAILED_NOTICE);
  }
  if (!stored) return open(NOT_STORED_NOTICE);
  const { rostersFresh, ...league } = stored;

  return {
    mode: "league",
    league,
    username,
    linkUsername,
    signedIn: reader.userId !== null,
    noLeagueHref: NO_LEAGUE_HREF,
    // The stored row is the authority: a sync that failed a moment ago leaves
    // it stale, and one that this load then completed leaves it fresh.
    staleRosters: !rostersFresh,
  };
}
