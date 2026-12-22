"use server";

import { createAdminClient, createClient } from "@/lib/supabase/server";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { isSleeperLeagueId, loadCurrentLeagueId } from "@/lib/cockpit/current-league";
import { rosterOwnedBy } from "@/lib/league-viewer";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { loadSavedSleeperHandle } from "@/lib/sleeper-handle/resolve";
import { loadSiteLayout } from "@/lib/site-layout/settings";

/**
 * Remember the league a signed-in member just opened (cockpit spec, D7).
 *
 * The one writer of `user_preferences.current_sleeper_league_id`. The session
 * role holds no write grant on that column (migration 0388), so the write goes
 * through the service role, and only after everything below has been
 * established on the server from the reader's own session. Nothing in the
 * request is trusted beyond the league id, and that is only a key to look up.
 *
 * Order: validate the id shape, stop when the member home switch is off, read
 * the session, stop when the value is
 * already stored, claim a rate limit slot, confirm the reader has a saved and
 * verified Sleeper account and that one of the league's STORED rosters is
 * theirs, then write. No Sleeper request is made: a league we hold no rosters
 * for is simply not remembered.
 *
 * It never throws to the page and it tells the caller nothing. The component
 * that calls it renders nothing either way, and an answer here would only say
 * whether an account sits in a league.
 */

const REMEMBER_BUCKET = "current_league_remember";
const REMEMBER_MAX_PER_WINDOW = 30;
const REMEMBER_WINDOW_SECONDS = 60;

export async function rememberCurrentLeague(sleeperLeagueId: string): Promise<void> {
  try {
    // 1. Shape. Digits only, the same rule as the column's CHECK.
    if (!isSleeperLeagueId(sleeperLeagueId)) return;

    // 1b. The member home switch. With it off nothing in the cockpit is live,
    //     so the action does nothing however it is called. A cached read.
    if (!(await loadSiteLayout()).cockpit.memberHome) return;

    // 2. Session. A signed-out reader has no current league (owner decision 3).
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    if (await suspendedRefusal()) return;

    // 3. Unchanged: nothing to do, and nothing spent.
    if ((await loadCurrentLeagueId(supabase)) === sleeperLeagueId) return;

    // 4. Rate limit, before the ownership reads and the write.
    const claimed = await claimRateLimitSlot({
      bucket: REMEMBER_BUCKET,
      max: REMEMBER_MAX_PER_WINDOW,
      windowSeconds: REMEMBER_WINDOW_SECONDS,
    });
    if (!claimed) return;

    // 5. Ownership, re-derived here. The saved handle must carry the Sleeper
    //    user id that saveSleeperHandle verified; a display name is not proof.
    const handle = await loadSavedSleeperHandle(supabase);
    const sleeperUserId = handle?.sleeperUserId ?? null;
    if (!sleeperUserId) return;

    const { data: league, error: leagueError } = await supabase
      .from("leagues")
      .select("id")
      .eq("sleeper_league_id", sleeperLeagueId)
      .maybeSingle();
    if (leagueError || !league) return;

    // One league's rosters: a few dozen rows at most, so no paging.
    const { data: rosters, error: rostersError } = await supabase
      .from("rosters")
      .select("owner_user_id, co_owners")
      .eq("league_id", league.id);
    if (rostersError) return;
    if (!(rosters ?? []).some((roster) => rosterOwnedBy(roster, sleeperUserId))) return;

    // 6. Write. An update, never an upsert: a member with a saved handle has a
    //    row, and this must not be able to create one.
    const admin = createAdminClient();
    const { error } = await admin
      .from("user_preferences")
      .update({
        current_sleeper_league_id: sleeperLeagueId,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id);
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error("[current-league] remember failed", err);
  }
}
