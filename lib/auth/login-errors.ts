/**
 * The only errors /login will show from its own URL.
 *
 * /auth/callback used to put the auth provider's raw error message into
 * `/login?error=`, and the form printed `?error` as it found it. That made the
 * sign-in page a place anyone could put a sentence of their choosing, under
 * our heading, in a link that really is ffbeacon.com ("Your account is locked,
 * call this number"). It also passed on whatever detail the provider chose to
 * include.
 *
 * Now the callback sends a CODE from this fixed set, and the form shows the
 * message written here for it. An unknown code shows the generic message, and
 * nothing from the URL is ever rendered. Pure and client-safe.
 */

import { passwordChangeErrorMessage } from "@/lib/auth/account-error-messages";

export const LOGIN_ERROR_MESSAGES = {
  missing_code:
    "That sign-in link was incomplete. Start again from this page.",
  link_expired:
    "That sign-in link has expired or was already used. Request a new one below.",
  auth_failed:
    "We could not finish signing you in. Please try again.",
  canceled:
    "Sign-in was canceled. Choose a way to sign in below.",
  other_browser:
    "That sign-in only works in the browser that started it. If you followed an emailed link, request a new one below. If you just confirmed a new account, you can sign in with your password.",
  email_change_pending:
    "That link is confirmed. One more link to click: open the message sent to your other address to finish changing your email.",
  email_change_done:
    "Your email address is changed. Sign in with the new address.",
  email_change_failed:
    "That email change link has expired or was already used. Sign in to see your current email address.",
} as const;

export type LoginErrorCode = keyof typeof LOGIN_ERROR_MESSAGES;

const GENERIC: LoginErrorCode = "auth_failed";

/** Codes that report something that worked, so the form does not show a failure. */
const NOTICE_CODES = new Set<unknown>(["email_change_pending", "email_change_done"]);

export function isLoginNoticeCode(code: unknown): boolean {
  return NOTICE_CODES.has(code);
}

/** The message for a `?error=` value. Anything unrecognized gets the generic one. */
export function loginErrorMessage(code: unknown): string {
  if (typeof code === "string" && Object.prototype.hasOwnProperty.call(LOGIN_ERROR_MESSAGES, code)) {
    return LOGIN_ERROR_MESSAGES[code as LoginErrorCode];
  }
  return LOGIN_ERROR_MESSAGES[GENERIC];
}

/**
 * Supabase auth error codes that mean "the link is spent or stale", as opposed
 * to anything else going wrong. Read off `error.code`, never the message text.
 */
const EXPIRED_CODES = new Set([
  "otp_expired",
  "flow_state_expired",
  "flow_state_not_found",
  "bad_code_verifier",
]);

/** Map an auth error from the code exchange to a code in the fixed set. */
export function loginErrorCodeFor(error: { code?: unknown } | null | undefined): LoginErrorCode {
  const code = typeof error?.code === "string" ? error.code : "";
  // A link opened in a browser that did not ask for it. The token email links
  // (lib/auth/email-link.ts) do not do this; links sent before them do.
  if (code === "pkce_code_verifier_not_found") return "other_browser";
  return EXPIRED_CODES.has(code) ? "link_expired" : GENERIC;
}

/**
 * Map what a provider sends back on /auth/callback in place of a code
 * (`?error=&error_code=`) to a code in the fixed set. Backing out arrives as
 * access_denied with no error_code of its own.
 */
export function loginReturnCodeFor(error: string, errorCode: string | null): LoginErrorCode {
  if (errorCode && EXPIRED_CODES.has(errorCode)) return "link_expired";
  if (error === "access_denied" && (!errorCode || errorCode === "access_denied")) {
    return "canceled";
  }
  return GENERIC;
}

/** Which way in failed on /login. */
export type LoginMethod = "provider" | "link" | "signin" | "signup";

const FORM_FALLBACK: Record<LoginMethod, string> = {
  provider: "We could not start the sign-in. Try again in a minute.",
  link: "We could not send the sign-in link. Try again in a minute.",
  signin: "We could not sign you in. Try again in a minute.",
  signup: "We could not create your account. Try again in a minute.",
};

// The only refusals that are about what was typed. A banned account gets the
// same sentence as a wrong password, so it is not revealed.
const CREDENTIAL_CODES = new Set(["invalid_credentials", "user_banned"]);

type FormError = { code?: unknown; name?: unknown; reasons?: unknown };

/**
 * The sentence /login shows when the sign-in service refuses. Read off
 * `error.code` (and the error's class name for a lost connection), never the
 * message text. None of these says whether an address has an account.
 */
export function loginFormErrorMessage(error: FormError, method: LoginMethod): string {
  // What auth-js throws when the request never got an answer. It has no code.
  if (error.name === "AuthRetryableFetchError") {
    return "We could not reach the sign-in service. Check your connection and try again.";
  }
  const code = typeof error.code === "string" ? error.code : "";
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit") {
    return "Too many tries. Wait a few minutes and try again.";
  }
  if (method !== "provider" && isRefusedEmailError(error)) {
    return "Enter a valid email address.";
  }
  if (code === "email_not_confirmed") {
    return "Your email address is not confirmed yet. Open the confirmation link we sent you, then sign in.";
  }
  if (code === "weak_password") return passwordChangeErrorMessage(error);
  if (method === "signin" && CREDENTIAL_CODES.has(code)) {
    return "We could not sign you in. Check your email and password and try again.";
  }
  return FORM_FALLBACK[method];
}

/** The service refused the address itself, so the email field is at fault. */
export function isRefusedEmailError(error: FormError): boolean {
  return error.code === "email_address_invalid" || error.code === "validation_failed";
}

/**
 * A sign-up refused because the address is taken. The form answers it exactly
 * like a new sign-up, so it cannot be used to check who has an account.
 */
export function isExistingAccountError(error: FormError): boolean {
  return error.code === "user_already_exists" || error.code === "email_exists";
}
