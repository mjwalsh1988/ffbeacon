import { NextResponse, type NextRequest } from "next/server";
import { completeSignIn } from "@/lib/auth/after-sign-in";
import {
  connectReturnCodeFor,
  type ConnectReturnCode,
} from "@/lib/auth/account-error-messages";
import { loginErrorCodeFor, loginReturnCodeFor } from "@/lib/auth/login-errors";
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

  // A way back that did not sign anyone in. The linking cookie says this was a
  // member connecting an account; a signed-out reader can still hold a stale
  // one, so the session decides. The cookie is cleared either way: left in place
  // it would mark the next real sign-in as account linking.
  const refuse = async (loginCode: string, connectCode: ConnectReturnCode) => {
    let target = `/login?error=${loginCode}`;
    if (cookieReturn) {
      const { data } = await (await createClient()).auth.getUser();
      if (data.user) target = `/my-beacon/account?connect_error=${connectCode}`;
    }
    const refused = NextResponse.redirect(`${origin}${target}`);
    if (cookieReturn) {
      refused.cookies.set("ff_oauth_return", "", { path: "/", maxAge: 0 });
    }
    return refused;
  };

  // A link from an email address change (app/my-beacon/account/actions.ts).
  // The first of the two comes back with a message and no code. The second has
  // a code, and the address has already changed by then, so a browser that
  // cannot exchange it still reports the change.
  if (searchParams.get("flow") === "email_change") {
    const supabase = await createClient();
    const refusedByProvider = searchParams.get("error");
    const confirmed = !refusedByProvider && Boolean(code || searchParams.get("message"));
    if (code) await supabase.auth.exchangeCodeForSession(code);
    const { data } = await supabase.auth.getUser();
    const state = !confirmed ? "failed" : code ? "done" : "pending";
    let target = `/my-beacon/account?email_change=${state}`;
    if (!data.user) {
      // Never the sign-in link sentences: /login cannot send this link again.
      target = `/login?error=email_change_${state}`;
    }
    return NextResponse.redirect(`${origin}${target}`);
  }

  if (!code) {
    // Canceling at Google or Discord, or a refusal there, comes back with
    // `error` and no code.
    const providerError = searchParams.get("error");
    const errorCode = searchParams.get("error_code");
    if (!providerError) return refuse("missing_code", "failed");
    return refuse(
      loginReturnCodeFor(providerError, errorCode),
      connectReturnCodeFor(providerError, errorCode),
    );
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    // A code from a fixed set, never the provider's message: /login renders
    // only the sentence it has for a known code (lib/auth/login-errors.ts).
    return refuse(loginErrorCodeFor(error), "failed");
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
