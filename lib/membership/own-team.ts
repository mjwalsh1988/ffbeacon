import "server-only";

/**
 * Which team in a league belongs to the signed-in FF Beacon account.
 *
 * This is proof of ownership, for anything a member may do only with their own
 * team. The answer comes from the Sleeper user id saved on the account and the
 * stored rosters, and from nothing in the request: a ?username= or ?roster=
 * value says who a page is showing, never who is reading it.
 *
 * A co-owner on Sleeper owns the team too (rosterOwnedBy in league-viewer.ts).
 *
 * "unknown" is not "owns nothing". It means the question could not be answered,
 * and every caller must deny on it. ownsRoster does.
 *
 *   const team = await loadOwnTeam(league.id);   // leagues.id, the row uuid
 *   if (!ownsRoster(team, rosterId)) refuse();
 *   ownRosterId(team);                            // the one team to link to
 */

import { cache } from "react";
import { pickOwnRoster, rosterOwnedBy } from "@/lib/league-viewer";
import { loadSleeperHandleForUser, resolveSleeperViewer } from "@/lib/sleeper-handle/resolve";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export type OwnTeam =
  /** `rosterIds` is every Sleeper roster id this account runs here, main team first. Empty when none. */
  | { status: "known"; rosterIds: readonly number[] }
  /**
   * No Sleeper account is saved or it cannot be used, or a read failed: ours, or
   * Sleeper's answer about a saved account that has no id yet.
   */
  | { status: "unknown"; reason: "no-account" | "failed" };

/** The signed-in account's own team in one league. Never throws. */
export const loadOwnTeam = cache(async (leagueRowId: string): Promise<OwnTeam> => {
  try {
    // No username is passed, so this is the saved account or nothing.
    let failed = false;
    const saved = await resolveSleeperViewer(await createClient(), undefined, {
      onReadFailed: () => void (failed = true),
    });
    // The reads that failed are logged where they happen.
    if (failed && !saved?.sleeperUserId) return { status: "unknown", reason: "failed" };
    return await teamOf(saved?.sleeperUserId, leagueRowId);
  } catch (err) {
    return readFailed(err);
  }
});

/**
 * The same answer for one account by id, with no session and no Sleeper call.
 * For a picture link the server signed for that account. Never throws.
 */
export async function loadOwnTeamForUser(userId: string, leagueRowId: string): Promise<OwnTeam> {
  try {
    let failed = false;
    const saved = await loadSleeperHandleForUser(createAdminClient(), userId, {
      onReadFailed: () => void (failed = true),
    });
    if (failed) return { status: "unknown", reason: "failed" };
    return await teamOf(saved?.sleeperUserId, leagueRowId);
  } catch (err) {
    return readFailed(err);
  }
}

function readFailed(err: unknown): OwnTeam {
  console.error("[membership] own team read failed", err instanceof Error ? err.message : err);
  return { status: "unknown", reason: "failed" };
}

async function teamOf(sleeperUserId: string | null | undefined, leagueRowId: string): Promise<OwnTeam> {
  if (!sleeperUserId) return { status: "unknown", reason: "no-account" };

  const { data, error } = await createAdminClient()
    .from("rosters")
    .select("sleeper_roster_id, owner_user_id, co_owners")
    .eq("league_id", leagueRowId);
  if (error) throw new Error(error.message);

  const main = pickOwnRoster(data, sleeperUserId)?.sleeper_roster_id;
  if (main === undefined) return { status: "known", rosterIds: [] };
  const others = data
    .filter((r) => r.sleeper_roster_id !== main && rosterOwnedBy(r, sleeperUserId))
    .map((r) => r.sleeper_roster_id);
  return { status: "known", rosterIds: [main, ...others] };
}

/** Is this roster the account's own team? False whenever that is not known. */
export function ownsRoster(team: OwnTeam, sleeperRosterId: number): boolean {
  return team.status === "known" && team.rosterIds.includes(sleeperRosterId);
}

/** The account's main team in the league, or null when it has none or it is not known. */
export function ownRosterId(team: OwnTeam): number | null {
  return team.status === "known" ? (team.rosterIds[0] ?? null) : null;
}
