/**
 * Who gets the guest form on the home page, and when (CK-T131).
 *
 * The Supabase auth cookie is a hint and nothing more: it can be stale or
 * forged. So it never decides what a reader sees. It only decides whether the
 * home page can answer straight away or has to ask first.
 *
 * - No cookie: the reader is signed out. The form renders with the page, with
 *   no added read. This is what every crawler gets.
 * - A cookie: the page checks the session (inside Suspense, so the page shell
 *   does not wait), and then `showGuestHomeFormAfterCheck` decides.
 */
export type GuestHomeFormTiming = "with-page" | "after-session-check";

export function guestHomeFormTiming(
  hasAuthCookie: boolean,
): GuestHomeFormTiming {
  return hasAuthCookie ? "after-session-check" : "with-page";
}

/**
 * After the session check: a reader who is in fact signed out gets the form,
 * a signed-in reader gets nothing. `null` is a check that could not be made,
 * and it gets nothing too: a signed-in member is never shown the guest form
 * on a guess.
 */
export function showGuestHomeFormAfterCheck(signedIn: boolean | null): boolean {
  return signedIn === false;
}
