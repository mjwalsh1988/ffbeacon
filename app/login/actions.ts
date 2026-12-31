"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import {
  ACCOUNT_ID_PATTERN,
  ensureSignupRecord,
  lookUpAccount,
  recordSignIn,
} from "@/lib/account-tracking/record";
import { captureRequestSignals } from "@/lib/account-tracking/signals";

/**
 * The two sign-in flows that never touch a server route.
 *
 * Password sign-in and password sign-up happen in the browser, straight
 * against the auth service, so /auth/callback never sees them. The login form
 * calls these after the fact, so the sign-in record
 * (lib/account-tracking/record.ts) still gets written.
 *
 * NOTHING HERE CAN FAIL A SIGN-IN
 *   By the time either action runs, the browser already holds its answer from
 *   the auth service. Both return nothing, catch everything, and schedule the
 *   database writes with after(). The form does not await the sign-up report, and
 *   waits at most half a second for the sign-in one because it then leaves the
 *   page.
 *
 * WHAT IS TRUSTED
 *   Where there is a session, the account is the one the session names, and
 *   nothing the browser sends can change that. Password sign-up with email
 *   confirmation has no session yet, so that one path takes the new account's
 *   id from the browser, and treats it as a claim to check: the shape first,
 *   then a rate limit slot, then a lookup with the service key that must find
 *   an account created in the last NEW_ACCOUNT_WINDOW_MS. The id of a brand
 *   new account is known only to the browser that made it, and all a caller
 *   can do with one is fill in sign-up fields that are still empty: the
 *   database function never overwrites (migration 0383).
 */

/** A password sign-up is recorded only this soon after the account was made. */
const NEW_ACCOUNT_WINDOW_MS = 15 * 60 * 1000;

/** Per account or address, per RATE_WINDOW_SECONDS. A person needs one. */
const SIGN_IN_RECORDS_PER_WINDOW = 10;
const SIGN_UP_RECORDS_PER_WINDOW = 5;
const RATE_WINDOW_SECONDS = 600;

/** The account the session names, verified with the auth service, or null. */
async function sessionAccount(): Promise<{
  id: string;
  email: string | null;
  createdAtMs: number;
} | null> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    return {
      id: user.id,
      email: user.email ?? null,
      createdAtMs: new Date(user.created_at).getTime(),
    };
  } catch {
    return null;
  }
}

/**
 * Record a password sign-in for the signed-in account. Takes no arguments on
 * purpose: who signed in is read from the session.
 */
export async function recordPasswordSignInAction(): Promise<void> {
  try {
    const account = await sessionAccount();
    if (!account) return;
    const allowed = await claimRateLimitSlot({
      bucket: "account-sign-in-record",
      max: SIGN_IN_RECORDS_PER_WINDOW,
      windowSeconds: RATE_WINDOW_SECONDS,
    });
    if (!allowed) return;
    const requestHeaders = new Headers(await headers());
    after(async () => {
      const signals = await captureRequestSignals(requestHeaders);
      await recordSignIn({
        userId: account.id,
        email: account.email,
        method: "password",
        signals,
      });
    });
  } catch {
    // Tracking is best-effort. The sign-in has already happened.
  }
}

/**
 * Record a password sign-up, with the two things only the form knows: whether
 * the hidden trap field was filled and how long the form was open.
 *
 * Neither value blocks anything. They are stored for an admin to read.
 */
export async function recordPasswordSignUpAction(input: unknown): Promise<void> {
  try {
    // 1. Validate. Nothing is looked up or counted for a malformed call.
    if (typeof input !== "object" || input === null) return;
    const raw = input as { userId?: unknown; trapFilled?: unknown; secondsToSubmit?: unknown };
    if (typeof raw.userId !== "string" || !ACCOUNT_ID_PATTERN.test(raw.userId)) return;
    const trapFilled = typeof raw.trapFilled === "boolean" ? raw.trapFilled : null;
    const secondsToSubmit =
      typeof raw.secondsToSubmit === "number" && Number.isFinite(raw.secondsToSubmit)
        ? Math.min(86_400, Math.max(0, Math.round(raw.secondsToSubmit)))
        : null;

    // 2. Claim a slot, per account when signed in and per address otherwise.
    const allowed = await claimRateLimitSlot({
      bucket: "account-sign-up-record",
      max: SIGN_UP_RECORDS_PER_WINDOW,
      windowSeconds: RATE_WINDOW_SECONDS,
    });
    if (!allowed) return;

    // 3. Establish the account. A session wins over the id the browser sent.
    const session = await sessionAccount();
    const account = session ?? (await lookUpAccount(raw.userId));
    if (!account) return;
    const userId = session ? session.id : raw.userId.toLowerCase();
    const ageMs = Date.now() - account.createdAtMs;
    // A minute of slack below zero, for two clocks that do not quite agree.
    if (!Number.isFinite(ageMs) || ageMs < -60_000 || ageMs > NEW_ACCOUNT_WINDOW_MS) return;

    // 4. Write, after the response.
    const requestHeaders = new Headers(await headers());
    after(async () => {
      const signals = await captureRequestSignals(requestHeaders);
      const record = { userId, email: account.email, signals, trapFilled, secondsToSubmit };
      if (session) {
        // Signed in straight away (no email confirmation), so this is also
        // the account's first sign-in.
        await recordSignIn({ ...record, method: "password" });
      } else {
        await ensureSignupRecord(record);
      }
    });
  } catch {
    // Tracking is best-effort. The sign-up has already happened.
  }
}
