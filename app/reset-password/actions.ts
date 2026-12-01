"use server";

import { cookies } from "next/headers";
import { passwordStrengthError } from "@/lib/password-rules";
import {
  RESET_COOKIE_PATH,
  RESET_LINK_EXPIRED_MESSAGE,
  RESET_TOKEN_COOKIE,
  RESET_TOKEN_PATTERN,
  RESET_VERIFIED_COOKIE,
  RESET_VERIFIED_COOKIE_MAX_AGE_SECONDS,
} from "@/lib/password-reset";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { createClient } from "@/lib/supabase/server";

export type ResetPasswordResult =
  | {
      ok: true;
      /** The account the password was changed for, to show the reader. */
      email: string | null;
      /** False when the other sessions could not be signed out. */
      othersSignedOut: boolean;
    }
  | { ok: false; error: string; expired?: boolean };

/** Per address, per window. A person needs one or two. */
const SUBMITS_PER_WINDOW = 10;
const SUBMIT_WINDOW_SECONDS = 600;

/**
 * Save a new password for the account an emailed reset link was sent to.
 * lib/password-reset.ts describes the whole flow.
 *
 * WHO IS TRUSTED
 *   Nothing from the browser but the new password. The account is whichever
 *   one Supabase says the token belongs to; the token comes from an httpOnly
 *   cookie that /auth/reset set from the emailed link. No account id, email
 *   or token is accepted as an argument.
 *
 * ORDER
 *   Validate the password, claim a rate limit slot, and only then spend the
 *   token. A password that fails our own rules never costs the reader their
 *   link.
 *
 * A SECOND TRY
 *   The token works once. If Supabase then turns the password down (it checks
 *   known breaches, which we cannot do here), the reader is already signed in
 *   by the token and RESET_VERIFIED_COOKIE names their account, so the next
 *   submit saves without a token. That cookie alone proves nothing, since any
 *   script on the page could write one. It is honored only when the session
 *   is for the account it names AND the session itself was made by an emailed
 *   token (its `amr` claim, which Supabase signs). A session made by typing a
 *   password or through Google or Discord never qualifies.
 *
 * THE READER IS TOLD WHICH ACCOUNT
 *   The answer carries the account's email for the page to show. Someone
 *   tricked into following a reset link for an account that is not theirs
 *   sees an address they do not know, instead of nothing.
 */
export async function resetPassword(input: {
  newPassword: string;
}): Promise<ResetPasswordResult> {
  const newPassword =
    typeof input?.newPassword === "string" ? input.newPassword : "";
  const strengthError = passwordStrengthError(newPassword);
  if (strengthError) return { ok: false, error: strengthError };

  const allowed = await claimRateLimitSlot({
    bucket: "password-reset-submit",
    max: SUBMITS_PER_WINDOW,
    windowSeconds: SUBMIT_WINDOW_SECONDS,
  });
  if (!allowed) {
    return {
      ok: false,
      error:
        "We cannot save a new password right now. Wait a few minutes and try again.",
    };
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(RESET_TOKEN_COOKIE)?.value ?? "";
  const verifiedFor = cookieStore.get(RESET_VERIFIED_COOKIE)?.value ?? "";
  const clear = (name: string) =>
    cookieStore.set(name, "", { path: RESET_COOKIE_PATH, maxAge: 0 });

  const supabase = await createClient();
  let account: { id: string; email: string | null } | null = null;

  if (RESET_TOKEN_PATTERN.test(token)) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: token,
      type: "recovery",
    });
    if (!error && data.user) {
      clear(RESET_TOKEN_COOKIE);
      account = { id: data.user.id, email: data.user.email ?? null };
      cookieStore.set(RESET_VERIFIED_COOKIE, account.id, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: RESET_COOKIE_PATH,
        maxAge: RESET_VERIFIED_COOKIE_MAX_AGE_SECONDS,
      });
    } else if (isRefusal(error)) {
      // Supabase looked at the token and said no. It is of no further use.
      clear(RESET_TOKEN_COOKIE);
    } else {
      // The auth service could not be reached or failed. The token has not
      // been spent, so it is kept and the reader can simply try again.
      console.error("[reset-password] token check failed", error?.status);
      return {
        ok: false,
        error:
          "We could not check your reset link just now. Please try again in a moment.",
      };
    }
  } else if (token) {
    clear(RESET_TOKEN_COOKIE);
  }

  if (!account && verifiedFor) {
    account = await accountFromEmailedTokenSession(supabase, verifiedFor);
  }

  if (!account) {
    clear(RESET_VERIFIED_COOKIE);
    return { ok: false, error: RESET_LINK_EXPIRED_MESSAGE, expired: true };
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: newPassword,
  });
  if (updateError) {
    console.error("[reset-password] update refused", updateError.code);
    return { ok: false, error: saveErrorMessage(updateError.code) };
  }

  clear(RESET_VERIFIED_COOKIE);
  // A reset usually means the old password is in doubt, so every other
  // signed-in browser is signed out. This one stays in. Not worth failing the
  // reset over: the password is already changed, and the page words its
  // message by whether this worked.
  let othersSignedOut = false;
  try {
    const { error: signOutError } = await supabase.auth.signOut({
      scope: "others",
    });
    othersSignedOut = !signOutError;
    if (signOutError) {
      console.error(
        "[reset-password] sign out of others failed",
        signOutError.code,
      );
    }
  } catch {
    // Left as false.
  }
  return { ok: true, email: account.email, othersSignedOut };
}

/** True when Supabase itself answered and turned the token down. */
function isRefusal(error: { status?: number } | null): boolean {
  const status = error?.status;
  return typeof status === "number" && status >= 400 && status < 500;
}

/**
 * The account for a second try, or null. The session must be for the account
 * the marker names, and must have been made by an emailed token: Supabase
 * signs the session's `amr` claim, and a token from an email shows there as
 * "otp" (measured on this project) or "recovery".
 */
async function accountFromEmailedTokenSession(
  supabase: Awaited<ReturnType<typeof createClient>>,
  verifiedFor: string,
): Promise<{ id: string; email: string | null } | null> {
  try {
    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (error || !claims || claims.sub !== verifiedFor) return null;
    const amr: unknown = claims.amr;
    const methods = Array.isArray(amr)
      ? amr.map((entry) =>
          typeof entry === "string"
            ? entry
            : typeof entry === "object" && entry !== null && "method" in entry
              ? String((entry as { method: unknown }).method)
              : "",
        )
      : [];
    if (!methods.some((method) => method === "otp" || method === "recovery")) {
      return null;
    }
    return {
      id: claims.sub,
      email: typeof claims.email === "string" ? claims.email : null,
    };
  } catch {
    return null;
  }
}

/** Plain words for the reasons Supabase turns a new password down. */
function saveErrorMessage(code: string | undefined): string {
  if (code === "same_password") {
    return "That is already your password. Choose a different one.";
  }
  if (code === "weak_password") {
    return "That password is too easy to guess or has appeared in a known data breach. Choose a different one.";
  }
  return "We could not save your new password. Please try again.";
}
