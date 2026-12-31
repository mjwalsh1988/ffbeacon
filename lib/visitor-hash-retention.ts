import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/** Days a guest round keeps its address hash, and a sync limit row is kept. */
export const VISITOR_HASH_RETENTION_DAYS = 30;

/**
 * Removes the address hash from old Signal Scout guest rounds (the round stays)
 * and deletes old league sync limit rows. The app never reads that hash, and a
 * sync limit row only matters for minutes. Would You Rather votes keep theirs:
 * the free-vote limit counts it, and the privacy page says so.
 *
 * Returns the rows touched. Throws on a failed write.
 */
export async function pruneVisitorHashes(
  admin: SupabaseClient<Database>,
  now: Date = new Date(),
): Promise<number> {
  const cutoff = new Date(
    now.getTime() - VISITOR_HASH_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  // Exact counts rather than returned rows, which cap at 1000.
  const rounds = await admin
    .from("signal_scout_rounds")
    .update({ ip_hash: null }, { count: "exact" })
    .not("ip_hash", "is", null)
    .lt("started_at", cutoff);
  if (rounds.error) throw new Error(`signal_scout_rounds: ${rounds.error.message}`);

  const attempts = await admin
    .from("league_sync_attempts")
    .delete({ count: "exact" })
    .lt("claimed_at", cutoff);
  if (attempts.error) throw new Error(`league_sync_attempts: ${attempts.error.message}`);

  return (rounds.count ?? 0) + (attempts.count ?? 0);
}
