import { getNavViewer } from "@/lib/nav-viewer";
import { showGuestHomeFormAfterCheck } from "@/lib/cockpit/guest-home";
import { GuestHomeForm } from "@/components/cockpit/guest-home-form";

/**
 * The guest form for a reader whose request carries an auth cookie (CK-T131).
 *
 * The cookie is only a hint, so this asks the session: a reader who is in
 * fact signed out (a stale cookie) gets the form and a signed-in reader gets
 * nothing.
 *
 * The answer is getNavViewer, the one validated session read the header
 * already makes in this request, so this adds no round trip of its own. A
 * read that failed there reports signed out, which shows the form. That is
 * the safe side: the form is a plain link to a public page and shows nothing
 * of a member's.
 *
 * Async, so the home page mounts it inside Suspense and the hero does not
 * wait on the session read. Nothing here makes a Sleeper request.
 */
export async function GuestHomeFormAfterCheck() {
  const { isAuthenticated } = await getNavViewer();
  return showGuestHomeFormAfterCheck(isAuthenticated) ? (
    <GuestHomeForm />
  ) : null;
}
