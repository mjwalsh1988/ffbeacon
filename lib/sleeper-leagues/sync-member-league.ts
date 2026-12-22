import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/server";
import { resolveRateLimitActorKey } from "@/lib/rate-limit-actor";
import { syncLeagueOnDemand } from "@/lib/league-on-demand-sync";
import { pickOwnRoster } from "@/lib/league-viewer";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";

/**
 * Sync one league a reader just picked in a tool's league list, then say where
 * their team is in it.
 *
 * The FAAB calculator and Who Should I Start each had this written out, step
 * for step the same: check both ids, derive the actor key, run the on-demand
 * sync, read the league's stored rosters and find the reader's. This is that
 * one sequence. Each action still names its own Request URL and log line,
 * chooses its own columns and shapes its own result from the standing returned
 * here, because those are the places the two differed.
 *
 * THE GATE IS INSIDE THE SYNC
 *   Nothing here claims a rate-limit slot. The per-visitor claim inside
 *   syncLeagueOnDemand is the gate, and it is the same slot the League Pulse
 *   list holds, so the surfaces share one sync budget. This module only derives
 *   the actor key that claim is counted against. When the key cannot be
 *   derived, nothing is synced.
 *
 * THE USER ID COMES FROM THE BROWSER
 *   It is used only to pick a roster out of rows anyone can read on the public
 *   league page, so it is shape-checked and nothing more.
 *
 * WHICH ROSTER WINS
 *   The FIRST matching row, in the order the read returns them. The league
 *   lists (lib/sleeper-leagues/list-member-leagues.ts) take the last. Both are
 *   as found.
 */

/**
 * The shape of a Sleeper league id or user id as a tool action accepts it.
 * Exported from here because the FAAB actions file is "use server" and may
 * export only async functions: it imports this one copy.
 */
export const SLEEPER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export type SyncMemberLeagueOptions = {
  /** The made-up internal URL of the Request the actor key is derived from. */
  actorRequestUrl: string;
  /** The first argument of the console.error written when no key can be derived. */
  actorKeyFailedLog: string;
  /**
   * Also read leagues.metadata and rosters.waiver_budget, which the FAAB
   * calculator turns into a remaining budget. Off, neither column is selected.
   */
  withBudget: boolean;
};

/** Where the reader stands in the league, from our own tables, after the sync. */
export type MemberLeagueStanding = {
  /** Rosters we hold for the league. Zero also when the league row is missing. */
  rosterCount: number;
  /** The reader's roster, or null when none of the held rosters is theirs. */
  mine: { sleeper_roster_id: number; waiver_budget?: number | null } | null;
  /** leagues.metadata. Read only with `withBudget`; undefined otherwise. */
  metadata: unknown;
};

export type SyncMemberLeagueResult =
  { ok: true; standing: MemberLeagueStanding } | { ok: false; error: string };

type RosterRow = {
  sleeper_roster_id: number;
  owner_user_id: string | null;
  co_owners: unknown;
  waiver_budget?: number | null;
};

export async function syncMemberLeague(
  input: { sleeperLeagueId: string; sleeperUserId: string },
  options: SyncMemberLeagueOptions,
): Promise<SyncMemberLeagueResult> {
  const sleeperLeagueId = String(input.sleeperLeagueId ?? "");
  if (!SLEEPER_ID_PATTERN.test(sleeperLeagueId)) {
    return { ok: false, error: "Invalid league id" };
  }
  const sleeperUserId = String(input.sleeperUserId ?? "");
  if (!SLEEPER_ID_PATTERN.test(sleeperUserId)) {
    return { ok: false, error: "Invalid user id" };
  }
  // Guests may sync from a tool. A suspended account may not.
  const refusal = await suspendedRefusal();
  if (refusal) return { ok: false, error: refusal };

  let actorKey: string;
  try {
    const requestHeaders = await headers();
    actorKey = await resolveRateLimitActorKey(
      new Request(options.actorRequestUrl, { headers: requestHeaders }),
    );
  } catch (err) {
    console.error(options.actorKeyFailedLog, err);
    return {
      ok: false,
      error:
        "Syncing is unavailable right now. Open the league in League Pulse instead.",
    };
  }

  const admin = createAdminClient();
  const outcome = await syncLeagueOnDemand(admin, sleeperLeagueId, actorKey);
  if (!outcome.ok) return { ok: false, error: outcome.error };

  const leagueQuery = options.withBudget
    ? admin.from("leagues").select("id, metadata")
    : admin.from("leagues").select("id");
  const { data: leagueData } = await leagueQuery
    .eq("sleeper_league_id", sleeperLeagueId)
    .maybeSingle();
  const row = leagueData as { id: string; metadata?: unknown } | null;
  if (!row) return { ok: true, standing: { rosterCount: 0, mine: null, metadata: undefined } };

  // One league, so no order and no paging, as both callers had it.
  const rosterQuery = options.withBudget
    ? admin
        .from("rosters")
        .select("sleeper_roster_id, owner_user_id, co_owners, waiver_budget")
    : admin.from("rosters").select("sleeper_roster_id, owner_user_id, co_owners");
  const { data: rosterData } = await rosterQuery.eq("league_id", row.id);
  const rosterRows = (rosterData ?? []) as RosterRow[];

  const mine = pickOwnRoster(rosterRows, sleeperUserId);

  return {
    ok: true,
    standing: { rosterCount: rosterRows.length, mine, metadata: row.metadata },
  };
}
