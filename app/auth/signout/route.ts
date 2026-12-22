import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAuthTokenCookieName, supabaseAuthCookiePrefix } from "@/lib/supabase/auth-cookie";
import { signOutLanding } from "@/lib/auth/sign-out-landing";
import { isSameOrigin } from "@/lib/http-origin";
import { normalizeHandle, validateHandleFormat } from "@/lib/signal";
import { isReservedRouteSegment } from "@/lib/signal/reserved-routes";
import { isProfileLive, loadProfileBundle } from "@/lib/signal-profile";

/**
 * POST /auth/signout
 *
 * Same-origin guard (FFB-SEC-013): the sign-out buttons submit a same-origin form,
 * which carries an Origin header a cross-site page cannot forge. A cross-site request
 * is rejected without touching the session, so a hostile page can no longer silently
 * sign a visitor out.
 *
 * The reader goes back to the page they signed out from when it is public, and to
 * the home page otherwise (lib/auth/sign-out-landing.ts). A Signal profile that
 * is not live is shown to its owner only, so it counts as not public. The
 * destination is always a path on this origin.
 */
export async function POST(request: NextRequest) {
  const { origin } = new URL(request.url);

  if (!isSameOrigin(request) && !isOpaqueSameOriginPost(request)) {
    // A person who submitted a form gets a page, not raw JSON.
    if (request.headers.get("accept")?.includes("text/html")) {
      return redirectTo(`${origin}/`);
    }
    return NextResponse.json({ error: "Invalid request" }, { status: 403 });
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  if (error) console.error("Sign out failed:", error.code ?? error.status ?? error.name);

  const landing = await publicLanding(
    signOutLanding(request.headers.get("referer"), origin),
    origin,
  );
  const response = redirectTo(`${origin}${landing}`);
  // A failed sign out keeps the cookies. They are expired here and not through a
  // second signOut call, which can spend about 30 seconds retrying a refresh.
  if (error) expireAuthCookies(request, response);
  return response;
}

/**
 * A page with a no-referrer policy (/reset-password) posts its form with
 * "Origin: null" and no Referer. The browser still says where the post came
 * from in Sec-Fetch-Site, which a page cannot set. A real Origin that does not
 * match is never overridden.
 */
function isOpaqueSameOriginPost(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  return (
    (origin === null || origin === "null") &&
    request.headers.get("sec-fetch-site") === "same-origin"
  );
}

/**
 * Sends a /{handle} landing home unless the profile is live, so its owner does
 * not sign out onto a 404. Which paths are handles follows app/[handle]/page.tsx.
 */
async function publicLanding(landing: string, origin: string): Promise<string> {
  const segments = new URL(landing, origin).pathname.split("/").filter(Boolean);
  if (segments.length !== 1) return landing;
  try {
    const handle = normalizeHandle(decodeURIComponent(segments[0]!));
    if (validateHandleFormat(handle) !== null || isReservedRouteSegment(handle)) return landing;
    const { signal } = await loadProfileBundle(handle);
    return isProfileLive(signal) ? landing : "/";
  } catch (error) {
    console.error("Sign out profile check failed:", error instanceof Error ? error.name : "error");
    return "/";
  }
}

function redirectTo(url: string): NextResponse {
  const response = NextResponse.redirect(url, { status: 303 });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function expireAuthCookies(request: NextRequest, response: NextResponse): void {
  const prefix = supabaseAuthCookiePrefix();
  if (!prefix) return;
  for (const { name } of request.cookies.getAll()) {
    if (isAuthTokenCookieName(name, prefix)) {
      response.cookies.set(name, "", { path: "/", maxAge: 0 });
    }
  }
}
