import "server-only";

/** Retention for client_error_reports, stated on the privacy page. */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";

export const CLIENT_ERROR_RETENTION_DAYS = 90;

/** Delete error reports past retention. Returns how many went. */
export async function pruneClientErrorReports(
  admin: SupabaseClient<Database>,
  nowMs: number,
): Promise<number> {
  const cutoff = new Date(nowMs - CLIENT_ERROR_RETENTION_DAYS * 86_400_000).toISOString();
  const { error, count } = await admin
    .from("client_error_reports")
    .delete({ count: "exact" })
    .lt("created_at", cutoff);
  if (error) throw new Error(`could not prune client error reports: ${error.message}`);
  return count ?? 0;
}
