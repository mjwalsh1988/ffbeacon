"use server";

import { cookies, headers } from "next/headers";
import { completeSignIn } from "@/lib/auth/after-sign-in";
import {
  EMAIL_LINK_COOKIE,
  EMAIL_LINK_DEFAULT_NEXT,
  EMAIL_LINK_EXPIRED_MESSAGE,
  EMAIL_LINK_MISSING_MESSAGE,
  EMAIL_LINK_NEXT_COOKIE,
  EMAIL_LINK_PAGE_PATH,
  EMAIL_LINK_RATE_LIMITED_MESSAGE,
  EMAIL_LINK_UNREACHABLE_MESSAGE,
  decodeEmailLink,
  isTokenRefusal,
} from "@/lib/auth/email-link";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";
import { SIGNUP_SIGNALS_COOKIE } from "./signup-signals";

/** The account in this browser at the moment of the answer, if any. */
export type SignedInAccount = { email: string | null } | null;

export type EmailLinkResult =
  | { kind: "idle" }
  /** Signed in. The email is shown so the reader sees which account it is. */
  | { kind: "done"; email: string | null; next: string }
  /** Supabase turned the token down. The link cannot be used again. */
  | { kind: "expired"; message: string; signedIn: SignedInAccount }
  /** No link is waiting in this browser. Nothing was spent. */
  | { kind: "missing"; message: string; signedIn: SignedInAccount }
  /** Nothing was spent; pressing the button again can work. */
  | { kind: "retry"; message: string };

/**
 * Per network address for a signed-out reader, per window. A person needs one
 * or two, and many phones share an address. A token cannot be guessed, so this
 * only guards cost.
 */
const CONFIRMS_PER_WINDOW = 30;
const CONFIRM_WINDOW_SECONDS = 600;

/**
 * Spend the token from an emailed sign-in or confirmation link. The last step
 * of the flow in lib/auth/email-link.ts.
 *
 * WHO IS TRUSTED
 *   Nothing from the browser's form. The token and type come from the httpOnly
 *   cookie that /auth/callback/email set, and the account is whichever one
 *   Supabase says the token belongs to.
 *
 * ORDER
 *   Validate, claim a rate limit slot, and only then spend the token.
 */
export async function confirmEmailLink(): Promise<EmailLinkResult> {
  const cookieStore = await cookies();
  const clear = () => {
    for (const name of [EMAIL_LINK_COOKIE, EMAIL_LINK_NEXT_COOKIE]) {
      cookieStore.set(name, "", { path: EMAIL_LINK_PAGE_PATH, maxAge: 0 });
    }
  };
  // Read now, from the session: another tab may have signed in or out since
  // the page was loaded.
  const signedInNow = async (): Promise<SignedInAccount> => {
    const {
      data: { user },
    } = await (await createClient()).auth.getUser();
    return user ? { email: user.email ?? null } : null;
  };

  const link = decodeEmailLink(cookieStore.get(EMAIL_LINK_COOKIE)?.value);
  if (!link) {
    clear();
    return { kind: "missing", message: EMAIL_LINK_MISSING_MESSAGE, signedIn: await signedInNow() };
  }
  const next = safeRedirectPath(
    cookieStore.get(EMAIL_LINK_NEXT_COOKIE)?.value,
    EMAIL_LINK_DEFAULT_NEXT,
  );

  const allowed = await claimRateLimitSlot({
    bucket: "email-link-confirm",
    max: CONFIRMS_PER_WINDOW,
    windowSeconds: CONFIRM_WINDOW_SECONDS,
  });
  if (!allowed) return { kind: "retry", message: EMAIL_LINK_RATE_LIMITED_MESSAGE };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: link.token,
    type: link.type,
  });
  if (error || !data.user) {
    if (isTokenRefusal(error)) {
      clear();
      return { kind: "expired", message: EMAIL_LINK_EXPIRED_MESSAGE, signedIn: await signedInNow() };
    }
    // The status only, never the token.
    console.error("[email-link] token check failed", error?.status);
    return { kind: "retry", message: EMAIL_LINK_UNREACHABLE_MESSAGE };
  }
  clear();

  await completeSignIn({
    supabase,
    requestHeaders: await headers(),
    signupSignalsCookie: cookieStore.get(SIGNUP_SIGNALS_COOKIE)?.value,
    isLinking: false,
    setCookie: (name, value, options) => {
      cookieStore.set(name, value, options);
    },
  });

  return { kind: "done", email: data.user.email ?? null, next };
}
