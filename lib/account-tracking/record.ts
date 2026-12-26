import "server-only";
import { isDisposableEmail } from "@/lib/account-tracking/email-domain";
import type { RequestSignals } from "@/lib/account-tracking/signals";

/**
 * Writing down a sign-up and a sign-in (migration 0383).
 *
 * WHO CALLS THIS
 *   - lib/auth/after-sign-in.ts, for every flow that comes back through the
 *     server: Google and Discord (app/auth/callback/route.ts), and the emailed
 *     sign-in and confirmation links (app/login/email-link-actions.ts, or the
 *     callback for links sent before it).
 *   - app/login/actions.ts, for the two flows that never touch a server route:
 *     password sign-in and password sign-up.
 *
 * NOTHING HERE MAY BREAK OR SLOW A SIGN-IN
 *   Every function returns normally whatever happens: a missing key, a
 *   timeout, a database that is down. Each request has a WRITE_TIMEOUT_MS
 *   deadline, and every caller runs these after the response has gone out
 *   (after() from next/server), so a person signing in never waits on them.
 *
 *   Plain fetch with a deadline, for the reason lib/league-view-gate.ts gives:
 *   the shared Supabase client has none.
 *
 * WHAT THE DATABASE DECIDES
 *   The sign-up time, the sign-up method and the email domain are read from
 *   the auth tables inside the database function, never taken from a caller.
 *   ensure_account_signup_record only fills a field that is still null, and
 *   only stores request signals while the sign-up is still happening: the
 *   account was created in the last hour, or its email was first confirmed in
 *   the last hour and it has no earlier sign-in (migration 0384, for an email
 *   link followed long after it was asked for). So a second call, or a call
 *   about an established account, cannot rewrite what was seen at sign-up.
 */

/** How long one write may take before it is given up on. */
const WRITE_TIMEOUT_MS = 2_000;

/** The shape of an account id. Checked before an id is put in a URL or a body. */
export const ACCOUNT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LoginMethod = "password" | "magic_link" | "google" | "discord" | "unknown";

function warn(what: string, err: unknown): void {
  console.warn(
    `[account-tracking] ${what}:`,
    err instanceof Error ? err.message : String(err),
  );
}

function config(): { url: string; secret: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  return url && secret ? { url, secret } : null;
}

/** Call one database function. True when it answered 2xx. Never throws. */
async function callFunction(name: string, body: Record<string, unknown>): Promise<boolean> {
  try {
    const cfg = config();
    if (!cfg) return false;
    const response = await fetch(`${cfg.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: cfg.secret,
        authorization: `Bearer ${cfg.secret}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.warn(`[account-tracking] ${name} answered ${response.status}`);
      return false;
    }
    return true;
  } catch (err) {
    warn(`${name} not recorded`, err);
    return false;
  }
}

/** Whole seconds from 0 to a day, or null for anything that is not a number. */
function cleanSeconds(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(86_400, Math.max(0, Math.round(value)));
}

/**
 * Make sure the account has its sign-up record, and offer it this request's
 * signals. The database keeps whatever it already holds.
 *
 * `userId` must be an identity the server established: a verified session, or
 * an account the server looked up itself. Never throws.
 */
export async function ensureSignupRecord(args: {
  userId: string;
  /** The account's email, used only for the disposable domain check. */
  email: string | null | undefined;
  signals: RequestSignals;
  /** The hidden form field, when the sign-up form reported it. */
  trapFilled?: boolean | null;
  secondsToSubmit?: number | null;
}): Promise<boolean> {
  try {
    if (!ACCOUNT_ID_PATTERN.test(String(args.userId ?? ""))) return false;
    return await callFunction("ensure_account_signup_record", {
      p_user_id: args.userId,
      p_email_disposable: args.email ? isDisposableEmail(args.email) : null,
      p_address_hash: args.signals.addressHash,
      p_country: args.signals.country,
      p_network_number: args.signals.networkNumber,
      p_user_agent: args.signals.userAgent,
      p_trap_filled: typeof args.trapFilled === "boolean" ? args.trapFilled : null,
      p_seconds_to_submit: cleanSeconds(args.secondsToSubmit),
    });
  } catch (err) {
    warn("sign-up record not ensured", err);
    return false;
  }
}

/**
 * Record one sign-in: the sign-up record first (the first sight of a new
 * account stores that request's signals), then the login itself.
 *
 * Never throws.
 */
export async function recordSignIn(args: {
  userId: string;
  email: string | null | undefined;
  method: LoginMethod;
  signals: RequestSignals;
  trapFilled?: boolean | null;
  secondsToSubmit?: number | null;
}): Promise<void> {
  try {
    if (!ACCOUNT_ID_PATTERN.test(String(args.userId ?? ""))) return;
    await ensureSignupRecord(args);
    await callFunction("record_account_login", {
      p_user_id: args.userId,
      p_method: args.method,
      p_address_hash: args.signals.addressHash,
      p_country: args.signals.country,
      p_network_number: args.signals.networkNumber,
      p_user_agent: args.signals.userAgent,
    });
  } catch (err) {
    warn("sign-in not recorded", err);
  }
}

function methodOfProvider(provider: string | null | undefined): LoginMethod {
  const name = String(provider ?? "").toLowerCase();
  if (name === "google" || name === "discord") return name;
  // A link in an email. A followed magic link and a followed confirmation
  // link both arrive this way and cannot be told apart here.
  if (name === "email") return "magic_link";
  return "unknown";
}

/**
 * Which method the account just signed in with, for a sign-in that came from
 * outside the sign-in form (lib/auth/after-sign-in.ts).
 *
 * An account can hold several identities (Google and Discord, say), and its
 * primary provider says nothing about which one was just used. The identity
 * with the newest last_sign_in_at is the one, and the primary provider is the
 * fallback when no identity carries a time.
 */
export function loginMethodOf(user: {
  app_metadata?: { provider?: unknown } | null;
  identities?: Array<{ provider?: string | null; last_sign_in_at?: string | null }> | null;
}): LoginMethod {
  let newest: { provider: string; ms: number } | null = null;
  for (const identity of user.identities ?? []) {
    const ms = identity.last_sign_in_at ? new Date(identity.last_sign_in_at).getTime() : NaN;
    if (!identity.provider || !Number.isFinite(ms)) continue;
    if (!newest || ms > newest.ms) newest = { provider: identity.provider, ms };
  }
  if (newest) return methodOfProvider(newest.provider);
  const primary = user.app_metadata?.provider;
  return methodOfProvider(typeof primary === "string" ? primary : null);
}

/**
 * Look an account up by id with the service key: its email and when it was
 * created. Null when there is no such account, the id is malformed or the
 * lookup failed. Never throws.
 *
 * For the one caller that has no session to go on, the password sign-up
 * action, which must confirm that an id handed to it by a browser is a real
 * and brand new account before recording anything against it.
 */
export async function lookUpAccount(
  userId: string,
): Promise<{ email: string | null; createdAtMs: number } | null> {
  try {
    const cfg = config();
    if (!cfg || !ACCOUNT_ID_PATTERN.test(String(userId ?? ""))) return null;
    const response = await fetch(`${cfg.url}/auth/v1/admin/users/${userId.toLowerCase()}`, {
      method: "GET",
      headers: { apikey: cfg.secret, authorization: `Bearer ${cfg.secret}` },
      cache: "no-store",
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const account = (await response.json()) as { email?: unknown; created_at?: unknown } | null;
    const createdAtMs =
      typeof account?.created_at === "string" ? new Date(account.created_at).getTime() : NaN;
    if (!Number.isFinite(createdAtMs)) return null;
    return {
      email: typeof account?.email === "string" ? account.email : null,
      createdAtMs,
    };
  } catch (err) {
    warn("account lookup failed", err);
    return null;
  }
}
