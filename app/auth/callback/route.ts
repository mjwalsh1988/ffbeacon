import { NextResponse, after, type NextRequest } from "next/server";
import { loginMethodOf, recordSignIn } from "@/lib/account-tracking/record";
import { captureRequestSignals } from "@/lib/account-tracking/signals";
import { createClient } from "@/lib/supabase/server";
import {
  SOURCE_COOKIE,
  FORMAT_COOKIE,
  PREFERENCE_COOKIE_OPTIONS,
  VALID_PREFERENCE_SLUG as VALID_SLUG,
} from "@/lib/preferences";
import { AUTH_EVENT_COOKIE, isGoogleAnalyticsEnabled } from "@/lib/analytics";
import { loginErrorCodeFor } from "@/lib/auth/login-errors";
import { safeRedirectPath } from "@/lib/safe-redirect";
import {
  SIGNUP_SIGNALS_COOKIE,
  SIGNUP_SIGNALS_COOKIE_PATH,
  decodeSignupSignals,
  signupSignalsAreFor,
} from "@/app/login/signup-signals";

/**
 * An account created, or first confirmed by email, within this window of the
 * callback is reported as a sign-up rather than a sign-in. An hour covers a
 * confirmation that is a moment old by the time this runs, and no real
 * returning user signs up and signs back in inside the same hour often enough
 * to matter.
 */
const NEW_ACCOUNT_WINDOW_MS = 60 * 60 * 1000;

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

  // The sign-up form's two signals (app/login/signup-signals.ts). Read once
  // and cleared, whoever just signed in.
  const signupSignalsCookie = request.cookies.get(SIGNUP_SIGNALS_COOKIE)?.value;
  const signupSignals = decodeSignupSignals(signupSignalsCookie);
  if (signupSignalsCookie !== undefined) {
    response.cookies.set(SIGNUP_SIGNALS_COOKIE, "", {
      path: SIGNUP_SIGNALS_COOKIE_PATH,
      maxAge: 0,
    });
  }

  // Sync saved preferences from DB into cookies so the next server render
  // already reflects this user's settings (cross-device login experience).
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    // Write the sign-in down for the admin accounts page, and on the first
    // sight of an account store this request's signals with it
    // (lib/account-tracking/record.ts). Scheduled with after(), so it runs
    // once the redirect has gone out, and it never throws: a sign-in must not
    // wait on this or fail because of it. Skipped for the account-linking
    // flow (the return cookie), which is not a sign-in.
    if (user && !cookieReturn) {
      try {
        const requestHeaders = new Headers(request.headers);
        const method = loginMethodOf(user);
        const { id: userId, email } = user;
        after(async () => {
          // What the sign-up form left for this account, if anything. Offered
          // only to the account the cookie names, by id for a password
          // sign-up or by the email key for an email link; the database
          // function fills empty fields of an account whose sign-up is still
          // happening, and nothing else.
          const reported = (await signupSignalsAreFor(signupSignals, { id: userId, email }))
            ? signupSignals
            : null;
          const signals = await captureRequestSignals(requestHeaders);
          await recordSignIn({
            userId,
            email,
            method,
            signals,
            trapFilled: reported ? reported.trapFilled : null,
            secondsToSubmit: reported ? reported.secondsToSubmit : null,
          });
        });
      } catch {
        // Tracking is best-effort; sign-in succeeds regardless.
      }
    }

    // Tell the next page what just happened, for Google Analytics. See
    // components/analytics-events.tsx. Skipped for the account-linking flow
    // (the return cookie), which is not a sign-in at all. The value names the
    // event and the provider and nothing else.
    if (user && !cookieReturn && isGoogleAnalyticsEnabled()) {
      const createdAt = Date.parse(user.created_at);
      // An email link makes the account when the link is asked for, so a link
      // followed late is new by its first confirmation and not by its age.
      // The database draws the same line (migration 0384).
      const confirmedAt = Date.parse(user.email_confirmed_at ?? "");
      const sinceCreated = Number.isFinite(createdAt) ? Date.now() - createdAt : Infinity;
      const sinceConfirmed = Number.isFinite(confirmedAt) ? Date.now() - confirmedAt : Infinity;
      const isNew =
        sinceCreated < NEW_ACCOUNT_WINDOW_MS || sinceConfirmed < NEW_ACCOUNT_WINDOW_MS;
      const provider = String(user.app_metadata?.provider ?? "email")
        .toLowerCase()
        .replace(/[^a-z_]/g, "")
        .slice(0, 32);
      response.cookies.set(
        AUTH_EVENT_COOKIE,
        `${isNew ? "sign_up" : "login"}.${provider || "email"}`,
        {
          path: "/",
          maxAge: 300,
          sameSite: "lax",
          secure: true,
          httpOnly: false,
        },
      );
    }

    if (user) {
      const { data: prefs } = await supabase
        .from("user_preferences")
        .select("default_source_slug, default_format_config_id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (
        prefs?.default_source_slug &&
        VALID_SLUG.test(prefs.default_source_slug)
      ) {
        response.cookies.set(
          SOURCE_COOKIE,
          prefs.default_source_slug,
          PREFERENCE_COOKIE_OPTIONS,
        );
      }
      if (prefs?.default_format_config_id) {
        const { data: format } = await supabase
          .from("format_configs")
          .select("slug")
          .eq("id", prefs.default_format_config_id)
          .maybeSingle();
        if (format?.slug && VALID_SLUG.test(format.slug)) {
          response.cookies.set(FORMAT_COOKIE, format.slug, PREFERENCE_COOKIE_OPTIONS);
        }
      }
    }
  } catch {
    // Cookie sync is best-effort; sign-in succeeds regardless.
  }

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
