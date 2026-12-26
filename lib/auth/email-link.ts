/**
 * Shared facts of the emailed sign-in and confirm-your-email links.
 *
 * HOW A LINK TRAVELS
 *   1. The sign-in form asks Supabase for a link (app/login/login-form.tsx),
 *      naming /auth/callback?next=... as the place to come back to. Supabase
 *      emails a link built by our template:
 *      /auth/callback/email?token_hash=...&type=email&redirect_to=...
 *      (scripts/build-auth-email-templates.ts).
 *   2. /auth/callback/email (a route, no page) moves the token and the return
 *      path out of the address into httpOnly cookies, then sends the browser to
 *      /auth/callback/confirm. It does NOT use the token, so a mail scanner
 *      that opens the link costs nothing.
 *   3. /auth/callback/confirm shows one button. Pressing it spends the token
 *      (app/login/email-link-actions.ts), signs the reader in and names the
 *      account before they go on.
 *
 * This is the reset password flow (lib/password-reset.ts) for sign-in, and for
 * the same reason: the token works in any browser, once. The pages sit under
 * /auth/callback because the sign-up signals cookie is sent only there.
 *
 * Links emailed before this still use the code flow through /auth/callback.
 *
 * Pure and client-safe.
 */

import { RESET_TOKEN_PATTERN } from "@/lib/password-reset";
import { safeRedirectPath } from "@/lib/safe-redirect";

export const EMAIL_LINK_ENTRY_PATH = "/auth/callback/email";
export const EMAIL_LINK_PAGE_PATH = "/auth/callback/confirm";

/** Holds "<type>.<token>" between the link and the button. Path-scoped. */
export const EMAIL_LINK_COOKIE = "ffb_email_link";
/** Where to go afterward. Absent when the link named nowhere usable. */
export const EMAIL_LINK_NEXT_COOKIE = "ffb_email_link_next";
/** As long as the emailed link itself lives (Supabase: 3600 seconds). */
export const EMAIL_LINK_COOKIE_MAX_AGE_SECONDS = 3600;

/** Where a link that names nowhere goes. The sign-in form's own default. */
export const EMAIL_LINK_DEFAULT_NEXT = "/my-beacon";

/** Sign-in link types only. A reset, invite or address change is not one. */
const EMAIL_LINK_TYPES = ["email", "magiclink", "signup"] as const;
export type EmailLinkType = (typeof EMAIL_LINK_TYPES)[number];

export const EMAIL_LINK_EXPIRED_MESSAGE =
  "This link has expired or was already used. You can ask for a new one on the sign-in page.";
/** This browser holds no link. The emailed one may well still work. */
export const EMAIL_LINK_MISSING_MESSAGE =
  "There is no sign-in link waiting in this browser. That can happen when the link was opened in a different browser or app. Open the link in your email again in the browser you want to use, or ask for a new one on the sign-in page.";
export const EMAIL_LINK_RATE_LIMITED_MESSAGE =
  "We cannot sign you in right now. Wait a few minutes and try again.";
export const EMAIL_LINK_UNREACHABLE_MESSAGE =
  "We could not check your sign-in link just now. Please try again in a moment.";

/** The cookie value for a link's token and type, or null when either is bad. */
export function encodeEmailLink(token: unknown, type: unknown): string | null {
  if (typeof token !== "string" || !RESET_TOKEN_PATTERN.test(token)) return null;
  const known = EMAIL_LINK_TYPES.find((t) => t === type);
  return known ? `${known}.${token}` : null;
}

export function decodeEmailLink(
  value: string | null | undefined,
): { type: EmailLinkType; token: string } | null {
  const [type, token, ...rest] = String(value ?? "").split(".");
  if (rest.length > 0 || encodeEmailLink(token, type) === null) return null;
  return { type: type as EmailLinkType, token };
}

/**
 * The return path inside a link's `redirect_to`, which is the whole
 * /auth/callback?next=... address the sign-in form asked for. Null when there
 * is none that stays on this site.
 *
 * `redirect_to` is LAST in the link and is read from the raw query. The email's
 * button carries it percent-encoded; the plain address printed under the button
 * does not, and reading that one as an ordinary parameter would decode the
 * return path twice.
 */
export function emailLinkNext(search: string): string | null {
  const marker = "redirect_to=";
  const at = search.indexOf(marker);
  if (at === -1) return null;
  let target = search.slice(at + marker.length);
  try {
    if (!target.includes("://")) target = decodeURIComponent(target.split("&")[0]);
    const next = new URL(target).searchParams.get("next");
    return safeRedirectPath(next, "") || null;
  } catch {
    return null;
  }
}

/**
 * True when Supabase itself answered and turned an emailed token down. A
 * failure to reach it, or being told to slow down, leaves the token unspent.
 */
export function isTokenRefusal(error: { status?: number } | null): boolean {
  const status = error?.status;
  return typeof status === "number" && status >= 400 && status < 500 && status !== 429;
}
