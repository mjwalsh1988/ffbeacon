/**
 * Who the login service says the caller is, for the games, where a signed-out
 * caller plays as a guest. A failed check is kept apart from "signed out":
 * treating it as signed out would save a signed-in player's round or vote to a
 * guest id, where it never reaches their totals.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export type SessionCheck =
  | { state: "user"; userId: string }
  | { state: "guest" }
  /** The login service could not answer. Never play on as a guest. */
  | { state: "unchecked" };

export const SESSION_UNCHECKED_MESSAGE =
  "We could not check your sign-in. Try again in a moment. If it keeps happening, sign in again.";

/**
 * True when the service answered and refused the session (signed out elsewhere,
 * a deleted account, no session at all). That caller may play as a guest. A
 * network failure, a 5xx, a timeout or a rate limit is not an answer.
 */
function isRefusal(error: { name?: string; status?: number }): boolean {
  if (error.name === "AuthSessionMissingError") return true;
  const { status } = error;
  return typeof status === "number" && status >= 400 && status < 500 && status !== 408 && status !== 429;
}

export async function checkSession(supabase: Pick<SupabaseClient, "auth">): Promise<SessionCheck> {
  try {
    const { data, error } = await supabase.auth.getUser();
    if (data.user) return { state: "user", userId: data.user.id };
    if (!error || isRefusal(error)) return { state: "guest" };
    console.error("[session-check] the login service did not answer", error.message);
  } catch (err) {
    console.error("[session-check] the login service did not answer", err);
  }
  return { state: "unchecked" };
}
