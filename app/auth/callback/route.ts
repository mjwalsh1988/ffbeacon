import { NextResponse, type NextRequest } from "next/server";
import { completeSignIn } from "@/lib/auth/after-sign-in";
import { loginErrorCodeFor } from "@/lib/auth/login-errors";
import { createClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { SIGNUP_SIGNALS_COOKIE } from "@/app/login/signup-signals";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // Resolution order for the post-auth landing path:
  //   1. `?next=` URL param (login flow, signInWithOAuth threads this
  //      through reliably)
  //   2. `ff_oauth_return` cookie (link flow, set by identity-manager
  //      before linkIdentity, because that endpoint doesn't always
  //      preserve redirectTo query strings)
  //   3. "/" (default landing for password / magic-link confirmations)
  const nextParam = searchParams.get("next");
  const cookieReturn = request.cookies.get("ff_oauth_return")?.value ?? null;
  const decodedCookieReturn = cookieReturn
    ? safeDecode(cookieReturn)
    : null;
  const candidate = nextParam ?? decodedCookieReturn ?? "/";

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    // A code from a fixed set, never the provider's message: /login renders
    // only the sentence it has for a known code (lib/auth/login-errors.ts).
    return NextResponse.redirect(`${origin}/login?error=${loginErrorCodeFor(error)}`);
  }

  // The same validation /login applies, from the one shared helper, so the
  // two can never disagree about what a same-origin path is.
  const redirectPath = safeRedirectPath(candidate, "/");
  const response = NextResponse.redirect(`${origin}${redirectPath}`);

  // Consume the one-shot return cookie so it doesn't influence later
  // unrelated callbacks (e.g. a subsequent password reset flow).
  if (cookieReturn) {
    response.cookies.set("ff_oauth_return", "", { path: "/", maxAge: 0 });
  }

  await completeSignIn({
    supabase,
    requestHeaders: request.headers,
    signupSignalsCookie: request.cookies.get(SIGNUP_SIGNALS_COOKIE)?.value,
    isLinking: Boolean(cookieReturn),
    setCookie: (name, value, options) => {
      response.cookies.set(name, value, options);
    },
  });

  return response;
}

/**
 * Defensive decode for the return-path cookie. A malformed value (e.g.
 * a stale entry from a previous deploy) should never throw and crash the
 * auth callback, it just falls through to the default landing.
 */
function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}
