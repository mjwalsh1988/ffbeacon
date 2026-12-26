/**
 * Add one job to beacon_brief_queue and say whether it was saved.
 *
 * A Discord card that is never queued is never sent or corrected, so the
 * insert is checked, tried once more and logged when it still fails.
 *
 * A dropped connection can lose the answer to an insert that did happen, so
 * the second try first looks for the same job already waiting.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { logBeaconBrief } from "./ai";
import type { QueueJobPayload, QueueJobType } from "./types";

export async function enqueueQueueJob(
  admin: SupabaseClient<Database>,
  jobType: QueueJobType,
  payload: QueueJobPayload,
  runAfterIso?: string,
): Promise<boolean> {
  const insert = async () => {
    const { error } = await admin.from("beacon_brief_queue").insert({
      job_type: jobType,
      payload: payload as unknown as JsonColumn,
      status: "pending",
      run_after: runAfterIso ?? new Date().toISOString(),
    });
    return error;
  };

  const first = await insert();
  if (!first) return true;

  const { data: waiting, error: readError } = await admin
    .from("beacon_brief_queue")
    .select("id")
    .eq("job_type", jobType)
    .in("status", ["pending", "processing"])
    .contains("payload", payload as unknown as Record<string, unknown>)
    .limit(1);
  if (waiting && waiting.length > 0) return true;

  // An error with a code came from the database, so nothing was written.
  // Without one, only a successful look can show the job is not there.
  const second = !readError || first.code ? await insert() : first;
  if (!second) return true;

  await logBeaconBrief(admin, {
    stage: "error",
    level: "error",
    ingestionId: payload.ingestion_id || null,
    message: `${jobType} job could not be queued: ${second.message}`,
  });
  return false;
}
