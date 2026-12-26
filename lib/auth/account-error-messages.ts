/**
 * Plain sentences for the failures a member can hit on the account and board
 * screens. Read off `error.code`, never the message text: the raw message is
 * technical English about tables or tokens, and belongs in the log.
 */

type CodedError = { code?: unknown; reasons?: unknown } | null | undefined;

function codeOf(error: CodedError): string {
  return typeof error?.code === "string" ? error.code : "";
}

const RATE_LIMIT_CODES = new Set([
  "over_email_send_rate_limit",
  "over_request_rate_limit",
]);

export function emailChangeErrorMessage(error: CodedError): string {
  const code = codeOf(error);
  if (code === "email_exists" || code === "user_already_exists") {
    return "That email is already in use.";
  }
  if (code === "email_address_invalid" || code === "validation_failed") {
    return "Enter a valid email address.";
  }
  if (code === "over_email_send_rate_limit") {
    return "Too many emails were sent. Wait a few minutes and try again.";
  }
  if (RATE_LIMIT_CODES.has(code)) {
    return "Too many attempts. Wait a few minutes and try again.";
  }
  return "We could not change your email. Try again.";
}

export function passwordChangeErrorMessage(error: CodedError): string {
  const code = codeOf(error);
  if (code === "same_password") {
    return "That is already your password. Choose a different one.";
  }
  if (code === "weak_password") {
    // Supabase lists why it refused; "pwned" is a password found in a breach.
    const reasons = Array.isArray(error?.reasons) ? error.reasons : [];
    return reasons.includes("pwned")
      ? "That password has appeared in a known data breach. Choose a different one."
      : "That password is too weak. Choose a longer or more varied one.";
  }
  if (code === "reauthentication_needed") {
    return "Sign out, sign in again, then change your password.";
  }
  if (RATE_LIMIT_CODES.has(code)) {
    return "Too many attempts. Wait a few minutes and try again.";
  }
  return "We could not change your password. Try again.";
}

export function connectErrorMessage(error: CodedError, label: string): string {
  if (codeOf(error) === "identity_already_exists") {
    return `That ${label} account is already connected to an FF Beacon account.`;
  }
  return `We could not connect ${label}. Try again.`;
}

/**
 * The only sentences /my-beacon/account shows for its own `?connect_error=`,
 * set by /auth/callback when connecting a provider comes back without one.
 */
const CONNECT_RETURN_MESSAGES = {
  canceled: "Connecting the account was canceled. Nothing changed.",
  // Also sent when the account is already on this member, so not "another".
  in_use: "That account is already connected to an FF Beacon account.",
  failed: "We could not connect that account. Try again.",
} as const;

export type ConnectReturnCode = keyof typeof CONNECT_RETURN_MESSAGES;

export function connectReturnCodeFor(error: string, errorCode: string | null): ConnectReturnCode {
  if (errorCode === "identity_already_exists") return "in_use";
  if (error === "access_denied" && (!errorCode || errorCode === "access_denied")) {
    return "canceled";
  }
  return "failed";
}

/** Null for anything outside the set, so nothing from the address is shown. */
export function connectReturnMessage(code: unknown): string | null {
  if (typeof code !== "string") return null;
  return Object.prototype.hasOwnProperty.call(CONNECT_RETURN_MESSAGES, code)
    ? CONNECT_RETURN_MESSAGES[code as ConnectReturnCode]
    : null;
}

export function disconnectErrorMessage(error: CodedError): string {
  if (codeOf(error) === "single_identity_not_deletable") {
    return "Can't disconnect your only sign-in method. Set a password first or link another provider.";
  }
  if (codeOf(error) === "email_conflict_identity_not_deletable") {
    return "We could not disconnect that account, because its email address is used by another FF Beacon account.";
  }
  return "We could not disconnect that account. Try again.";
}

export const PROFILE_SAVE_ERROR_MESSAGE = "We could not save your profile. Try again.";
