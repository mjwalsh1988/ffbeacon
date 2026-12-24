import "server-only";

/**
 * Email the owner about a recorded browser error without flooding the inbox.
 *
 * One email per message and page each CLIENT_ERROR_COOLDOWN_HOURS, at most
 * CLIENT_ERROR_PER_NETWORK_CAP a day caused by one network, and
 * CLIENT_ERROR_DAILY_CAP a day in all. When the daily cap (or the route's
 * site-wide cap on reports) is reached, one more email a day says so.
 *
 * Both caps are counted from the emailed_at stamps, so a failed send uses up
 * nothing. The rate limiter is the race guard: in any one minute it admits no
 * more senders than there are slots left. A message and page get one attempt an
 * hour, which is the retry wait after a failed send. Never throws: the report
 * is already saved.
 */

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import {
  sendClientErrorEmail,
  sendClientErrorLimitEmail,
  type ClientErrorAlert,
} from "../email/client-error-emails";
import { claimRateLimitSlot } from "../rate-limit-claim";

export const CLIENT_ERROR_COOLDOWN_HOURS = 6;
export const CLIENT_ERROR_DAILY_CAP = 10;
export const CLIENT_ERROR_PER_NETWORK_CAP = 2;

const DAY_MS = 86_400_000;

type Admin = SupabaseClient<Database>;

/** Whether the last email for this error and page is old enough. Pure. */
export function cooldownElapsed(lastEmailedAt: string | null, nowMs: number): boolean {
  if (!lastEmailedAt) return true;
  return nowMs - Date.parse(lastEmailedAt) >= CLIENT_ERROR_COOLDOWN_HOURS * 3_600_000;
}

function warn(err: unknown): void {
  console.warn("[client-errors] alert failed:", err instanceof Error ? err.message : String(err));
}

/** Emails sent in the last day, for one network or for all of them. */
async function sentLastDay(admin: Admin, nowMs: number, ipHash?: string): Promise<number> {
  let query = admin
    .from("client_error_reports")
    .select("id", { count: "exact", head: true })
    .gte("emailed_at", new Date(nowMs - DAY_MS).toISOString());
  if (ipHash) query = query.eq("ip_hash", ipHash);
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/** Saved reports of our own errors from the last day that nobody was emailed about. */
async function unsentLastDay(admin: Admin, nowMs: number, exceptId?: string): Promise<number> {
  let query = admin
    .from("client_error_reports")
    .select("id", { count: "exact", head: true })
    .gte("created_at", new Date(nowMs - DAY_MS).toISOString())
    .is("emailed_at", null)
    .is("noise", null);
  if (exceptId) query = query.neq("id", exceptId);
  const { count } = await query;
  return count ?? 0;
}

/** Say once a day that errors are now being saved without an email. */
export async function sendDailyLimitNotice(admin: Admin, nowMs: number = Date.now()): Promise<void> {
  try {
    const first = await claimRateLimitSlot({
      bucket: "client-error-email-limit",
      sharedKey: "all",
      max: 1,
      windowSeconds: 86_400,
    });
    if (!first) return;
    await sendClientErrorLimitEmail({
      occurredAt: new Date(nowMs).toISOString(),
      unsent: await unsentLastDay(admin, nowMs),
    });
  } catch (err) {
    warn(err);
  }
}

export async function maybeEmailClientError(
  admin: Admin,
  report: { id: string; ipHash: string } & Omit<ClientErrorAlert, "suppressed" | "unsentLastDay">,
  nowMs: number = Date.now(),
): Promise<boolean> {
  try {
    const last = await admin
      .from("client_error_reports")
      .select("emailed_at")
      .eq("path", report.path)
      .eq("message", report.message)
      .not("emailed_at", "is", null)
      .order("emailed_at", { ascending: false })
      .limit(1);
    if (last.error) throw new Error(last.error.message);
    const lastEmailedAt = last.data?.[0]?.emailed_at ?? null;
    if (!cooldownElapsed(lastEmailedAt, nowMs)) return false;

    const fromNetwork = await sentLastDay(admin, nowMs, report.ipHash);
    if (fromNetwork >= CLIENT_ERROR_PER_NETWORK_CAP) return false;
    const networkSlot = await claimRateLimitSlot({
      bucket: "client-error-email-ip",
      sharedKey: report.ipHash,
      max: CLIENT_ERROR_PER_NETWORK_CAP - fromNetwork,
      windowSeconds: 60,
    });
    if (!networkSlot) return false;

    const inAll = await sentLastDay(admin, nowMs);
    if (inAll >= CLIENT_ERROR_DAILY_CAP) {
      await sendDailyLimitNotice(admin, nowMs);
      return false;
    }
    const daySlot = await claimRateLimitSlot({
      bucket: "client-error-email-day",
      sharedKey: "all",
      max: CLIENT_ERROR_DAILY_CAP - inAll,
      windowSeconds: 60,
    });
    if (!daySlot) return false;

    // Also the lock: of two copies arriving together, one goes on.
    const attempt = await claimRateLimitSlot({
      bucket: "client-error-email-attempt",
      sharedKey: createHash("sha256").update(`${report.path}\n${report.message}`).digest("hex"),
      max: 1,
      windowSeconds: 3600,
    });
    if (!attempt) return false;

    let repeats = admin
      .from("client_error_reports")
      .select("id", { count: "exact", head: true })
      .eq("path", report.path)
      .eq("message", report.message)
      .is("emailed_at", null)
      .is("noise", null)
      .neq("id", report.id);
    if (lastEmailedAt) repeats = repeats.gt("created_at", lastEmailedAt);
    const { count } = await repeats;

    const sent = await sendClientErrorEmail({
      ...report,
      suppressed: count ?? 0,
      unsentLastDay: await unsentLastDay(admin, nowMs, report.id),
    });
    if (!sent.ok) return false;

    const stamped = await admin
      .from("client_error_reports")
      .update({ emailed_at: new Date(nowMs).toISOString() })
      .eq("id", report.id);
    if (stamped.error) throw new Error(stamped.error.message);
    return true;
  } catch (err) {
    warn(err);
    return false;
  }
}
