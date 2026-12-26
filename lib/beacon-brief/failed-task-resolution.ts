/**
 * The Beacon Brief failed-task resolution.
 *
 * Called from the admin Moderation action when the admin resolves a
 * failed_task row: retry resets the one referenced beacon_brief_queue job back
 * to pending so the worker picks it up on its next run, or skip leaves the job
 * failed and just closes the row. Nothing else about the pipeline run is
 * touched, so a job that already succeeded (e.g. a discord_post that already
 * has a message id) is never re-run; the worker's own per-job idempotency
 * guards apply exactly as they would on any other retry.
 *
 * A post the curator set aside (job_type "categorize") has no queue job:
 * retry puts the post back in the held line instead. A Discord send with no
 * answer ("discord_unknown") clears its "already sent" marker and queues a
 * new send. A card held back as too old ("discord_old") is sent the same way,
 * at any age. A post whose Relay was never written ("relay_write") has it written
 * from the saved post (./curate.ts retryRelayWrite).
 *
 * resolveReferenceMatch / dismissReferenceMatch shape (throws on error; the
 * action wraps it into an ActionResult).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { retryRelayWrite } from "./curate";
import { enqueueQueueJob } from "./queue";
import { loadBeaconBriefSettings } from "./settings";

type Admin = SupabaseClient<Database>;

/** Redo the failed step, then close the moderation row. */
export async function retryFailedTask(
  admin: Admin,
  moderationId: string,
  resolvedBy: string,
): Promise<{ warning?: string }> {
  const { data: mod } = await admin
    .from("beacon_brief_moderation")
    .select("id, type, status, queue_job_id, ingestion_id, article_id, detail")
    .eq("id", moderationId)
    .maybeSingle();
  if (!mod || mod.status !== "pending")
    throw new Error("This item is no longer pending.");
  if (mod.type !== "failed_task")
    throw new Error("This item is not a failed task.");
  const now = new Date().toISOString();
  const jobType = (mod.detail as { job_type?: unknown } | null)?.job_type;
  if (jobType === "discord_unknown" || jobType === "discord_old") {
    await sendAgain(admin, mod, resolvedBy, now);
    return {};
  }
  let warning: string | undefined;
  if (jobType === "relay_write") {
    if (!mod.ingestion_id) throw new Error("No post is linked to this item.");
    ({ warning } = await retryRelayWrite(admin, mod.ingestion_id));
  } else if (jobType === "categorize") {
    if (!mod.ingestion_id) throw new Error("No post is linked to this item.");
    const { data: held } = await admin
      .from("news_ingestions")
      .update({ status: "new", filter_detail: null, processed_at: null })
      .eq("id", mod.ingestion_id)
      .eq("status", "error")
      .select("id");
    if (!held || held.length === 0)
      throw new Error("This post is no longer set aside.");
  } else {
    if (!mod.queue_job_id) throw new Error("No job is linked to this item.");
    const { data: reset } = await admin
      .from("beacon_brief_queue")
      .update({
        status: "pending",
        attempts: 0,
        last_error: null,
        run_after: now,
        updated_at: now,
      })
      .eq("id", mod.queue_job_id)
      .eq("status", "failed")
      .select("id");
    if (!reset || reset.length === 0)
      throw new Error("This task is no longer in a failed state.");
  }

  await admin
    .from("beacon_brief_moderation")
    .update({
      status: "approved",
      resolved_at: now,
      resolved_by: resolvedBy,
    })
    .eq("id", moderationId)
    .eq("status", "pending");
  return warning ? { warning } : {};
}

/**
 * The row is closed first, so two presses cannot send two messages, and opened
 * again when the send could not be queued.
 */
async function sendAgain(
  admin: Admin,
  mod: { id: string; ingestion_id: string | null; article_id: string | null },
  resolvedBy: string,
  now: string,
): Promise<void> {
  // The worker would skip the send, and the item would be gone for nothing.
  if (!(await loadBeaconBriefSettings(admin, { strict: true })).discordEnabled) {
    throw new Error("Discord posting is off, so nothing was sent. Turn it on, then press Send again.");
  }
  const { data: taken } = await admin
    .from("beacon_brief_moderation")
    .update({ status: "approved", resolved_at: now, resolved_by: resolvedBy })
    .eq("id", mod.id)
    .eq("status", "pending")
    .select("id");
  if (!taken || taken.length === 0) throw new Error("This item is no longer pending.");

  const { data: cleared, error } = mod.ingestion_id
    ? await admin
        .from("news_ingestions")
        .update({ discord_webhook_id: null })
        .eq("id", mod.ingestion_id)
        .is("discord_message_id", null)
        .select("id")
    : await admin
        .from("brief_editions")
        .update({ discord_posted_at: null })
        .eq("article_id", mod.article_id ?? "")
        .select("id");
  // Nothing matched: the row stays closed, since there is nothing to send.
  if (!error && (!cleared || cleared.length === 0)) {
    throw new Error("This message is already recorded as sent, or its post is gone, so nothing was queued.");
  }
  const queued =
    !error &&
    (await enqueueQueueJob(
      admin,
      "discord_post",
      mod.ingestion_id
        ? // The admin asked for it, so the 24 hour rule does not apply.
          { ingestion_id: mod.ingestion_id, any_age: true }
        : { kind: "brief", article_id: mod.article_id ?? "", ingestion_id: "" },
    ));
  if (!queued) {
    await admin
      .from("beacon_brief_moderation")
      .update({ status: "pending", resolved_at: null, resolved_by: null })
      .eq("id", mod.id);
    throw new Error("The message could not be queued. Try again.");
  }
}

/** Skip a failed task: the job stays failed forever; the row just closes. */
export async function skipFailedTask(
  admin: Admin,
  moderationId: string,
  resolvedBy: string,
): Promise<void> {
  await admin
    .from("beacon_brief_moderation")
    .update({
      status: "rejected",
      resolved_at: new Date().toISOString(),
      resolved_by: resolvedBy,
    })
    .eq("id", moderationId)
    .eq("status", "pending")
    .eq("type", "failed_task");
}
