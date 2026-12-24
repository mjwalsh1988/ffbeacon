"use server";

import { createClient } from "@/lib/supabase/server";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { currentNflSeason, getSleeperLeaguesOrNull } from "@/lib/sleeper";
import { clearMemberLeagueList } from "@/lib/sleeper-leagues/cached-league-list";
import { ensureSleeperUserId, loadSavedSleeperHandle } from "@/lib/sleeper-handle/resolve";
import { ACCOUNT_UNREAD_RETRY } from "@/lib/sleeper-handle/types";

const NO_ANSWER = "Sleeper did not answer. Your list was not refreshed.";

export type RefreshLeagueListResult = { ok: true } | { ok: false; error: string };

/**
 * Replaces the signed-in reader's stored league list with a fresh one. Whose list it is comes from their own saved account. It takes
 * no argument, so nothing from the browser can name another one.
 *
 * Sleeper is asked before the clear. If it does not answer, the list on screen
 * stays: clearing first would swap a good list for an error message. The answer
 * goes to the clear, so the render that follows does not ask a second time.
 */
export async function refreshMyLeagueList(): Promise<RefreshLeagueListResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in to refresh your leagues." };

  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };

  if (
    !(await claimRateLimitSlot({ bucket: "league_list_refresh", max: 4, windowSeconds: 60 }))
  ) {
    return {
      ok: false,
      error: "You have refreshed a few times already. Wait a minute, then try again.",
    };
  }

  let unread = false;
  const saved = await loadSavedSleeperHandle(supabase, {
    onReadFailed: () => void (unread = true),
  });
  if (unread) return { ok: false, error: ACCOUNT_UNREAD_RETRY };
  if (!saved) {
    return { ok: false, error: "Save your Sleeper username first, then refresh your leagues." };
  }

  // An account saved before migration 0268 has no Sleeper id yet.
  let unanswered = false;
  const handle = saved.sleeperUserId
    ? saved
    : await ensureSleeperUserId(supabase, saved, {
        onLookupFailed: () => void (unanswered = true),
      });
  if (!handle.sleeperUserId) {
    return {
      ok: false,
      error: unanswered ? NO_ANSWER : `We could not load Sleeper user "${handle.username}".`,
    };
  }

  const season = currentNflSeason();
  const answer = await getSleeperLeaguesOrNull(handle.sleeperUserId, season);
  if (answer === null) return { ok: false, error: NO_ANSWER };

  try {
    clearMemberLeagueList(handle.sleeperUserId, { season, answer });
  } catch (err) {
    console.error("[league-list] clear failed", err);
    return { ok: false, error: "We could not refresh your league list. Try again in a moment." };
  }
  return { ok: true };
}
