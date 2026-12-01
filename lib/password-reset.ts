/**
 * Shared facts of the forgot password flow.
 *
 * HOW A RESET TRAVELS
 *   1. The sign-in form asks for a reset (app/login/password-reset-actions.ts).
 *      Supabase emails a link built by our template:
 *      /auth/reset?token_hash=... (scripts/build-auth-email-templates.ts).
 *   2. /auth/reset (a route, no page) moves the token out of the address and
 *      into an httpOnly cookie, then sends the browser to /reset-password. It
 *      does NOT use the token. Mail scanners open links before people do, and
 *      a token that is spent on a GET is spent by the scanner.
 *   3. /reset-password shows the new password form. Submitting it is what
 *      spends the token (app/reset-password/actions.ts): Supabase checks it,
 *      signs the reader in, and the password is saved in the same request.
 *
 * WHY A COOKIE AND NOT THE ADDRESS
 *   A token in the page's address is read by analytics, kept in history and
 *   sent on as a referrer. In an httpOnly cookie scoped to the one path, page
 *   script never sees it.
 *
 * WHY NOT /auth/callback
 *   That route trades a code that only works in the browser that asked for
 *   it. People ask for a reset on one device and open the email on another,
 *   so this flow uses a token that works anywhere, once.
 */

/** Holds the emailed token between the link and the form. Path-scoped. */
export const RESET_TOKEN_COOKIE = "ffb_reset_token";

/**
 * Set once the token has been spent, naming the account it was for. If saving
 * the password then fails (Supabase turns down a breached password, say), the
 * reader can try another without a new email: the token is gone, and this
 * says the session that is now in place came from it.
 */
export const RESET_VERIFIED_COOKIE = "ffb_reset_verified";

/** Both cookies are sent only to the reset page and its server action. */
export const RESET_COOKIE_PATH = "/reset-password";

/** As long as the emailed link itself lives (Supabase: 3600 seconds). */
export const RESET_TOKEN_COOKIE_MAX_AGE_SECONDS = 3600;

/** Time to pick another password after the token is spent. */
export const RESET_VERIFIED_COOKIE_MAX_AGE_SECONDS = 900;

/**
 * What a token may look like. Supabase's is 56 hex characters today; this is
 * looser so a change of length there does not break resets, and tight enough
 * that nothing but a token is ever put in the cookie.
 */
export const RESET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,128}$/;

/** The one sentence for a link that cannot be used, whatever the reason. */
export const RESET_LINK_EXPIRED_MESSAGE =
  "This reset link has expired or was already used. Ask for a new one from the sign-in page.";
