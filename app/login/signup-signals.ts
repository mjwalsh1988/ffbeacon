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
 * cookie, and /auth/callback reads it when the confirmation link is followed.
 * That step needs the same browser anyway: the sign-in code it exchanges is
 * tied to a cookie this browser holds.
 *
 * The cookie names the account it was written for, so a cookie left by one
 * sign-up is never applied to a different account that signs in later.
 */
export const SIGNUP_SIGNALS_COOKIE = "ffb_signup_signals";
/** Only /auth/callback is ever sent the cookie. */
export const SIGNUP_SIGNALS_COOKIE_PATH = "/auth/callback";
/** As long as the database accepts sign-up signals for a new account. */
export const SIGNUP_SIGNALS_COOKIE_MAX_AGE_SECONDS = 3_600;

const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SIGNALS_VALUE = /^([0-9a-f-]{36})\.([01])\.(\d{1,5}|x)$/;

export type ReportedSignupSignals = {
  userId: string;
  trapFilled: boolean;
  secondsToSubmit: number | null;
};

/**
 * The cookie value for one sign-up: account id, trap (1 or 0), seconds (or x
 * when the form never recorded when it appeared). Null for a malformed id.
 */
export function encodeSignupSignals(signals: ReportedSignupSignals): string | null {
  const userId = String(signals.userId ?? "").toLowerCase();
  if (!ACCOUNT_ID.test(userId)) return null;
  const seconds =
    typeof signals.secondsToSubmit === "number" && Number.isFinite(signals.secondsToSubmit)
      ? String(Math.min(86_400, Math.max(0, Math.round(signals.secondsToSubmit))))
      : "x";
  return `${userId}.${signals.trapFilled ? "1" : "0"}.${seconds}`;
}

/** Read a cookie value back. Null for anything that is not exactly the shape above. */
export function decodeSignupSignals(value: string | null | undefined): ReportedSignupSignals | null {
  if (typeof value !== "string" || value.length > 64) return null;
  const match = SIGNALS_VALUE.exec(value);
  if (!match || !ACCOUNT_ID.test(match[1])) return null;
  const seconds = match[3] === "x" ? null : Number(match[3]);
  if (seconds !== null && seconds > 86_400) return null;
  return { userId: match[1], trapFilled: match[2] === "1", secondsToSubmit: seconds };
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
