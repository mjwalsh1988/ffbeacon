"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";

export type PasswordResetRequestResult =
  { ok: true } | { ok: false; error: string };

/** Per address (or signed-in account), per window. */
const REQUESTS_PER_WINDOW = 3;
const REQUEST_WINDOW_SECONDS = 900;

/**
 * Ask Supabase to email a reset password link. The first step of the flow in
 * lib/password-reset.ts.
 *
 * THE ANSWER NEVER SAYS WHETHER AN ACCOUNT EXISTS
 *   A well-formed request always gets "ok", whether or not the address has an
 *   account and whether or not Supabase sent anything. The form's message is
 *   worded to match ("If an account exists for..."). Only a malformed address
 *   or our own rate limit answers differently, and neither depends on the
 *   address being known.
 *
 * WHY A CLIENT OF ITS OWN
 *   The session client asks for links in the PKCE flow. The code such a link
 *   hands to /auth/callback only works in the browser that asked. A reset is
 *   often opened on another device, so this uses a cookie-less client in the
 *   implicit flow: the emailed token then works anywhere, once.
 */
export async function requestPasswordResetAction(
  rawEmail: unknown,
): Promise<PasswordResetRequestResult> {
  // 1. Validate.
  const email =
    typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  if (
    email.length === 0 ||
    email.length > 254 ||
    !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)
  ) {
    return { ok: false, error: "Enter a valid email address." };
  }

  // 2. Claim a slot.
  const allowed = await claimRateLimitSlot({
    bucket: "password-reset-request",
    max: REQUESTS_PER_WINDOW,
    windowSeconds: REQUEST_WINDOW_SECONDS,
  });
  if (!allowed) {
    return {
      ok: false,
      error:
        "We cannot take a reset request right now. Wait a few minutes and try again.",
    };
  }

  // 3. Ask, after the answer has gone out. Sending takes longer for an
  // address that has an account, and a caller timing the answer could tell
  // the two apart. Supabase also holds each address to one email a minute.
  after(async () => {
    try {
      const supabase = createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_PUBLISHABLE_KEY!,
        {
          auth: {
            flowType: "implicit",
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        },
      );
      const { error } = await supabase.auth.resetPasswordForEmail(email);
      // The code only, never the address.
      if (error)
        console.error(
          "[password-reset] request not sent",
          error.code ?? error.status,
        );
    } catch (err) {
      console.error(
        "[password-reset] request failed",
        err instanceof Error ? err.name : "unknown",
      );
    }
  });
  return { ok: true };
}
