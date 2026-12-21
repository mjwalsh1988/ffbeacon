import { createClient } from "@/lib/supabase/server";
import { isSignedIn } from "@/lib/sleeper-handle/resolve";
import { showGuestHomeFormAfterCheck } from "@/lib/cockpit/guest-home";
import { GuestHomeForm } from "@/components/cockpit/guest-home-form";

/**
 * The guest form for a reader whose request carries an auth cookie (CK-T131).
 *
 * The cookie is only a hint, so this asks the session: a reader who is in
 * fact signed out (a stale cookie) gets the form, a signed-in reader gets
 * nothing, and so does a check that could not be made.
 *
 * Async, so the home page mounts it inside Suspense and the hero does not
 * wait on the session read. isSignedIn makes no Sleeper request.
 */
export async function GuestHomeFormAfterCheck() {
  let signedIn: boolean | null = null;
  try {
    signedIn = await isSignedIn(await createClient());
  } catch {
    signedIn = null;
  }
  return showGuestHomeFormAfterCheck(signedIn) ? <GuestHomeForm /> : null;
}
