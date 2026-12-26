/**
 * The two things the sign-up form reports about how it was filled in.
 *
 * Pure, and report only. Nothing that calls these may use the answer to stop,
 * slow or change a sign-up: a filled trap is written down for an admin to read
 * (app/login/actions.ts) and the person, or the script, signs up all the same.
 */

/**
 * The second way the two signals reach the server.
 *
 * The form reports them with a server action (app/login/actions.ts). On the
 * first two real password sign-ups (2026-11-28) that report never arrived,
 * though the same call saved both values every time it was tried afterwards,
 * so its cause is unknown. The form therefore also leaves the values in this
 * cookie, and it is read when the confirmation link is followed, by the pages
 * under /auth/callback (lib/auth/after-sign-in.ts). A link followed on another
 * device signs in all the same, and these two values are simply not there.
 *
 * The cookie names the account it was written for, so a cookie left by one
 * sign-up is never applied to a different account that signs in later.
 *
 * For an email link the cookie is the ONLY way: there is no account to report
 * to a server action until the link is followed. The form cannot tell a new
 * address from a returning one, so it leaves the cookie on every email link it
 * sends, and the database keeps it only while the sign-up is still happening:
 * the account is under an hour old, or its email was first confirmed within
 * the hour and it has never signed in before (ensure_account_signup_record,
 * migrations 0383 and 0384). The second case is a link asked for and followed
 * much later.
 */
export const SIGNUP_SIGNALS_COOKIE = "ffb_signup_signals";
/** Only /auth/callback and the pages under it are sent the cookie. */
export const SIGNUP_SIGNALS_COOKIE_PATH = "/auth/callback";
/**
 * A day, the longest an emailed link can be set to live. The cookie has to
 * outlast the link it was written for, or a link followed late arrives with
 * nothing to report.
 */
export const SIGNUP_SIGNALS_COOKIE_MAX_AGE_SECONDS = 86_400;

const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL_KEY = /^m[0-9a-f]{32}$/;
const SIGNALS_VALUE = /^([0-9a-f-]{36}|m[0-9a-f]{32})\.([01])\.(\d{1,5}|x)$/;

/**
 * WHICH ACCOUNT A COOKIE IS FOR
 *   A password sign-up knows the new account's id, so the cookie names it.
 *   The email link (the form's default button, and how most people sign up)
 *   is answered with no account at all, so its cookie names the address that
 *   was typed instead, as an email key: "m" and the first 32 hex characters
 *   of the SHA-256 of the trimmed, lower-cased address. The callback works
 *   out the same key for the account that just signed in and compares. The
 *   address itself is never put in the cookie.
 *
 *   Until 2026-12-01 only the password path reported anything, which is why
 *   every email link sign-up had no trap or timing value: nothing was failing,
 *   nothing was being sent.
 */
export type ReportedSignupSignals = {
  /** The account id, for a password sign-up. Null for an email link. */
  userId: string | null;
  /** The email key, for an email link. Absent or null for a password sign-up. */
  emailKey?: string | null;
  trapFilled: boolean;
  secondsToSubmit: number | null;
};

/**
 * The email key for an address, or null when there is nothing to hash or no
 * hashing available. Never throws.
 */
export async function emailKeyOf(email: string | null | undefined): Promise<string | null> {
  try {
    const address = String(email ?? "").trim().toLowerCase();
    if (!address || address.length > 320) return null;
    const digest = await globalThis.crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(address),
    );
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    return `m${hex.slice(0, 32)}`;
  } catch {
    return null;
  }
}

/**
 * The cookie value for one sign-up: account id or email key, trap (1 or 0),
 * seconds (or x when the form never recorded when it appeared). Null when it
 * names no account.
 */
export function encodeSignupSignals(signals: ReportedSignupSignals): string | null {
  const userId = String(signals.userId ?? "").toLowerCase();
  const emailKey = String(signals.emailKey ?? "");
  const account = ACCOUNT_ID.test(userId) ? userId : EMAIL_KEY.test(emailKey) ? emailKey : null;
  if (!account) return null;
  const seconds =
    typeof signals.secondsToSubmit === "number" && Number.isFinite(signals.secondsToSubmit)
      ? String(Math.min(86_400, Math.max(0, Math.round(signals.secondsToSubmit))))
      : "x";
  return `${account}.${signals.trapFilled ? "1" : "0"}.${seconds}`;
}

/** Read a cookie value back. Null for anything that is not exactly the shape above. */
export function decodeSignupSignals(value: string | null | undefined): ReportedSignupSignals | null {
  if (typeof value !== "string" || value.length > 64) return null;
  const match = SIGNALS_VALUE.exec(value);
  if (!match) return null;
  const seconds = match[3] === "x" ? null : Number(match[3]);
  if (seconds !== null && seconds > 86_400) return null;
  const rest = { trapFilled: match[2] === "1", secondsToSubmit: seconds };
  if (EMAIL_KEY.test(match[1])) return { userId: null, emailKey: match[1], ...rest };
  if (!ACCOUNT_ID.test(match[1])) return null;
  return { userId: match[1], ...rest };
}

/**
 * Whether a cookie's signals were left for this account: the same id, or the
 * email key of the account's own address. Never throws.
 */
export async function signupSignalsAreFor(
  signals: ReportedSignupSignals | null,
  account: { id: string; email?: string | null },
): Promise<boolean> {
  if (!signals) return false;
  if (signals.userId) return signals.userId === String(account.id ?? "").toLowerCase();
  if (!signals.emailKey) return false;
  const key = await emailKeyOf(account.email);
  return key !== null && key === signals.emailKey;
}

/** Whether the hidden trap field holds anything at all. */
export function trapWasFilled(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Whole seconds between the form appearing and now, or null when the form
 * never recorded when it appeared.
 */
export function secondsSince(startedAtMs: number | null | undefined, nowMs: number): number | null {
  if (typeof startedAtMs !== "number" || !Number.isFinite(startedAtMs)) return null;
  const seconds = Math.floor((nowMs - startedAtMs) / 1000);
  if (!Number.isFinite(seconds)) return null;
  return Math.min(86_400, Math.max(0, seconds));
}
