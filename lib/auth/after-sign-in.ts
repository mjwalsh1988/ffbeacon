/**
 * Everything that happens once a sign-in that came from outside the sign-in
 * form has put a session in place: Google, Discord and the old email links
 * (app/auth/callback/route.ts) and the token email links
 * (app/login/email-link-actions.ts). One copy, so the two cannot drift.
 *
 * Every part is best-effort. The sign-in has already succeeded, and nothing
 * here may fail it or make it wait on tracking.
 */

import { after } from "next/server";
import { loginMethodOf, recordSignIn } from "@/lib/account-tracking/record";
import { captureRequestSignals } from "@/lib/account-tracking/signals";
import { AUTH_EVENT_COOKIE, isGoogleAnalyticsEnabled } from "@/lib/analytics";
import {
  SOURCE_COOKIE,
  FORMAT_COOKIE,
  PREFERENCE_COOKIE_OPTIONS,
  VALID_PREFERENCE_SLUG as VALID_SLUG,
} from "@/lib/preferences";
import type { createClient } from "@/lib/supabase/server";
import {
  SIGNUP_SIGNALS_COOKIE,
  SIGNUP_SIGNALS_COOKIE_PATH,
  decodeSignupSignals,
  signupSignalsAreFor,
} from "@/app/login/signup-signals";

/**
 * An account created, or first confirmed by email, within this window of the
 * sign-in is reported as a sign-up rather than a sign-in. An hour covers a
 * confirmation that is a moment old by the time this runs, and no real
 * returning user signs up and signs back in inside the same hour often enough
 * to matter.
 */
const NEW_ACCOUNT_WINDOW_MS = 60 * 60 * 1000;

type CookieOptions = {
  path?: string;
  maxAge?: number;
  sameSite?: "lax" | "strict" | "none";
  secure?: boolean;
  httpOnly?: boolean;
};

export async function completeSignIn({
  supabase,
  requestHeaders,
  signupSignalsCookie,
  isLinking,
  setCookie,
}: {
  /** The client that holds the new session. */
  supabase: Awaited<ReturnType<typeof createClient>>;
  requestHeaders: Headers;
  /** The raw value of SIGNUP_SIGNALS_COOKIE, if the request carried one. */
  signupSignalsCookie: string | undefined;
  /** The account-linking flow, which is not a sign-in at all. */
  isLinking: boolean;
  setCookie: (name: string, value: string, options: CookieOptions) => void;
}): Promise<void> {
  // The sign-up form's two signals (app/login/signup-signals.ts). Read once
  // and cleared, whoever just signed in.
  const signupSignals = decodeSignupSignals(signupSignalsCookie);
  if (signupSignalsCookie !== undefined) {
    setCookie(SIGNUP_SIGNALS_COOKIE, "", {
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
    // once the answer has gone out, and it never throws: a sign-in must not
    // wait on this or fail because of it. Skipped for the account-linking
    // flow, which is not a sign-in.
    if (user && !isLinking) {
      try {
        const headers = new Headers(requestHeaders);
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
          const signals = await captureRequestSignals(headers);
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
    // components/analytics-events.tsx. Skipped for the account-linking flow,
    // which is not a sign-in at all. The value names the event and the
    // provider and nothing else.
    if (user && !isLinking && isGoogleAnalyticsEnabled()) {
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
      setCookie(AUTH_EVENT_COOKIE, `${isNew ? "sign_up" : "login"}.${provider || "email"}`, {
        path: "/",
        maxAge: 300,
        sameSite: "lax",
        secure: true,
        httpOnly: false,
      });
    }

    if (user) {
      const { data: prefs } = await supabase
        .from("user_preferences")
        .select("default_source_slug, default_format_config_id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (prefs?.default_source_slug && VALID_SLUG.test(prefs.default_source_slug)) {
        setCookie(SOURCE_COOKIE, prefs.default_source_slug, PREFERENCE_COOKIE_OPTIONS);
      }
      if (prefs?.default_format_config_id) {
        const { data: format } = await supabase
          .from("format_configs")
          .select("slug")
          .eq("id", prefs.default_format_config_id)
          .maybeSingle();
        if (format?.slug && VALID_SLUG.test(format.slug)) {
          setCookie(FORMAT_COOKIE, format.slug, PREFERENCE_COOKIE_OPTIONS);
        }
      }
    }
  } catch {
    // Cookie sync is best-effort; sign-in succeeds regardless.
  }
}
