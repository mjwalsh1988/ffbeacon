/**
 * Posts held while the AI service cannot classify them.
 *
 * A held post is a news_ingestions row with status 'new' and nothing decided.
 * It is written once, from the X response already paid for, so the cursor can
 * move past it and it is never downloaded again. The curator releases held
 * posts oldest first once the service answers, however long that takes; the max
 * post age does not apply to them.
 *
 * While held, created_at carries the time the post was made, which is the
 * release order. Release resets it to the release time, so the duplicate
 * windows and the deletion watch count from when the post entered the pipeline.
 *
 * A row being turned into a Relay is 'processing' with processed_at holding the
 * time it was claimed. A run killed in between is picked up by
 * reclaimStaleClaims. (The legacy article path leaves processed_at null while
 * its job runs, so those rows are never reclaimed.)
 *
 * Posts of a source that is switched off, or held while bb_enabled is off, wait
 * until it is switched on again and are not counted. Deleting a source deletes
 * its held posts with it.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { enqueueCardRefresh, isTooOldForCard } from "@/lib/relays/threads";
import { logBeaconBrief } from "./ai";
import { sendBeaconBriefFailureEmail } from "./email";
import { shouldEmailQueueFailure } from "./health";
import type { BeaconBriefSettings } from "./settings";
import type { BeaconBriefMedia, BeaconBriefQuoted, BeaconBriefSourceItem } from "./types";

type Admin = SupabaseClient<Database>;
type Ingestion = Database["public"]["Tables"]["news_ingestions"]["Row"];
type IngestionInsert = Database["public"]["Tables"]["news_ingestions"]["Insert"];

export const HELD_STATUS = "new";

/** Most held posts read in one run when the per-run item budget is unbounded. */
const HELD_PAGE = 500;

/** A held row being released. lost is set when another run took it first. */
export interface HeldClaim {
  id: string;
  lost: boolean;
  /** The held row's filter_detail, kept when the claim is marked held back. */
  detail?: Json | null;
}

/** A row the database would not take, with its error code. */
export class SaveError extends Error {
  constructor(
    message: string,
    readonly code: string | undefined,
  ) {
    super(message);
  }
}

/**
 * Write a post's row: a plain insert, or for a released post an update that
 * only succeeds while the row is still held, so two runs cannot both take it.
 *
 * Throws when the row was not saved, so the cursor never moves past a post that
 * is stored nowhere. The two exceptions come back as { data: null, error }: the
 * row already exists, or another run claimed the held row.
 */
export async function saveIngestion(
  admin: Admin,
  values: IngestionInsert,
  claim: HeldClaim | null,
) {
  const result = claim
    ? await admin
        .from("news_ingestions")
        .update({
          ...values,
          created_at: new Date().toISOString(),
          // A held post has never been public: if this run dies, its card is
          // still owed however old it is (reclaimStaleClaims).
          ...(values.status === "processing"
            ? { filter_detail: { ...(claim.detail as object | null), held_back: true } }
            : {}),
        })
        .eq("id", claim.id)
        .eq("status", HELD_STATUS)
        .select("id")
        .single()
    : await admin.from("news_ingestions").insert(values).select("id").single();
  const code = result.error?.code;
  if (result.error && code !== (claim ? "PGRST116" : "23505")) {
    throw new SaveError(
      `could not save ${values.source_external_id}: ${result.error.message}`,
      code,
    );
  }
  if (claim && result.error) claim.lost = true;
  return result;
}

/**
 * Store a post to be classified later. Throws unless the post is safely stored.
 * False when the row was already there.
 */
export async function holdPost(
  admin: Admin,
  sourceId: string,
  item: BeaconBriefSourceItem,
): Promise<boolean> {
  const { error } = await admin.from("news_ingestions").insert({
    source_id: sourceId,
    source_type: item.source_type,
    source_external_id: item.source_external_id,
    external_url: item.external_url,
    author_handle: item.author_handle,
    text: item.text,
    media: item.media as unknown as Json,
    quoted: (item.quoted as unknown as Json) ?? null,
    retweeted: (item.retweeted as unknown as Json) ?? null,
    metadata: (item.raw as Json) ?? {},
    status: HELD_STATUS,
    created_at: item.created_at,
  });
  // 23505: the row is already there, which is as safe as writing it.
  if (error?.code === "23505") return false;
  if (error) {
    throw new SaveError(
      `could not hold ${item.source_external_id}: ${error.message}`,
      error.code,
    );
  }
  await logBeaconBrief(admin, {
    stage: "ingest",
    level: "warn",
    sourceId,
    message: `held ${item.source_external_id} to be sorted later`,
  });
  return true;
}

/**
 * Postgres classes that mean the data itself is refused: bad data (22), a
 * broken constraint (23) and a size limit (54). Trying again cannot help. Any
 * other failure is the database's, and the post is simply tried again.
 */
export const DATA_ERROR = /^(22|23|54)/;

/** Drop the NUL characters and unpaired surrogates Postgres cannot store. */
export function storable<T>(value: T): T {
  if (typeof value === "string") {
    return value.replace(
      /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
      "",
    ) as T;
  }
  if (Array.isArray(value)) return value.map((v) => storable(v)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [storable(k), storable(v)]),
    ) as T;
  }
  return value;
}

/**
 * Keep a post the database refused, so its source can move on. A cleaned copy
 * is held like any other post (or recorded as dropped when it was already past
 * the age limit). If that is refused too, the words alone are saved and set
 * aside into Moderation, where Retry puts them back in line.
 *
 * False when nothing could be stored, and always for a failure that is not
 * about the data: the cursor then stays where it is.
 */
export async function holdUnsavablePost(
  admin: Admin,
  settings: BeaconBriefSettings,
  sourceId: string,
  item: BeaconBriefSourceItem,
  cause: unknown,
  stale: boolean,
): Promise<boolean> {
  if (!(cause instanceof SaveError) || !DATA_ERROR.test(cause.code ?? "")) return false;
  const clean = storable(item);
  const base: IngestionInsert = {
    source_id: sourceId,
    source_type: clean.source_type,
    source_external_id: clean.source_external_id,
    external_url: clean.external_url,
    author_handle: clean.author_handle,
    text: clean.text,
    created_at: clean.created_at,
    status: stale ? "dropped_no_context" : HELD_STATUS,
  };
  const full = await admin.from("news_ingestions").insert({
    ...base,
    media: clean.media as unknown as Json,
    quoted: (clean.quoted as unknown as Json) ?? null,
    retweeted: (clean.retweeted as unknown as Json) ?? null,
    metadata: (clean.raw as Json) ?? {},
  });
  if (!full.error || full.error.code === "23505") return true;

  const bare = await admin
    .from("news_ingestions")
    .insert({ ...base, media: [], metadata: {} })
    .select("id")
    .single();
  if (bare.error || !bare.data) {
    if (bare.error?.code === "23505") return true;
    // The source now stays at this post until someone looks.
    const alert = await shouldEmailQueueFailure(admin, settings);
    if (alert.send) {
      await sendBeaconBriefFailureEmail({
        jobType: "unsaved_post",
        jobId: item.source_external_id,
        attempts: 1,
        error: cause.message.slice(0, 400),
        suppressedSince: alert.suppressedSince,
      });
    }
    return false;
  }
  if (!stale) await setAsideHeldPost(admin, settings, bare.data.id, cause.message);
  return true;
}

/** The oldest held posts of these sources. */
export async function loadHeldPosts(
  admin: Admin,
  sourceIds: string[],
  limit: number,
): Promise<Ingestion[]> {
  const { data, error } = await admin
    .from("news_ingestions")
    .select("*")
    .eq("status", HELD_STATUS)
    .in("source_id", sourceIds)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(Number.isFinite(limit) ? limit : HELD_PAGE);
  if (error) throw new Error(`could not read held posts: ${error.message}`);
  return data ?? [];
}

/** How many posts are held, or null when the count could not be read. */
export async function countHeldPosts(
  admin: Admin,
  sourceIds: string[],
): Promise<number | null> {
  const { count, error } = await admin
    .from("news_ingestions")
    .select("id", { count: "exact", head: true })
    .eq("status", HELD_STATUS)
    .in("source_id", sourceIds);
  return error ? null : (count ?? 0);
}

/** Rebuild the pipeline's view of a post from its held row. */
export function itemFromHeldRow(row: Ingestion): BeaconBriefSourceItem {
  const raw = (row.metadata ?? {}) as {
    created_at?: unknown;
    edit_history_tweet_ids?: unknown;
  };
  const chain = Array.isArray(raw.edit_history_tweet_ids)
    ? (raw.edit_history_tweet_ids as string[])
    : [];
  const isEdit = chain.length > 1 && chain[chain.length - 1] === row.source_external_id;
  const retweeted = (row.retweeted as unknown as BeaconBriefQuoted | null) ?? null;
  const refs = (row.metadata as { referenced_tweets?: Array<{ type?: string }> } | null)
    ?.referenced_tweets;
  const wasRetweet = !!refs?.some((r) => r.type === "retweeted");
  return {
    source_type: row.source_type as BeaconBriefSourceItem["source_type"],
    source_id: row.source_id,
    source_external_id: row.source_external_id,
    external_url: row.external_url ?? "",
    author_handle: row.author_handle ?? "",
    author_display_name: row.author_handle ?? "",
    text: row.text ?? "",
    media: (row.media as unknown as BeaconBriefMedia[] | null) ?? [],
    quoted: (row.quoted as unknown as BeaconBriefQuoted | null) ?? null,
    retweeted,
    retweet_unresolved: wasRetweet && !retweeted,
    is_native_edit: isEdit,
    edit_of_external_id: isEdit ? (chain[chain.length - 2] ?? null) : null,
    created_at: typeof raw.created_at === "string" ? raw.created_at : row.created_at,
    raw: row.metadata,
  };
}

/** Failed releases that were not the AI's doing before a post is set aside. */
const MAX_RELEASE_FAILURES = 3;

function releaseFailures(detail: Json | null): number {
  const n = (detail as { release_failures?: unknown } | null)?.release_failures;
  return typeof n === "number" ? n : 0;
}

/**
 * Take a held post that cannot be sorted out of the queue, so it does not block
 * the posts behind it. It is recorded in Moderation, where Retry puts it back,
 * and the owner is emailed through the failed-task throttle.
 */
export async function setAsideHeldPost(
  admin: Admin,
  settings: BeaconBriefSettings,
  ingestionId: string,
  message: string,
): Promise<void> {
  const error = message.slice(0, 400);
  const { data: changed, error: updateError } = await admin
    .from("news_ingestions")
    .update({
      status: "error",
      filter_detail: { stage: "categorize", error } as unknown as Json,
      processed_at: new Date().toISOString(),
    })
    .eq("id", ingestionId)
    .eq("status", HELD_STATUS)
    .select("id");
  // Nothing changed: the write failed, or another run already dealt with it.
  if (updateError || !changed || changed.length === 0) return;

  const { error: insertError } = await admin.from("beacon_brief_moderation").insert({
    ingestion_id: ingestionId,
    article_id: null,
    type: "failed_task",
    status: "pending",
    detail: { job_type: "categorize", error, attempts: 1 } as unknown as JsonColumn,
  });
  if (insertError) {
    // A set-aside post nobody can see would be lost, so it goes back in line.
    await admin
      .from("news_ingestions")
      .update({ status: HELD_STATUS, processed_at: null })
      .eq("id", ingestionId)
      .eq("status", "error");
    return;
  }
  await logBeaconBrief(admin, {
    stage: "error",
    level: "error",
    ingestionId,
    message: `held post set aside: ${error}`,
  });
  const alert = await shouldEmailQueueFailure(admin, settings);
  if (alert.send) {
    await sendBeaconBriefFailureEmail({
      jobType: "categorize",
      jobId: ingestionId,
      attempts: 1,
      error,
      suppressedSince: alert.suppressedSince,
    });
  }
}

/**
 * Count a failed release that the AI service had no part in (a database error,
 * say) on the row, and set the post aside at the third.
 */
export async function noteReleaseFailure(
  admin: Admin,
  settings: BeaconBriefSettings,
  row: Ingestion,
  message: string,
): Promise<void> {
  const failures = releaseFailures(row.filter_detail) + 1;
  if (failures >= MAX_RELEASE_FAILURES) {
    await setAsideHeldPost(admin, settings, row.id, message);
    return;
  }
  await admin
    .from("news_ingestions")
    .update({ filter_detail: { release_failures: failures } as unknown as Json })
    .eq("id", row.id)
    .eq("status", HELD_STATUS);
}

/** A claim older than this belongs to a run that died. */
const STALE_CLAIM_MINUTES = 10;

/**
 * Finish what a killed run left half done. A claimed row with no Relay goes
 * back to held, and is set aside the third time so it cannot break runs
 * forever. One whose Relay was written gets its links, its card if none was
 * queued, and its final status.
 *
 * A card has no age limit only for a post that was held back and never public
 * (the claim's held_back mark, set by the release and by a force push). The
 * mark lapses once its Relay has been public for 24 hours. Anything else over
 * 24 hours old gets no card. A post whose failed write is in
 * Moderation is not held again: it goes back to 'error' for its Retry.
 */
export async function reclaimStaleClaims(
  admin: Admin,
  settings: BeaconBriefSettings,
  sourceIds: string[],
): Promise<void> {
  const cutoff = new Date(Date.now() - STALE_CLAIM_MINUTES * 60_000).toISOString();
  const { data: rows } = await admin
    .from("news_ingestions")
    .select("id, is_revision, metadata, discord_message_id, filter_detail, ai_result, created_at")
    .eq("status", "processing")
    .in("source_id", sourceIds)
    .lt("processed_at", cutoff)
    .order("processed_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(100);

  for (const row of rows ?? []) {
    const { data: article, error: articleError } = await admin
      .from("beacon_brief_queue")
      .select("id")
      .eq("job_type", "article_write")
      .in("status", ["pending", "processing"])
      .filter("payload->>ingestion_id", "eq", row.id)
      .limit(1);
    if (articleError || (article && article.length > 0)) continue;

    const { data: relay, error: relayError } = await admin
      .from("relays")
      .select("id, status, discord_card_ingestion_id, created_at")
      .eq("ingestion_id", row.id)
      .maybeSingle();
    if (relayError) continue;

    if (!relay) {
      const { data: items, error: itemsError } = await admin
        .from("beacon_brief_moderation")
        .select("status, detail")
        .eq("ingestion_id", row.id)
        .eq("type", "failed_task");
      if (itemsError) continue;
      const unwritten = (items ?? []).some(
        (m) =>
          m.status !== "approved" &&
          (m.detail as { job_type?: unknown } | null)?.job_type === "relay_write",
      );
      if (unwritten) {
        await admin
          .from("news_ingestions")
          .update({ status: "error" })
          .eq("id", row.id)
          .eq("status", "processing")
          .lt("processed_at", cutoff);
        continue;
      }
      const posted = (row.metadata as { created_at?: unknown } | null)?.created_at;
      const failures = releaseFailures(row.filter_detail) + 1;
      const { data: held } = await admin
        .from("news_ingestions")
        .update({
          status: HELD_STATUS,
          processed_at: null,
          filter_detail: { release_failures: failures } as unknown as Json,
          ...(typeof posted === "string" ? { created_at: posted } : {}),
        })
        .eq("id", row.id)
        .eq("status", "processing")
        // Another run may have reclaimed and claimed it again since the read.
        .lt("processed_at", cutoff)
        .select("id");
      if (failures >= MAX_RELEASE_FAILURES && held && held.length > 0) {
        await setAsideHeldPost(
          admin,
          settings,
          row.id,
          `a run stopped on this post ${failures} times`,
        );
        continue;
      }
    } else {
      await linkRelay(admin, relay.id, row.ai_result);
      if (relay.status === "published" && !row.discord_message_id) {
        const posted = (row.metadata as { created_at?: unknown } | null)?.created_at;
        // Written is public: the mark holds only while the Relay is new.
        const owed =
          ((row.filter_detail as { held_back?: unknown } | null)?.held_back === true &&
            !isTooOldForCard(relay.created_at)) ||
          !isTooOldForCard(typeof posted === "string" ? posted : row.created_at);
        if (!owed) {
          await logBeaconBrief(admin, {
            stage: "discord_post",
            level: "warn",
            ingestionId: row.id,
            message: `relay ${relay.id} is too old for a card; none queued`,
          });
        } else if (!(await queueMissingCard(admin, row.id, relay))) {
          // Left claimed for the next run.
          continue;
        }
      }
      await admin
        .from("news_ingestions")
        .update({
          status: row.is_revision ? "revised" : "published",
          processed_at: new Date().toISOString(),
          // The held_back mark is spent once the post is finished.
          filter_detail: null,
        })
        .eq("id", row.id)
        .eq("status", "processing")
        .lt("processed_at", cutoff);
    }
    await logBeaconBrief(admin, {
      stage: "ingest",
      level: "warn",
      ingestionId: row.id,
      message: relay
        ? "finished a post an earlier run left half done"
        : "an earlier run stopped on this post; it is held again",
    });
  }
}

/** The player and team links writeRelay saves after the Relay itself. */
export async function linkRelay(admin: Admin, relayId: string, aiResult: Json | null): Promise<void> {
  const resolved = (
    aiResult as { resolved?: { playerIds?: string[]; teamIds?: string[] } } | null
  )?.resolved;
  const playerIds = resolved?.playerIds ?? [];
  const teamIds = resolved?.teamIds ?? [];
  if (playerIds.length > 0) {
    await admin.from("relay_players").upsert(
      playerIds.map((pid, i) => ({ relay_id: relayId, player_id: pid, is_primary: i === 0 })),
      { onConflict: "relay_id,player_id", ignoreDuplicates: true },
    );
  }
  if (teamIds.length > 0) {
    await admin.from("relay_teams").upsert(
      teamIds.map((tid) => ({ relay_id: relayId, team_id: tid })),
      { onConflict: "relay_id,team_id", ignoreDuplicates: true },
    );
  }
}

/** True when the card is queued, now or already. */
export async function queueMissingCard(
  admin: Admin,
  ingestionId: string,
  relay: { id: string; discord_card_ingestion_id: string | null; created_at: string },
): Promise<boolean> {
  if (relay.discord_card_ingestion_id) {
    return enqueueCardRefresh(admin, {
      hostIngestionId: relay.discord_card_ingestion_id,
      triggerIngestionId: ingestionId,
    });
  }
  const { data: jobs, error } = await admin
    .from("beacon_brief_queue")
    .select("id")
    .eq("job_type", "discord_post")
    .filter("payload->>ingestion_id", "eq", ingestionId)
    .limit(1);
  if (error) return false;
  if (jobs && jobs.length > 0) return true;
  const { error: insertError } = await admin.from("beacon_brief_queue").insert({
    job_type: "discord_post",
    // The Relay has been public since it was written, not since this job.
    payload: { ingestion_id: ingestionId, relay_id: relay.id, role_ids: [], public_since: relay.created_at },
    status: "pending",
    run_after: new Date().toISOString(),
  });
  return !insertError;
}