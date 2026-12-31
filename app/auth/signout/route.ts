import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAuthTokenCookieName, supabaseAuthCookiePrefix } from "@/lib/supabase/auth-cookie";
import { signOutLanding } from "@/lib/auth/sign-out-landing";
import { isSameOrigin } from "@/lib/http-origin";

/**
 * POST /auth/signout
 *
 * Same-origin guard (FFB-SEC-013): the sign-out buttons submit a same-origin form,
 * which carries an Origin header a cross-site page cannot forge. A cross-site request
 * is rejected without touching the session, so a hostile page can no longer silently
 * sign a visitor out.
 *
 * The reader goes back to the page they signed out from when it is public, and to
 * the home page otherwise (lib/auth/sign-out-landing.ts). The destination is
 * always a path on this origin.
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
  // This device only. The library's default ends every session on the account,
  // and the account page has its own button for the other devices.
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) console.error("Sign out failed:", error.code ?? error.status ?? error.name);

  const landing = signOutLanding(request.headers.get("referer"), origin);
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
