import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { addDays, currentEasternGameDate } from "@/lib/game-date";

/**
 * ET days of signal_scout_activity_counters kept behind today. The admin
 * integrity page reads 7 days of search counters and the guest daily limit
 * reads today, so this must stay above 7.
 */
export const SCOUT_COUNTER_RETENTION_DAYS = 8;

/** Rows per delete statement, small enough to stay well under the 8s timeout. */
export const SCOUT_COUNTER_BATCH = 5000;

export interface ScoutCounterPrune {
  deleted: number;
  /** False when time ran short; the next run carries on. */
  finished: boolean;
}

/**
 * Deletes counter rows older than the retention window, oldest first, in
 * batches. Stops at the deadline, so a large backlog clears over several runs.
 * Throws on a failed read or delete; batches already deleted stay deleted, and
 * the message says how many.
 */
export async function pruneScoutActivityCounters(
  admin: SupabaseClient<Database>,
  { deadlineMs, now = new Date() }: { deadlineMs: number; now?: Date },
): Promise<ScoutCounterPrune> {
  const cutoff = addDays(currentEasternGameDate(now), -SCOUT_COUNTER_RETENTION_DAYS);
  const table = () => admin.from("signal_scout_activity_counters");
  // An exact count rather than the returned rows, which cap at 1000.
  const remove = () => table().delete({ count: "exact" });
  let deleted = 0;
  const fail = (error: { message: string }): never => {
    throw new Error(`${error.message} (after ${deleted} rows deleted)`);
  };
  const tally = ({ count, error }: { count: number | null; error: { message: string } | null }) => {
    if (error) fail(error);
    deleted += count ?? 0;
  };

  while (Date.now() < deadlineMs) {
    // The row that closes the next batch, in primary key order within a day.
    const { data, error } = await table()
      .select("game_date, identity_key")
      .lt("game_date", cutoff)
      .order("game_date")
      .order("identity_key")
      .order("action")
      .range(SCOUT_COUNTER_BATCH - 1, SCOUT_COUNTER_BATCH - 1);
    if (error) fail(error);
    const boundary = data?.[0];

    // Less than a batch is left, so one statement takes all of it.
    if (!boundary) {
      tally(await remove().lt("game_date", cutoff));
      return { deleted, finished: true };
    }

    const before = deleted;
    tally(await remove().lt("game_date", boundary.game_date));
    tally(await remove().eq("game_date", boundary.game_date).lte("identity_key", boundary.identity_key));
    // Nothing went, so another pass would read the same boundary.
    if (deleted === before) break;
  }
  return { deleted, finished: false };
}
