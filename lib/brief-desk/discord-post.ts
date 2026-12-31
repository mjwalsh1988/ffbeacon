/**
 * The "Post to Discord" button on a published edition, for one whose post was
 * switched off or could not be queued at approval. The worker sends it and
 * refuses to send an edition twice (lib/beacon-brief/worker.ts).
 *
 * Service-role only; the caller sits behind requireAdmin.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { logBeaconBrief } from "@/lib/beacon-brief/ai";
import { enqueueQueueJob } from "@/lib/beacon-brief/queue";
import { loadBeaconBriefSettings } from "@/lib/beacon-brief/settings";
import { loadBriefDeskSettings } from "./settings";

type Admin = SupabaseClient<Database>;

/** Whether a post for this edition is waiting in the queue; null when unread. */
export async function editionDiscordJobPending(admin: Admin, articleId: string): Promise<boolean | null> {
  const { data, error } = await admin
    .from("beacon_brief_queue")
    .select("id")
    .eq("job_type", "discord_post")
    .in("status", ["pending", "processing"])
    .contains("payload", { kind: "brief", article_id: articleId })
    .limit(1);
  return error || !data ? null : data.length > 0;
}

export async function queueEditionDiscordPost(
  admin: Admin,
  editionId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const nothing = (why: string) => ({ ok: false as const, error: `${why} Nothing was queued.` });
  const { data: edition, error: editionError } = await admin
    .from("brief_editions")
    .select("article_id, discord_posted_at")
    .eq("id", editionId)
    .maybeSingle();
  if (editionError) return nothing("The edition could not be read.");
  if (!edition) return nothing("Edition not found.");
  const { data: article, error: articleError } = await admin
    .from("articles")
    .select("slug, status")
    .eq("id", edition.article_id)
    .maybeSingle();
  if (articleError || !article) return nothing("The edition's article could not be read.");
  if (article.status !== "published") return nothing("Only a published edition can be posted.");
  if (edition.discord_posted_at) return nothing("This edition has already been posted.");
  const pending = await editionDiscordJobPending(admin, edition.article_id);
  if (pending === null) return nothing("The Discord queue could not be read.");
  if (pending) return nothing("A post for this edition is already waiting to be sent.");
  // The worker drops the job when either switch is off, so both are read.
  let enabled: boolean;
  try {
    enabled =
      (await loadBriefDeskSettings(admin, { strict: true })).discordBriefsEnabled &&
      (await loadBeaconBriefSettings(admin, { strict: true })).discordEnabled;
  } catch {
    return nothing("The Discord setting could not be read.");
  }
  if (!enabled) return nothing("Discord posting is switched off. Both Discord switches must be on: one in Beacon Brief settings and one in Brief desk settings.");

  const queued = await enqueueQueueJob(
    admin,
    "discord_post",
    { kind: "brief", article_id: edition.article_id, ingestion_id: "" },
    new Date().toISOString(),
  );
  if (!queued) return nothing("The Discord post could not be queued.");
  await logBeaconBrief(admin, {
    stage: "brief_desk",
    level: "info",
    message: `Discord post queued from the review page: /brief/${article.slug}`,
  });
  return { ok: true };
}
