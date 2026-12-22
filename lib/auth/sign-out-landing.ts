/**
 * Where a reader lands after signing out: the page they were on, unless that
 * page needs an account, in which case the home page.
 *
 * The page is read from the Referer header of the sign-out form post. It is
 * caller-supplied input headed for a Location header, so only a same-origin
 * address is used, and the path goes through safeRedirectPath. Anything this
 * module cannot vouch for becomes the home page.
 *
 * Pure: no request, no database.
 */
import { LOCKED_LEAGUE_ROUTES } from "@/lib/league-locked-pages";
import { safeRedirectPath } from "@/lib/safe-redirect";

const HOME = "/";

/** Everything at and under these top-level segments needs an account. */
const LOCKED_ROOTS: readonly string[] = [
  "my-beacon",
  "admin",
  "login",
  "auth",
  "api",
  "reset-password",
];

/** `pathname` is decoded and lower-cased before it gets here. */
function isAccountLocked(pathname: string): boolean {
  const [first, second, third] = pathname.split("/").filter(Boolean);
  if (first === undefined) return false;
  if (LOCKED_ROOTS.includes(first)) return true;
  if (third === undefined) return false;
  if (first === "brief") return second === "preview";
  if (first === "tools") {
    // The Manager Pulse index is public; a handle's report is not.
    if (second === "manager-pulse") return true;
    return second === "trade-calculator" && third === "review";
  }
  if (first === "leagues") {
    return third === "review" || LOCKED_LEAGUE_ROUTES.includes(third);
  }
  return false;
}

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

export function signOutLanding(referer: string | null, selfOrigin: string): string {
  // Checked before parsing: the URL parser silently drops tabs and newlines.
  if (!referer || hasControlChars(referer)) return HOME;
  try {
    const from = new URL(referer);
    if (from.origin !== selfOrigin) return HOME;

    const safe = safeRedirectPath(`${from.pathname}${from.search}`, HOME);
    const target = new URL(safe, selfOrigin);
    // No page of ours has an encoded slash or backslash in its path.
    if (/%(2f|5c)/i.test(target.pathname)) return HOME;
    if (isAccountLocked(decodeURIComponent(target.pathname).toLowerCase())) return HOME;

    // The middleware sends any address with a code param to /auth/callback,
    // which would end on a login error. Rewrite the query only when there is
    // one, so every other address comes back exactly as it was.
    if (target.searchParams.has("code")) target.searchParams.delete("code");
    return `${target.pathname}${target.search}`;
  } catch {
    return HOME;
  }
}
