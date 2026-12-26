"use server";

import { revalidatePath } from "next/cache";
import {
  disconnectErrorMessage,
  emailChangeErrorMessage,
  passwordChangeErrorMessage,
} from "@/lib/auth/account-error-messages";
import { passwordStrengthError } from "@/lib/password-rules";
import { createClient } from "@/lib/supabase/server";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";

export type ActionResult = { ok: true } | { ok: false; error: string };

/**
 * Revoke every session belonging to the current user EXCEPT the one this
 * request was made from. Mirrors Supabase's `signOut({ scope: "others" })`
 * so the caller stays signed in on this device but every other browser /
 * mobile session is invalidated.
 */
export async function revokeOtherSessions(): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in" };

  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) {
    console.error("[account] sign out other sessions failed", error.code, error.message);
    return { ok: false, error: "We could not sign out your other sessions. Try again." };
  }

  revalidatePath("/my-beacon/account");
  return { ok: true };
}

/**
 * Request an email change. Supabase doesn't swap the address immediately, it
 * sends a confirmation link to BOTH the old and new addresses, and the
 * change only takes effect once both are clicked. The caller is re-derived
 * from the request-scoped session client; there is no id or ownership claim
 * to trust here, `updateUser` always targets the signed-in session.
 */
export async function updateEmail(rawEmail: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "You need to be signed in." };
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };

  const email =
    typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  if (email.length === 0 || email.length > 320 || !email.includes("@")) {
    return { ok: false, error: "Enter a valid email address." };
  }
  if (email === (user.email ?? "").toLowerCase()) {
    return { ok: false, error: "That is already your email address." };
  }

  const { error } = await supabase.auth.updateUser({ email });
  if (error) {
    console.error("[account] email change failed", error.code, error.message);
    return { ok: false, error: emailChangeErrorMessage(error) };
  }

  revalidatePath("/my-beacon/account");
  return { ok: true };
}

/**
 * Change (or set) the account password. When the account already has a
 * password, `currentPassword` is re-verified against the caller's OWN email
 * via `signInWithPassword` before the update, so a live session cookie alone
 * is never enough to hijack the account permanently. The same value then
 * travels with the update, because Supabase Auth checks it a second time. `hasPassword` is
 * re-derived here from `account_has_password` (never trusted from the
 * client): a request claiming "no password yet" cannot skip verification on
 * an account that already has one. Password strength is re-checked
 * server-side too, since this is the actual enforcement boundary now, not
 * just the form's live checklist.
 */
export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "You need to be signed in." };
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };

  const newPassword =
    typeof input.newPassword === "string" ? input.newPassword : "";
  const strengthError = passwordStrengthError(newPassword);
  if (strengthError) return { ok: false, error: strengthError };

  // Only the stored password decides whether a current one is asked for. An
  // account made with an email sign-in link can carry an email identity and
  // no password, and demanding a current password there would mean that
  // member could never set one. A failed lookup stops here in plain words, so
  // an account that has a password is never treated as one without.
  const { data: hasPasswordRpc, error: hasPasswordError } = await supabase.rpc(
    "account_has_password",
  );
  if (hasPasswordError || typeof hasPasswordRpc !== "boolean") {
    return {
      ok: false,
      error: "We could not check your account just now. Please try again.",
    };
  }
  const hasPassword = hasPasswordRpc;

  // Sent on to Supabase only for an account that has a password. Supabase Auth
  // is set to require the current password on a password change ("Require
  // current password when updating"), so it checks this value itself. That
  // closes the path around this action: a stolen session calling the auth API
  // directly can no longer change the password without knowing the old one.
  let verifiedCurrentPassword: string | null = null;

  if (hasPassword) {
    const currentPassword =
      typeof input.currentPassword === "string" ? input.currentPassword : "";
    if (!user.email) {
      return {
        ok: false,
        error: "Account has no email on file; can't verify password.",
      };
    }
    if (currentPassword.length === 0) {
      return { ok: false, error: "Enter your current password." };
    }
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (verifyError) {
      return { ok: false, error: "Current password is incorrect." };
    }
    verifiedCurrentPassword = currentPassword;
  }

  const { error } = await supabase.auth.updateUser(
    verifiedCurrentPassword === null
      ? { password: newPassword }
      : { password: newPassword, current_password: verifiedCurrentPassword },
  );
  if (error) {
    console.error("[account] password change failed", error.code, error.message);
    return { ok: false, error: passwordChangeErrorMessage(error) };
  }

  revalidatePath("/my-beacon/account");
  return { ok: true };
}

const MANAGEABLE_PROVIDERS = ["google", "discord"] as const;

/**
 * Disconnect a linked sign-in provider (Google or Discord). The identity is
 * looked up on the CALLER'S OWN `user.identities` array by id, never trusted
 * as a full object from the client (the client used to have to fabricate one
 * to satisfy the SDK's shape; this action passes Supabase's own object
 * straight through). The "don't strand the account" guard is re-derived
 * server-side too: a client-side count is a UI courtesy, not a security
 * boundary, so we recompute hasPassword and the remaining OAuth count from
 * the caller's own session rather than trusting whatever the form last saw.
 */
export async function unlinkProviderIdentity(
  identityId: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "You need to be signed in." };
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };

  const identities = user.identities ?? [];
  const target = identities.find(
    (identity) => (identity.identity_id ?? identity.id) === identityId,
  );
  if (!target) return { ok: false, error: "Could not find that connection." };

  const { data: hasPasswordRpc } = await supabase.rpc("account_has_password");
  const hasEmailIdentity = identities.some(
    (identity) => identity.provider === "email",
  );
  const hasPassword = hasEmailIdentity || hasPasswordRpc === true;

  const oauthIdentityCount = identities.filter((identity) =>
    (MANAGEABLE_PROVIDERS as readonly string[]).includes(identity.provider),
  ).length;
  const remainingOauth = (MANAGEABLE_PROVIDERS as readonly string[]).includes(
    target.provider,
  )
    ? oauthIdentityCount - 1
    : oauthIdentityCount;
  if (!hasPassword && remainingOauth < 1) {
    return {
      ok: false,
      error:
        "Can't disconnect your only sign-in method. Set a password first or link another provider.",
    };
  }

  const { error } = await supabase.auth.unlinkIdentity(target);
  if (error) {
    console.error("[account] disconnect failed", error.code, error.message);
    return { ok: false, error: disconnectErrorMessage(error) };
  }

  revalidatePath("/my-beacon/account");
  return { ok: true };
}
