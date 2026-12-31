"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";
import { bustMemo } from "@/lib/memo-ttl";
import { clearBriefArticleCache } from "@/lib/beacon-brief/article-cache";
import { HAS_EDITIONS_MEMO_KEY } from "@/lib/sitemap/sections";
import { createAdminClient } from "@/lib/supabase/server";
import { approveDeletion, rejectDeletion } from "@/lib/beacon-brief/deletion";
import { forcePushFilteredPost } from "@/lib/beacon-brief/curate";
import { loadBeaconBriefSettings } from "@/lib/beacon-brief/settings";
import { deleteWebhookMessage } from "@/lib/discord";
import {
  dismissReferenceMatch,
  resolveReferenceMatch,
} from "@/lib/beacon-brief/match-resolution";
import {
  retryFailedTask,
  skipFailedTask,
} from "@/lib/beacon-brief/failed-task-resolution";

export type ActionResult = { ok: true; warning?: string } | { ok: false; error: string };
const fail = (error: string): ActionResult => ({ ok: false, error });

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "category"
  );
}

const BB = "/admin/beacon-brief";

// -------- Sources --------

export async function createSource(
  adminLabel: string,
  sourceType: string,
  handle: string,
): Promise<ActionResult> {
  await requireAdmin(`${BB}/sources`);
  const admin = createAdminClient();
  const label = adminLabel.trim();
  const h = handle.replace(/^@/, "").trim();
  if (!label || !h) return fail("Label and handle are required.");
  if (sourceType !== "x") return fail("Unsupported source type.");
  const { error } = await admin
    .from("news_sources")
    .insert({ admin_label: label, source_type: sourceType, handle: h });
  if (error) return fail(error.message);
  revalidatePath(`${BB}/sources`);
  return { ok: true };
}

export async function updateSource(
  id: string,
  adminLabel: string,
  handle: string,
): Promise<ActionResult> {
  await requireAdmin(`${BB}/sources`);
  const admin = createAdminClient();
  const label = adminLabel.trim();
  const h = handle.replace(/^@/, "").trim();
  if (!label || !h) return fail("Label and handle are required.");
  const { data: current, error: readError } = await admin
    .from("news_sources")
    .select("handle")
    .eq("id", id)
    .maybeSingle();
  if (readError || !current)
    return fail("The current source could not be read, so nothing was saved. Try again.");
  // Only a new handle invalidates the resolved account id and cursor. Clearing
  // them on a label edit skips every post since the last run. X handles are not
  // case sensitive.
  const newHandle = current.handle.toLowerCase() !== h.toLowerCase();
  const { error } = await admin
    .from("news_sources")
    .update({
      admin_label: label,
      handle: h,
      ...(newHandle ? { external_account_id: null, last_cursor: null } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return fail(error.message);
  revalidatePath(`${BB}/sources`);
  return { ok: true };
}

export async function toggleSource(
  id: string,
  isActive: boolean,
): Promise<ActionResult> {
  await requireAdmin(`${BB}/sources`);
  const admin = createAdminClient();
  const { error } = await admin
    .from("news_sources")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return fail(error.message);
  revalidatePath(`${BB}/sources`);
  return { ok: true };
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Delete a source that never produced a Relay. The delete cascades to the
 * source's ingestions and from there to their Relays, which are published
 * pages, so a source with any Relay is refused (Deactivate stops new posts).
 */
export async function deleteSource(id: string): Promise<ActionResult> {
  await requireAdmin(`${BB}/sources`);
  if (typeof id !== "string" || !UUID_RE.test(id))
    return fail("That source was not found.");
  const admin = createAdminClient();
  const { count, error: countError } = await admin
    .from("relays")
    .select("id, news_ingestions!relays_ingestion_id_fkey!inner(source_id)", {
      count: "exact",
      head: true,
    })
    .eq("news_ingestions.source_id", id);
  // A failed or missing count is not zero.
  if (countError || count === null)
    return fail(
      "Could not check whether this source has Relays, so it was not deleted. Try again.",
    );
  if (count > 0)
    return fail(
      count === 1
        ? "This source was not deleted. 1 Relay came from it, and deleting it would remove that published page. Use Deactivate instead."
        : `This source was not deleted. ${count} Relays came from it, and deleting it would remove those published pages. Use Deactivate instead.`,
    );
  const { error } = await admin.from("news_sources").delete().eq("id", id);
  if (error) {
    console.error("deleteSource failed:", error.message);
    return fail("The source could not be deleted. Try again.");
  }
  revalidatePath(`${BB}/sources`);
  return { ok: true };
}

// -------- Categories --------

export async function createCategory(
  name: string,
  description: string,
  discordRoleIds: string[],
  displayOrder: number,
): Promise<ActionResult> {
  await requireAdmin(`${BB}/categories`);
  const admin = createAdminClient();
  const n = name.trim();
  if (!n) return fail("Name is required.");
  const { error } = await admin.from("news_categories").insert({
    name: n,
    slug: slugify(n),
    description: description.trim() || null,
    discord_role_ids: discordRoleIds.map((r) => r.trim()).filter(Boolean),
    display_order: Number.isFinite(displayOrder) ? displayOrder : 0,
  });
  if (error) return fail(error.message);
  revalidatePath(`${BB}/categories`);
  return { ok: true };
}

export async function updateCategory(
  id: string,
  name: string,
  description: string,
  discordRoleIds: string[],
  displayOrder: number,
): Promise<ActionResult> {
  await requireAdmin(`${BB}/categories`);
  const admin = createAdminClient();
  const n = name.trim();
  if (!n) return fail("Name is required.");
  const { error } = await admin
    .from("news_categories")
    .update({
      name: n,
      description: description.trim() || null,
      discord_role_ids: discordRoleIds.map((r) => r.trim()).filter(Boolean),
      display_order: Number.isFinite(displayOrder) ? displayOrder : 0,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return fail(error.message);
  clearBriefArticleCache();
  revalidatePath(`${BB}/categories`);
  return { ok: true };
}

export async function toggleCategory(
  id: string,
  isActive: boolean,
): Promise<ActionResult> {
  await requireAdmin(`${BB}/categories`);
  const admin = createAdminClient();
  const { error } = await admin
    .from("news_categories")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return fail(error.message);
  revalidatePath(`${BB}/categories`);
  return { ok: true };
}

export async function deleteCategory(id: string): Promise<ActionResult> {
  await requireAdmin(`${BB}/categories`);
  const admin = createAdminClient();
  const { error } = await admin.from("news_categories").delete().eq("id", id);
  if (error) return fail(error.message);
  clearBriefArticleCache();
  revalidatePath(`${BB}/categories`);
  return { ok: true };
}

// -------- Articles --------

/**
 * Refresh the public pages that show an article. Without it a change waits for
 * each page's own revalidate window.
 */
function revalidateArticle(slug: string) {
  revalidatePath("/brief");
  revalidatePath("/brief/editions");
  revalidatePath(`/brief/${slug}`);
  revalidatePath("/brief/rss.xml");
}

/** The stored row an edit here has to respect. */
async function readArticleForEdit(
  admin: ReturnType<typeof createAdminClient>,
  id: string,
) {
  const { data, error } = await admin
    .from("articles")
    .select("article_type, status, published_at, slug")
    .eq("id", id)
    .maybeSingle();
  if (error) console.error("article read failed:", error.message);
  return { current: data, failed: Boolean(error) };
}

const UNREAD_ARTICLE =
  "Could not read this article, so nothing was saved. Try again.";

/**
 * Save an article's words and status. A Brief is refused: only the Brief desk
 * approves one, and its public page is drawn from the edition, not from these
 * fields. published_at is written only when an article goes live with no date
 * stored, so an edit never moves it up as new.
 */
export async function updateArticleContent(
  id: string,
  fields: {
    title: string;
    meta_description: string;
    tl_dr: string;
    content_md: string;
    status: string;
  },
): Promise<ActionResult> {
  await requireAdmin(`${BB}/articles`);
  const admin = createAdminClient();
  if (!fields.title.trim()) return fail("Title is required.");
  if (!["draft", "published", "archived"].includes(fields.status))
    return fail("Invalid status.");
  const { current, failed } = await readArticleForEdit(admin, id);
  if (failed) return fail(UNREAD_ARTICLE);
  if (!current) return fail("That article was not found.");
  if (current.article_type === "brief")
    return fail(
      "This is a Brief, so nothing was saved. Edit and approve it on the Brief desk.",
    );
  const now = new Date().toISOString();
  const goingLive = fields.status === "published" && !current.published_at;
  const { error } = await admin
    .from("articles")
    .update({
      title: fields.title.trim(),
      meta_description: fields.meta_description.trim() || null,
      tl_dr: fields.tl_dr.trim() || null,
      content_md: fields.content_md,
      status: fields.status,
      ...(goingLive ? { published_at: now } : {}),
      last_updated: now,
    })
    .eq("id", id);
  if (error) return fail(error.message);
  clearBriefArticleCache();
  revalidatePath(`${BB}/articles`);
  if (current.status === "published" || fields.status === "published")
    revalidateArticle(current.slug);
  return { ok: true };
}

/**
 * Take a live Brief off the public site. This is the one status change a Brief
 * can have here: the desk archives rejected editions only. published_at stays.
 */
export async function archiveBriefArticle(id: string): Promise<ActionResult> {
  await requireAdmin(`${BB}/articles`);
  if (typeof id !== "string" || !UUID_RE.test(id))
    return fail("That article was not found.");
  const admin = createAdminClient();
  const { current, failed } = await readArticleForEdit(admin, id);
  if (failed) return fail(UNREAD_ARTICLE);
  if (!current) return fail("That article was not found.");
  if (current.article_type !== "brief" || current.status !== "published")
    return fail("Only a published Brief can be archived here.");
  const { data: archived, error } = await admin
    .from("articles")
    .update({ status: "archived", last_updated: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "published")
    .select("id");
  if (error) return fail(error.message);
  if (!archived || archived.length === 0)
    return fail("This Brief changed before it could be archived. Reload the page.");
  clearBriefArticleCache();
  revalidatePath(`${BB}/articles`);
  revalidateArticle(current.slug);
  revalidateTag("home");
  bustMemo(HAS_EDITIONS_MEMO_KEY);
  return { ok: true };
}

export async function updateArticleAssignments(
  id: string,
  categoryId: string | null,
  tags: string[],
  playerIds: string[],
  teamIds: string[],
): Promise<ActionResult> {
  await requireAdmin(`${BB}/articles`);
  const admin = createAdminClient();

  const { error: aErr } = await admin
    .from("articles")
    .update({
      category_id: categoryId,
      tags: tags.map((t) => t.trim()).filter(Boolean),
      last_updated: new Date().toISOString(),
    })
    .eq("id", id);
  if (aErr) return fail(aErr.message);
  // Here, not at the end: a failed link write below still leaves this one saved.
  clearBriefArticleCache();

  // Replace the player/team join sets.
  await admin.from("article_players").delete().eq("article_id", id);
  if (playerIds.length > 0) {
    const { error } = await admin
      .from("article_players")
      .insert(playerIds.map((pid) => ({ article_id: id, player_id: pid })));
    if (error) return fail(error.message);
  }
  await admin.from("article_teams").delete().eq("article_id", id);
  if (teamIds.length > 0) {
    const { error } = await admin
      .from("article_teams")
      .insert(teamIds.map((tid) => ({ article_id: id, team_id: tid })));
    if (error) return fail(error.message);
  }
  revalidatePath(`${BB}/articles`);
  return { ok: true };
}

export type DeleteArticleResult =
  | { ok: true; warning?: string }
  | { ok: false; error: string };

/** Resolve a Discord webhook URL by id. Ignores is_active: an admin may still
 *  need to delete a message posted through a webhook later marked inactive. */
async function resolveWebhookUrl(
  admin: ReturnType<typeof createAdminClient>,
  webhookId: string | null,
): Promise<string | null> {
  if (!webhookId) return null;
  const { data } = await admin
    .from("discord_webhooks")
    .select("url")
    .eq("id", webhookId)
    .maybeSingle();
  return data?.url ?? null;
}

/**
 * Permanently delete an article and everything tied to it. Player/team links and
 * revision history cascade with the row. The linked source-post ingestion is KEPT
 * but marked status='deleted' (it is the dedup guard that stops the same source
 * post from being re-ingested into a fresh article). Pending queue jobs and
 * moderation rows for that ingestion are removed so nothing points at a gone
 * article. When deleteDiscordPost is set, the linked Discord message is deleted
 * too; if that fails the article is STILL deleted and a warning is returned.
 */
export async function deleteArticle(
  articleId: string,
  options: { deleteDiscordPost: boolean },
): Promise<DeleteArticleResult> {
  await requireAdmin(`${BB}/articles`);
  const admin = createAdminClient();

  // The source-post ingestion(s) that produced this article carry the Discord
  // message id + webhook id.
  const { data: ingestions } = await admin
    .from("news_ingestions")
    .select("id, discord_message_id, discord_webhook_id")
    .eq("article_id", articleId);
  const ingestionIds = (ingestions ?? []).map((i) => i.id);

  let discordWarning: string | undefined;
  let discordCleared = false;
  if (options.deleteDiscordPost) {
    const targets = (ingestions ?? []).filter((i) => i.discord_message_id);
    if (targets.length > 0) {
      const settings = await loadBeaconBriefSettings(admin);
      let allOk = true;
      for (const t of targets) {
        const url = await resolveWebhookUrl(
          admin,
          t.discord_webhook_id ?? settings.webhookId,
        );
        const res = url
          ? await deleteWebhookMessage(url, t.discord_message_id as string)
          : null;
        if (!res || !res.ok) allOk = false;
      }
      discordCleared = allOk;
      if (!allOk)
        discordWarning =
          "Article deleted, but the Discord post could not be deleted. Remove it manually if needed.";
    }
  }

  // Delete the article: cascades article_players, article_teams, article_revisions.
  const { error: delErr } = await admin
    .from("articles")
    .delete()
    .eq("id", articleId);
  if (delErr) return { ok: false, error: delErr.message };
  clearBriefArticleCache();

  // Remove anything that still points at the now-deleted article's ingestion.
  for (const id of ingestionIds) {
    await admin
      .from("beacon_brief_queue")
      .delete()
      .filter("payload->>ingestion_id", "eq", id);
  }
  if (ingestionIds.length > 0) {
    await admin
      .from("beacon_brief_moderation")
      .delete()
      .in("ingestion_id", ingestionIds);
    // Keep the source-post record (dedup guard + audit), mark it deleted, and when
    // the Discord post was removed drop the now-stale message pointers.
    const update: {
      status: string;
      discord_message_id?: null;
      discord_webhook_id?: null;
    } = { status: "deleted" };
    if (discordCleared) {
      update.discord_message_id = null;
      update.discord_webhook_id = null;
    }
    await admin.from("news_ingestions").update(update).in("id", ingestionIds);
  }

  revalidatePath(`${BB}/articles`);
  return discordWarning ? { ok: true, warning: discordWarning } : { ok: true };
}

export interface PlayerOption {
  id: string;
  full_name: string;
  position: string | null;
  team: string | null;
}

/** Search players by name for the article player picker (admin only). */
export async function searchPlayers(query: string): Promise<PlayerOption[]> {
  await requireAdmin(`${BB}/articles`);
  const admin = createAdminClient();
  const q = query.replace(/[(),*%]/g, " ").trim();
  if (q.length < 2) return [];
  const { data } = await admin
    .from("players")
    .select("id, full_name, position, team")
    .ilike("full_name", `%${q}%`)
    .limit(15);
  return (data ?? []) as PlayerOption[];
}

export interface ArticleDetail {
  players: { id: string; full_name: string }[];
  teams: { id: string; abbreviation: string }[];
  revisions: {
    revision_number: number;
    title: string | null;
    change_summary: string | null;
    created_at: string;
  }[];
}

/** Lazy-load an article's linked players/teams + revision history for the editor. */
export async function getArticleDetail(
  articleId: string,
): Promise<ArticleDetail> {
  await requireAdmin(`${BB}/articles`);
  const admin = createAdminClient();
  const [players, teams, revisions] = await Promise.all([
    admin
      .from("article_players")
      .select("players(id, full_name)")
      .eq("article_id", articleId),
    admin
      .from("article_teams")
      .select("nfl_teams(id, abbreviation)")
      .eq("article_id", articleId),
    admin
      .from("article_revisions")
      .select("revision_number, title, change_summary, created_at")
      .eq("article_id", articleId)
      .order("revision_number", { ascending: false }),
  ]);
  return {
    players: (players.data ?? [])
      .map(
        (r) =>
          (r as { players?: { id: string; full_name: string } | null }).players,
      )
      .filter((p): p is { id: string; full_name: string } => Boolean(p)),
    teams: (teams.data ?? [])
      .map(
        (r) =>
          (r as { nfl_teams?: { id: string; abbreviation: string } | null })
            .nfl_teams,
      )
      .filter((t): t is { id: string; abbreviation: string } => Boolean(t)),
    revisions: (revisions.data ?? []) as ArticleDetail["revisions"],
  };
}

// -------- Logs --------

function jsonText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

/**
 * Lazy-load one log row's request/response jsonb on demand (when the admin
 * expands the disclosure). The logs list query never selects these payloads, so
 * a page of 100 rows never ships up to 200 large blobs the admin may not open.
 */
export async function getBeaconBriefLogPayload(
  id: string,
): Promise<{ request: string | null; response: string | null }> {
  await requireAdmin(`${BB}/logs`);
  const admin = createAdminClient();
  const { data } = await admin
    .from("beacon_brief_logs")
    .select("request_payload, response_payload")
    .eq("id", id)
    .maybeSingle();
  return {
    request: jsonText(data?.request_payload),
    response: jsonText(data?.response_payload),
  };
}

// -------- Moderation --------

export async function approveModeration(id: string): Promise<ActionResult> {
  const { userId } = await requireAdmin(`${BB}/moderation`);
  const admin = createAdminClient();
  let warning: string | undefined;
  try {
    ({ warning } = await approveDeletion(admin, id, userId));
  } catch (err) {
    return fail(err instanceof Error ? err.message : "approve failed");
  }
  revalidatePath(`${BB}/moderation`);
  return { ok: true, ...(warning ? { warning } : {}) };
}

export async function rejectModeration(id: string): Promise<ActionResult> {
  const { userId } = await requireAdmin(`${BB}/moderation`);
  const admin = createAdminClient();
  try {
    await rejectDeletion(admin, id, userId);
  } catch (err) {
    return fail(err instanceof Error ? err.message : "reject failed");
  }
  revalidatePath(`${BB}/moderation`);
  return { ok: true };
}

/** Resolve a player_match/team_match: link the chosen player/team to the article. */
export async function resolveMatch(
  moderationId: string,
  chosenId: string,
): Promise<ActionResult> {
  const { userId } = await requireAdmin(`${BB}/moderation`);
  const admin = createAdminClient();
  try {
    await resolveReferenceMatch(admin, moderationId, chosenId, userId);
  } catch (err) {
    return fail(err instanceof Error ? err.message : "resolve failed");
  }
  revalidatePath(`${BB}/moderation`);
  return { ok: true };
}

/** Dismiss a player_match/team_match without linking anything. */
export async function dismissMatch(
  moderationId: string,
): Promise<ActionResult> {
  const { userId } = await requireAdmin(`${BB}/moderation`);
  const admin = createAdminClient();
  try {
    await dismissReferenceMatch(admin, moderationId, userId);
  } catch (err) {
    return fail(err instanceof Error ? err.message : "dismiss failed");
  }
  revalidatePath(`${BB}/moderation`);
  return { ok: true };
}

/** Retry a failed_task: redoes the one step that failed. */
export async function retryModerationTask(
  moderationId: string,
): Promise<ActionResult> {
  const { userId } = await requireAdmin(`${BB}/moderation`);
  const admin = createAdminClient();
  let warning: string | undefined;
  try {
    ({ warning } = await retryFailedTask(admin, moderationId, userId));
  } catch (err) {
    return fail(err instanceof Error ? err.message : "retry failed");
  }
  revalidatePath(`${BB}/moderation`);
  return { ok: true, ...(warning ? { warning } : {}) };
}

/** Skip a failed_task: the job stays failed; the row closes with no retry. */
export async function skipModerationTask(
  moderationId: string,
): Promise<ActionResult> {
  const { userId } = await requireAdmin(`${BB}/moderation`);
  const admin = createAdminClient();
  try {
    await skipFailedTask(admin, moderationId, userId);
  } catch (err) {
    return fail(err instanceof Error ? err.message : "skip failed");
  }
  revalidatePath(`${BB}/moderation`);
  return { ok: true };
}

// -------- Filtered review queue --------

const FILTERED = `${BB}/filtered`;

/**
 * Force a filtered post back through the pipeline. Bypasses both filter gates so
 * it cannot loop back into filtered: classifies if needed, then enqueues the
 * Discord post and (when it meets the context threshold) the article.
 */
export async function forcePushFiltered(
  ingestionId: string,
): Promise<ActionResult> {
  await requireAdmin(FILTERED);
  const admin = createAdminClient();
  let warning: string | undefined;
  try {
    const res = await forcePushFilteredPost(admin, ingestionId);
    if (!res.ok) return fail(res.error ?? "force push failed");
    warning = res.warning;
  } catch (err) {
    return fail(err instanceof Error ? err.message : "force push failed");
  }
  revalidatePath(FILTERED);
  return { ok: true, ...(warning ? { warning } : {}) };
}

/**
 * Permanently delete a filtered post from the system. Guarded to status
 * 'filtered' so it can never remove a live article's ingestion: the delete runs
 * FIRST and only if it actually removed a filtered row do we clean up any stray
 * queue jobs, so a mistaken non-filtered id can never drop a live post's pending
 * jobs. Moderation rows cascade and logs keep with their ingestion_id set null.
 */
export async function deleteFilteredPost(
  ingestionId: string,
): Promise<ActionResult> {
  await requireAdmin(FILTERED);
  const admin = createAdminClient();
  const { data: deleted, error } = await admin
    .from("news_ingestions")
    .delete()
    .eq("id", ingestionId)
    .eq("status", "filtered")
    .select("id");
  if (error) return fail(error.message);
  if (!deleted || deleted.length === 0)
    return fail("Post not found or not in the filtered state.");
  // The deleted post was confirmed filtered (so it enqueued nothing), but clean
  // up defensively now that we know the id resolved to a filtered row.
  await admin
    .from("beacon_brief_queue")
    .delete()
    .filter("payload->>ingestion_id", "eq", ingestionId);
  revalidatePath(FILTERED);
  return { ok: true };
}
