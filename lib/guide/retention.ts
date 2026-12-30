/**
 * Contact messages are deleted 12 months after they are handled (audit 345),
 * and guide questions 12 months after they are published or denied. Both are
 * stated on /privacy. Never a row that is still waiting, and never one whose
 * form was not recorded. Only the submission row goes: a published answer is
 * its own guide_entries row and stays. Run by /api/cron/order-maintenance.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export const SUBMISSION_RETENTION_MONTHS = 12;

/** The same day that many months back, or that month's last day if it is shorter. */
function monthsBefore(now: Date, months: number): Date {
  const out = new Date(now);
  out.setUTCDate(1);
  out.setUTCMonth(out.getUTCMonth() - months);
  const lastDay = new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate();
  out.setUTCDate(Math.min(now.getUTCDate(), lastDay));
  return out;
}

export async function deleteExpiredSubmissions(
  admin: SupabaseClient<Database>,
  now: Date = new Date(),
): Promise<{ expired: number; deleted: number }> {
  const cutoff = monthsBefore(now, SUBMISSION_RETENTION_MONTHS).toISOString();
  // Published, denied or handled on resolved_at. Rows denied before it was
  // stamped have updated_at, which nothing changes after a row is closed.
  const handledBefore = `resolved_at.lt.${cutoff},and(resolved_at.is.null,updated_at.lt.${cutoff})`;

  const counted = await admin
    .from("guide_question_submissions")
    .select("id", { count: "exact", head: true })
    .in("kind", ["message", "question"])
    .in("status", ["accepted", "denied"])
    .or(handledBefore);
  if (counted.error || counted.count === null) {
    throw new Error(`submission retention count failed: ${counted.error?.message ?? "no count"}`);
  }
  const expired = counted.count;
  console.log(
    `[submission-retention] ${expired} closed questions and messages are older than ${SUBMISSION_RETENTION_MONTHS} months`,
  );
  if (expired === 0) return { expired, deleted: 0 };

  const removed = await admin
    .from("guide_question_submissions")
    .delete({ count: "exact" })
    .in("kind", ["message", "question"])
    .in("status", ["accepted", "denied"])
    .or(handledBefore);
  if (removed.error) {
    throw new Error(`submission retention delete failed: ${removed.error.message}`);
  }
  const deleted = removed.count ?? 0;
  console.log(`[submission-retention] deleted ${deleted}`);
  return { expired, deleted };
}
