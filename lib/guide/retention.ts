/**
 * Contact messages are deleted 12 months after they are handled (audit 345,
 * stated on /privacy). Only rows a contact form sent (kind "message"), and only
 * ones that are no longer waiting: a message nobody has dealt with is never
 * removed, and neither is a guide question or a row whose form was not
 * recorded. Run by /api/cron/order-maintenance.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export const CONTACT_RETENTION_MONTHS = 12;

/** The same day that many months back, or that month's last day if it is shorter. */
function monthsBefore(now: Date, months: number): Date {
  const out = new Date(now);
  out.setUTCDate(1);
  out.setUTCMonth(out.getUTCMonth() - months);
  const lastDay = new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate();
  out.setUTCDate(Math.min(now.getUTCDate(), lastDay));
  return out;
}

export async function deleteExpiredContactMessages(
  admin: SupabaseClient<Database>,
  now: Date = new Date(),
): Promise<{ expired: number; deleted: number }> {
  const cutoff = monthsBefore(now, CONTACT_RETENTION_MONTHS).toISOString();
  // Handled on resolved_at. Rows denied before it was stamped have updated_at.
  const handledBefore = `resolved_at.lt.${cutoff},and(resolved_at.is.null,updated_at.lt.${cutoff})`;

  const counted = await admin
    .from("guide_question_submissions")
    .select("id", { count: "exact", head: true })
    .eq("kind" as never, "message" as never)
    .in("status", ["accepted", "denied"])
    .or(handledBefore);
  if (counted.error || counted.count === null) {
    throw new Error(`contact retention count failed: ${counted.error?.message ?? "no count"}`);
  }
  const expired = counted.count;
  console.log(
    `[contact-retention] ${expired} handled contact messages are older than ${CONTACT_RETENTION_MONTHS} months`,
  );
  if (expired === 0) return { expired, deleted: 0 };

  const removed = await admin
    .from("guide_question_submissions")
    .delete({ count: "exact" })
    .eq("kind" as never, "message" as never)
    .in("status", ["accepted", "denied"])
    .or(handledBefore);
  if (removed.error) {
    throw new Error(`contact retention delete failed: ${removed.error.message}`);
  }
  const deleted = removed.count ?? 0;
  console.log(`[contact-retention] deleted ${deleted}`);
  return { expired, deleted };
}
