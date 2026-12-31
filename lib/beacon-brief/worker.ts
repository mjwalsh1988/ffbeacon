/**
 * The Beacon Brief queue worker (runs every minute).
 *
 * Claims pending jobs atomically via bb_claim_jobs (FOR UPDATE SKIP LOCKED) so
 * overlapping runs never collide, then executes them:
 *   - discord_post / discord_patch: post or edit the Discord message (skipped in
 *     shadow mode), capped per run to stay under the webhook rate limit.
 *   - article_write: 2-step (web-search research when enabled, then strict
 *     structuring) to create or rewrite the article, link players/teams, and
 *     snapshot a revision.
 *   - deletion_sweep: re-verify every published post whose next tapered
 *     checkpoint has passed, batched 100 ids per request. One sweep in flight at
 *     a time, scheduled by ensureDeletionSweepScheduled below.
 *   - deletion_check: legacy per-article job, retired on sight. See ./deletion.ts.
 * On error/429 it backs off (run_after pushed out, attempts++); after the
 * configured max attempts the job is marked failed, a moderation row opens, and
 * an admin email goes out subject to the cooldown in ./health.ts.
 */

import { randomBytes } from "node:crypto";
import { revalidateTag } from "next/cache";
import { clearBriefArticleCache } from "./article-cache";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import { isDiscordWebhookUrl } from "@/lib/discord-webhook-url";
import type { JsonColumn } from "@/lib/json-column";
import { submitIndexNow } from "@/lib/indexnow";
import { SITE } from "@/lib/site";
import {
  deleteWebhookMessage,
  discordAssetOrigin,
  patchWebhookMessage,
  postWebhookMessage,
  type DiscordAttachment,
  type DiscordEmbed,
  type DiscordMessageInput,
} from "@/lib/discord";
import { logBeaconBrief, runStructuredCall, runWebSearchResearch } from "./ai";
import { loadBeaconBriefSettings, type BeaconBriefSettings } from "./settings";
import {
  sendBeaconBriefFailureEmail,
  sendBeaconBriefVolumeCapEmail,
} from "./email";
import { runDeletionSweep } from "./deletion";
import { shouldEmailQueueFailure, shouldEmailVolumeCap } from "./health";
import {
  eligibleMergeCandidates,
  findExactEventMatch,
  findFollowupTarget,
  loadFollowupCandidates,
  loadOverlapCandidates,
  mergeBlockedByTier,
  type FollowupCandidate,
  type PostSubject,
} from "./followup";
import { postAddsNewInformation } from "./merge";
import { slugify } from "./slug";
import {
  researchPrecheck,
  verdictAllowsSkip,
  type ResearchGateVerdict,
} from "./research-gate";
import { checkArticleVolume } from "./volume-guard";
import { buildBriefCard } from "./brief-card";
import { draftSchema } from "@/lib/brief-desk/draft-schema";
import { parseEditionMetadata } from "@/lib/brief-desk/edition-metadata";
import { formatPeriod, formatsPhrase, periodChipLabel } from "@/lib/brief-desk/period";
import {
  renderCombinedRelayEmbed,
  renderRetractedDiscordText,
  type CardRelayInput,
  type CombinedCardEmbed,
} from "@/lib/relays/render";
import { isTooOldForCard, loadCardUpdates, pendingDiscordPost } from "@/lib/relays/threads";
import { parseRelayFacts, type RelayRow } from "@/lib/relays/types";
import { loadRelayForIngestion } from "@/lib/relays/write";
import { chooseCardMediaIndex, discordSnowflakeTimeMs } from "./thread";
import type {
  ArticleResult,
  BeaconBriefMedia,
  BeaconBriefQuoted,
  QueueJobPayload,
  RevisionRewriteResult,
} from "./types";

type Admin = SupabaseClient<Database>;
type QueueRow = Database["public"]["Tables"]["beacon_brief_queue"]["Row"];
type Ingestion = Database["public"]["Tables"]["news_ingestions"]["Row"];

const ARTICLE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "title",
    "slug",
    "meta_description",
    "tl_dr",
    "body_md",
    "fantasy_impact",
    "no_impact_reason",
  ],
  properties: {
    title: { type: "string" },
    slug: { type: "string" },
    meta_description: { type: "string" },
    tl_dr: { type: "string" },
    body_md: { type: "string" },
    fantasy_impact: { type: "boolean" },
    no_impact_reason: { type: "string" },
  },
} as const;

const REWRITE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "meta_description", "tl_dr", "body_md", "change_summary"],
  properties: {
    title: { type: "string" },
    meta_description: { type: "string" },
    tl_dr: { type: "string" },
    body_md: { type: "string" },
    change_summary: { type: "string" },
  },
} as const;

const RESEARCH_GATE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["needs_research", "reason"],
  properties: {
    needs_research: { type: "boolean" },
    reason: { type: "string" },
  },
} as const;

interface WorkerSummary {
  claimed: number;
  done: number;
  retried: number;
  failed: number;
  reaped: number;
  released: number;
  /** Jobs put back to wait on a story post, with no attempt spent. */
  deferred?: number;
  skipped?: boolean;
  reason?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function isDiscordJob(jobType: string): boolean {
  return jobType === "discord_post" || jobType === "discord_patch";
}

/**
 * How much the post actually says on its own, ignoring links and handles.
 *
 * A quote-tweet whose own text is "Worst part of training camp:" carries a link and a
 * fragment. Once the URL is stripped there are 26 characters of content, and they do
 * not name a player, an event, or a team.
 */
function substantiveTextLength(
  parts: Array<string | null | undefined>,
): number {
  return parts
    .filter(Boolean)
    .join(" ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[@#]\w+/g, " ")
    .replace(/\s+/g, " ")
    .trim().length;
}

/**
 * Below this, a post is a fragment rather than a report. Deliberately low: the aim is
 * to catch "Worst part of training camp:" and a bare headline, not to second-guess a
 * short but complete sentence like "Jonathan Taylor officially has signed his two-year
 * extension." (62 characters, and it says who and what).
 */
const MIN_SUBSTANTIVE_POST_CHARS = 60;

/**
 * The article a colliding slug already belongs to, when the collision looks like a
 * duplicate rather than a coincidence.
 */
interface SlugCollision {
  article_id: string;
  title: string;
  slug: string;
}

/**
 * Resolve the slug for a new article, and report a collision that looks like a
 * duplicate.
 *
 * A slug collision is the strongest duplicate signal the pipeline has. The writer
 * independently reached for the same handful of words, from the same event, about the
 * same player. Until migration 0177 this was treated as a naming inconvenience: it
 * appended five random hex characters and published. Every one of those suffixes in
 * the database marks a duplicate the system detected and then released.
 *
 *   peter-skoronski-extension-titans-c6e5c
 *   jahmyr-gibbs-record-rb-contract-lions-11d5c
 *   jonathan-taylor-colts-extension-a38a2
 *
 * The suffix is still correct for a genuine coincidence, two unrelated stories that
 * happen to compress to the same words, so it stays. What changes is that the caller
 * is told when the collision shares a subject with a live article inside the merge
 * window, which is not a coincidence and should be merged instead of published.
 */
async function resolveSlug(
  admin: Admin,
  base: string,
  opts: { playerIds: string[]; windowHours: number },
): Promise<{ slug: string; collision: SlugCollision | null }> {
  const slug = slugify(base);
  const { data: existing } = await admin
    .from("articles")
    .select("id, title, slug, created_at, status")
    .eq("slug", slug)
    .maybeSingle();
  if (!existing) return { slug, collision: null };

  const suffix = randomBytes(4).toString("hex").slice(0, 5);
  const suffixed = `${slug}-${suffix}`;

  const hours = opts.windowHours > 0 ? opts.windowHours : 72;
  const fresh =
    Date.now() - new Date(existing.created_at).getTime() < hours * 3_600_000;
  const live = existing.status === "published" || existing.status === "draft";
  if (!fresh || !live || opts.playerIds.length === 0) {
    return { slug: suffixed, collision: null };
  }

  // Shares a subject? Then this is the same story wearing a different sentence.
  const { data: shared } = await admin
    .from("article_players")
    .select("player_id")
    .eq("article_id", existing.id)
    .in("player_id", opts.playerIds)
    .limit(1);
  if (!shared || shared.length === 0)
    return { slug: suffixed, collision: null };

  return {
    slug: suffixed,
    collision: {
      article_id: existing.id,
      title: existing.title ?? "",
      slug: existing.slug,
    },
  };
}

function resolvedFrom(ingestion: Ingestion): {
  categoryId: string | null;
  playerIds: string[];
  teamIds: string[];
  roleIds: string[];
  tags: string[];
  categorySlug: string | null;
} {
  const ai = (ingestion.ai_result ?? {}) as Record<string, unknown>;
  const resolved = (ai.resolved ?? {}) as Record<string, unknown>;
  return {
    categoryId: (resolved.categoryId as string) ?? null,
    playerIds: Array.isArray(resolved.playerIds)
      ? (resolved.playerIds as string[])
      : [],
    teamIds: Array.isArray(resolved.teamIds)
      ? (resolved.teamIds as string[])
      : [],
    roleIds: Array.isArray(resolved.roleIds)
      ? (resolved.roleIds as string[])
      : [],
    tags: Array.isArray(ai.tags) ? (ai.tags as string[]) : [],
    categorySlug: (ai.category_slug as string) ?? null,
  };
}

// FF Beacon brand purple (#A855F7) as the card's left-bar accent.
const BEACON_CARD_COLOR = 0xa855f7;
// Title shown when a post has no AI-suggested headline yet.
const DEFAULT_DISCORD_TITLE = "News Update";
// Discord allows up to 10 files; X posts carry at most 4 media.
const MAX_DISCORD_ATTACHMENTS = 4;
// Cap per-image bytes well under Discord's upload limit (twitter images are small).
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const MEDIA_FETCH_TIMEOUT_MS = 10_000;

/** The headline for the Discord card: the AI-suggested title, or a default. */
function articleTitleFor(ingestion: Ingestion): string {
  const ai = (ingestion.ai_result ?? {}) as Record<string, unknown>;
  const t =
    typeof ai.suggested_title === "string" ? ai.suggested_title.trim() : "";
  return t || DEFAULT_DISCORD_TITLE;
}

/** Map a content-type to a file extension for the uploaded attachment name. */
function extForContentType(contentType: string): string {
  if (contentType.includes("png")) return "png";
  if (contentType.includes("gif")) return "gif";
  if (contentType.includes("webp")) return "webp";
  return "jpg";
}

/**
 * Download one media URL into an uploadable attachment. Images only (videos and
 * gifs resolve to their thumbnail image at ingest time). Returns null on any
 * failure, an oversized file, or a non-image response so a bad URL never blocks
 * the post.
 */
async function fetchMediaAttachment(
  url: string,
  index: number,
): Promise<DiscordAttachment | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(MEDIA_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const contentType = (
      res.headers.get("content-type") ?? "image/jpeg"
    ).toLowerCase();
    if (!contentType.startsWith("image/")) return null;
    const data = new Uint8Array(await res.arrayBuffer());
    if (data.byteLength === 0 || data.byteLength > MAX_ATTACHMENT_BYTES)
      return null;
    return {
      filename: `media-${index + 1}.${extForContentType(contentType)}`,
      data,
      contentType,
    };
  } catch {
    return null;
  }
}

/**
 * Order the candidate images for the Discord card before the attachment cap is
 * applied. The post's primary content leads (for a retweet that is the retweeted
 * original's media; for everything else the post's own media), then the referenced
 * (quoted/retweeted) context media. When BOTH primary and context media exist, one
 * cap slot is reserved for the first context image so a quote that piles on its own
 * images cannot crowd out the original's picture (F3). Deduped by URL, order
 * preserved. Returns the full ordered list (not truncated) so the caller can fall
 * through to later candidates if an earlier download fails.
 */
export function orderMediaForDiscord(
  own: BeaconBriefMedia[],
  quotedMedia: BeaconBriefMedia[],
  retweetedMedia: BeaconBriefMedia[],
  isRetweet: boolean,
  cap: number,
): BeaconBriefMedia[] {
  const primary = isRetweet ? retweetedMedia : own;
  const context = isRetweet ? own : [...quotedMedia, ...retweetedMedia];
  const reserve = primary.length > 0 && context.length > 0 ? 1 : 0;
  const lead = Math.max(0, cap - reserve);
  const ordered = [
    ...primary.slice(0, lead),
    ...context,
    ...primary.slice(lead),
  ];
  const out: BeaconBriefMedia[] = [];
  const seen = new Set<string>();
  for (const m of ordered) {
    if (!m?.url || seen.has(m.url)) continue;
    seen.add(m.url);
    out.push(m);
  }
  return out;
}

/**
 * Fetch a post's images as Discord attachments, capped at MAX_DISCORD_ATTACHMENTS.
 * Ordering (own + quoted/retweeted context, with a reserved context slot) comes
 * from orderMediaForDiscord so a retweet or quote of an image post still carries
 * the right picture.
 */
async function buildMediaAttachments(
  ingestion: Ingestion,
): Promise<DiscordAttachment[]> {
  const own = (ingestion.media ?? []) as unknown as BeaconBriefMedia[];
  const quoted = ingestion.quoted as unknown as BeaconBriefQuoted | null;
  const retweeted = ingestion.retweeted as unknown as BeaconBriefQuoted | null;
  const ordered = orderMediaForDiscord(
    own,
    quoted?.media ?? [],
    retweeted?.media ?? [],
    retweeted !== null,
    MAX_DISCORD_ATTACHMENTS,
  );
  const out: DiscordAttachment[] = [];
  for (const m of ordered) {
    if (out.length >= MAX_DISCORD_ATTACHMENTS) break;
    if (!m.url) continue;
    const att = await fetchMediaAttachment(m.url, out.length);
    if (att) out.push(att);
  }
  return out;
}

/**
 * Build the Discord message as a branded card: role mentions (the only pinging
 * content) above a purple-accented embed carrying the headline + post text, an
 * optional quoted/retweeted embed, and the post's images as real file
 * attachments. The card's title bar makes back-to-back posts easy to tell apart.
 * The direct link to the source post is deliberately omitted.
 */
function buildDiscordMessage(
  ingestion: Ingestion,
  roleIds: string[],
  attachments: DiscordAttachment[],
): DiscordMessageInput {
  // Mentions live in content so they actually ping; nothing else goes here.
  const content = roleIds.map((id) => `<@&${id}>`).join(" ");

  const bodyText = (ingestion.text ?? "").trim();

  // Attribution: a retweet shows the original author (with the relaying source in
  // parentheses) because the promoted body text is the original author's words; a
  // normal post or a quote keeps the relaying account as the author.
  const retweeted = ingestion.retweeted as unknown as BeaconBriefQuoted | null;
  // A retweet ref wins even if a quote ref is also present, matching how the
  // normalizer promotes the retweeted text (F4).
  const isRetweet = retweeted !== null;
  const sourceHandle = ingestion.author_handle;
  let authorName: string | undefined;
  if (isRetweet && retweeted?.author_handle) {
    authorName = sourceHandle
      ? `@${retweeted.author_handle} (via @${sourceHandle})`
      : `@${retweeted.author_handle}`;
  } else if (sourceHandle) {
    authorName = `@${sourceHandle}`;
  }

  const card: DiscordEmbed = {
    color: BEACON_CARD_COLOR,
    title: articleTitleFor(ingestion),
    author: authorName ? { name: authorName } : undefined,
    description: bodyText ? bodyText.slice(0, 4000) : undefined,
    footer: { text: "The Beacon Brief" },
  };
  const embeds: DiscordEmbed[] = [card];

  // Secondary embed carries the quoted/retweeted original's text for context.
  // Skip it when that text was already promoted into the card body (retweets), so
  // the same words never appear twice.
  const context = (ingestion.quoted ??
    ingestion.retweeted) as unknown as BeaconBriefQuoted | null;
  if (context?.text && context.text.trim() !== bodyText) {
    embeds.push({
      author: context.author_handle
        ? { name: `@${context.author_handle}` }
        : undefined,
      description: context.text.slice(0, 2000),
    });
  }

  return { content, embeds, allowedRoleIds: roleIds, attachments };
}

/** Null only when there is no such row. A failed read throws, so the job retries. */
async function loadIngestion(
  admin: Admin,
  id: string,
): Promise<Ingestion | null> {
  const { data, error } = await admin
    .from("news_ingestions")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`post could not be read: ${error.message}`);
  return data ?? null;
}

/**
 * The Relay a Discord job renders from: the one named on the payload, else the
 * one written for the ingestion. Null for a post that predates Relays.
 */
async function loadRelayForJob(
  admin: Admin,
  payload: QueueJobPayload,
  ingestionId: string,
): Promise<RelayRow | null> {
  if (typeof payload.relay_id === "string" && payload.relay_id) {
    const { data, error } = await admin
      .from("relays")
      .select("*")
      .eq("id", payload.relay_id)
      .maybeSingle();
    if (error) throw new Error(`relay could not be read: ${error.message}`);
    if (data) return data;
  }
  return loadRelayForIngestion(admin, ingestionId);
}

/**
 * The Discord embed for a Relay card, from lib/relays/render.ts: the kind as
 * the small line above the headline, the headline as the title, the facts the
 * headline does not already state as the body, a trade's two sides as inline
 * fields, the credit and the Eastern post time as the footer, the brand purple
 * down the side. It carries no `url` field, so plan section 4.5 still holds:
 * the via line is the whole credit. Every Relay card, with or without updates
 * folded in, is drawn here, so the two can never drift apart.
 */
const RELAY_EMBED_COLOR = 0xa855f7;
function relayCardEmbed(card: CombinedCardEmbed): DiscordEmbed {
  return {
    ...(card.kindLabel ? { author: { name: card.kindLabel } } : {}),
    title: card.title,
    ...(card.description ? { description: card.description } : {}),
    ...(card.fields.length > 0 ? { fields: card.fields } : {}),
    footer: { text: card.footer },
    color: RELAY_EMBED_COLOR,
  };
}

/** One stored Relay as the renderer wants it. */
function cardInput(r: RelayRow): CardRelayInput {
  return {
    headline: r.headline,
    facts: parseRelayFacts(r.facts),
    sourceHandle: r.source_handle,
    kind: r.kind,
    sourcePostedAt: r.source_posted_at,
  };
}

/**
 * The Discord message for a Relay on its own: the card as ONE EMBED, the
 * post's images as files, NO link and NO mention of any kind. allowedRoleIds
 * is empty so lib/discord.ts sends allowed_mentions with nothing parseable;
 * this supersedes the per-category role pings for Relay cards.
 */
function buildRelayDiscordMessage(
  relay: RelayRow,
  attachments: DiscordAttachment[],
): DiscordMessageInput {
  return {
    content: "",
    embeds: [relayCardEmbed(renderCombinedRelayEmbed(cardInput(relay), []))],
    allowedRoleIds: [],
    attachments,
  };
}

/**
 * The Discord message for a story's card: its own Relay plus every update
 * folded into it (lib/relays/threads.ts). Every Relay-backed post and patch
 * renders through here, so a correction to the story, a retraction or a new
 * update can never re-render the card without the updates already on it.
 *
 * With no updates it is exactly the single-Relay card (or the retraction
 * notice) the channel has always had.
 *
 *   - existingCard: the card is already in the channel. A retracted story then
 *     shows the retraction notice above whatever updates still stand; a card
 *     posting for the first time never opens with a retraction.
 *   - Null when there is nothing publishable to show: the story is hidden or
 *     retracted and no update stands, and the card has not posted (or, for a
 *     hidden story, is left as it was, which is the rule on every other path).
 *
 * Images: the story's own post's images when it has any, else the first
 * update with images of its own, else a quoted post's (chooseCardMediaIndex).
 */
async function buildCardMessage(
  admin: Admin,
  host: Ingestion,
  hostRelay: RelayRow,
  opts: { existingCard: boolean },
): Promise<DiscordMessageInput | null> {
  const updates = (await loadCardUpdates(admin, host.id)).filter(
    (r) => r.status === "published" && r.id !== hostRelay.id,
  );
  const retracted = hostRelay.status === "retracted";
  // A card that first went out AFTER the story was retracted never showed the
  // story (it carried only the updates), so it is not told the story was
  // withdrawn. The card's own time is in its message id.
  const postedMs = discordSnowflakeTimeMs(host.discord_message_id);
  const retractedMs = new Date(hostRelay.updated_at).getTime();
  const postedAfterRetraction =
    postedMs !== null && Number.isFinite(retractedMs) && postedMs > retractedMs;
  const retractNotice = retracted && opts.existingCard && !postedAfterRetraction;

  if (updates.length === 0) {
    if (retractNotice) {
      return {
        content: renderRetractedDiscordText({
          headline: hostRelay.headline,
          sourceHandle: hostRelay.source_handle,
        }),
        embeds: [],
        allowedRoleIds: [],
        attachments: [],
      };
    }
    if (hostRelay.status !== "published") return null;
    return buildRelayDiscordMessage(hostRelay, await buildMediaAttachments(host));
  }

  const members: RelayRow[] = hostRelay.status === "published" ? [hostRelay, ...updates] : updates;
  const memberIngestions: Ingestion[] = [];
  for (const m of members) {
    const ing = m.ingestion_id === host.id ? host : await loadIngestion(admin, m.ingestion_id);
    if (ing) memberIngestions.push(ing);
  }
  const mediaIndex = chooseCardMediaIndex(
    memberIngestions.map((ing) => ({
      media: (Array.isArray(ing.media) ? ing.media : null) as unknown as BeaconBriefMedia[] | null,
      quoted: ing.quoted as unknown as BeaconBriefQuoted | null,
      retweeted: ing.retweeted as unknown as BeaconBriefQuoted | null,
    })),
  );
  const attachments = mediaIndex === null ? [] : await buildMediaAttachments(memberIngestions[mediaIndex]);

  const [lead, ...rest] = members;
  const embed = renderCombinedRelayEmbed(cardInput(lead), rest.map(cardInput));
  if (embed.fit !== "full") {
    await logBeaconBrief(admin, {
      stage: "discord_post",
      level: embed.fit === "overflow" ? "warn" : "info",
      ingestionId: host.id,
      message: `combined card for ${members.length} relays did not fit in full (${embed.fit}); every relay is still on the site`,
    });
  }
  return {
    content: retractNotice
      ? renderRetractedDiscordText({ headline: hostRelay.headline, sourceHandle: hostRelay.source_handle })
      : "",
    embeds: [relayCardEmbed(embed)],
    allowedRoleIds: [],
    attachments,
  };
}

async function activeWebhookUrl(
  admin: Admin,
  settings: BeaconBriefSettings,
): Promise<string | null> {
  if (!settings.webhookId) return null;
  const { data, error } = await admin
    .from("discord_webhooks")
    .select("url, is_active")
    .eq("id", settings.webhookId)
    .maybeSingle();
  if (error) throw new Error(`Discord webhook could not be read: ${error.message}`);
  if (!data || !data.is_active) return null;
  const url = data.url.trim();
  if (!isDiscordWebhookUrl(url)) {
    console.error("[beacon-brief] a stored webhook url failed validation; refusing to fetch it");
    return null;
  }
  return url;
}

/** Mark a job done. */
async function markDone(admin: Admin, jobId: string): Promise<void> {
  await admin
    .from("beacon_brief_queue")
    .update({ status: "done", updated_at: new Date().toISOString() })
    .eq("id", jobId);
}

/**
 * Back off and retry, or mark failed (and email) after the attempt cap.
 *
 * Every transition is guarded by `status = 'processing'` (and, for the reaper,
 * the stale cutoff) so only ONE run can move a given job out of processing. If
 * the guard matches nothing (a concurrent run already handled the job), it
 * returns "lost" and the caller does not double-count or double-email.
 */
async function failOrRetry(
  admin: Admin,
  job: QueueRow,
  settings: BeaconBriefSettings,
  errorMsg: string,
  retryAfterMs?: number | null,
  staleBefore?: string | null,
): Promise<"retry" | "failed" | "lost"> {
  const attempts = job.attempts + 1;
  const now = new Date().toISOString();
  if (attempts >= settings.queueMaxAttempts) {
    let q = admin
      .from("beacon_brief_queue")
      .update({
        status: "failed",
        attempts,
        last_error: errorMsg,
        updated_at: now,
      })
      .eq("id", job.id)
      .eq("status", "processing");
    if (staleBefore) q = q.lt("updated_at", staleBefore);
    const { data: won } = await q.select("id");
    if (!won || won.length === 0) return "lost"; // another run already handled it
    // A failed article_write means the article is never written, so its pending
    // reference-match moderation rows can never be resolved (they need the
    // article_id). Close them so they leave the queue instead of stranding.
    const payload = job.payload as unknown as QueueJobPayload;
    if (job.job_type === "article_write") {
      if (payload?.ingestion_id) {
        await admin
          .from("beacon_brief_moderation")
          .update({ status: "rejected", resolved_at: now })
          .eq("ingestion_id", payload.ingestion_id)
          .is("article_id", null)
          .eq("status", "pending")
          .in("type", ["player_match", "team_match"]);
      }
    }
    // Surface the permanently-failed job in the admin Moderation queue so it can
    // be retried (resets this one job to pending) or skipped (leaves it failed,
    // closes this row). Nothing else about the pipeline run is touched.
    await admin.from("beacon_brief_moderation").insert({
      queue_job_id: job.id,
      ingestion_id: payload?.ingestion_id ?? null,
      type: "failed_task",
      status: "pending",
      detail: {
        job_type: job.job_type,
        error: errorMsg,
        attempts,
      } as unknown as JsonColumn,
    });
    // The moderation row above always gets written; only the email is throttled.
    // One root cause can fail many jobs (the 2026-07-31 X outage failed 30), and
    // one email per job made the inbox the least useful place to learn that.
    const alert = await shouldEmailQueueFailure(admin, settings);
    if (alert.send) {
      await sendBeaconBriefFailureEmail({
        jobType: job.job_type,
        jobId: job.id,
        attempts,
        error: errorMsg,
        suppressedSince: alert.suppressedSince,
      });
    }
    return "failed";
  }
  const delay =
    retryAfterMs && retryAfterMs > 0
      ? retryAfterMs
      : Math.min(60_000 * 2 ** (attempts - 1), 3_600_000);
  let q = admin
    .from("beacon_brief_queue")
    .update({
      status: "pending",
      attempts,
      last_error: errorMsg,
      run_after: new Date(Date.now() + delay).toISOString(),
      updated_at: now,
    })
    .eq("id", job.id)
    .eq("status", "processing");
  if (staleBefore) q = q.lt("updated_at", staleBefore);
  const { data: won } = await q.select("id");
  if (!won || won.length === 0) return "lost";
  return "retry";
}

/**
 * Reclaim jobs stuck in 'processing' (their worker crashed or hit the function
 * timeout mid-job). The claim RPC stamps updated_at when it flips a job to
 * 'processing', so anything still 'processing' past the stale window had no
 * worker finish it. Route each through the normal backoff path (attempts++,
 * retry-or-fail+email) so a genuinely poisonous job cannot loop forever.
 */
async function reapStaleJobs(
  admin: Admin,
  settings: BeaconBriefSettings,
  summary: WorkerSummary,
): Promise<void> {
  const minutes =
    settings.staleProcessingMinutes > 0 ? settings.staleProcessingMinutes : 10;
  const cutoff = new Date(Date.now() - minutes * 60_000).toISOString();
  const { data: stale } = await admin
    .from("beacon_brief_queue")
    .select("*")
    .eq("status", "processing")
    .lt("updated_at", cutoff)
    .order("updated_at", { ascending: true })
    .limit(200);
  for (const job of stale ?? []) {
    // Pass the cutoff so the transition only wins if the row is STILL the stale
    // 'processing' row we read (closes the reap-vs-reclaim race between runs).
    const r = await failOrRetry(
      admin,
      job,
      settings,
      "reclaimed after stalled processing (worker crash or timeout)",
      null,
      cutoff,
    );
    if (r === "lost") continue; // another run already reclaimed it
    summary.reaped += 1;
    if (r === "failed") summary.failed += 1;
    else summary.retried += 1;
  }
}

// -------- job handlers (return true on success) --------

/**
 * Persist the Discord message id, retrying a few times so a single transient DB
 * error does not strand the id (which would block patches and risk a duplicate
 * repost on a job retry). Returns false if it never lands.
 */
async function recordDiscordMessageId(
  admin: Admin,
  ingestionId: string,
  messageId: string | null,
): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { error } = await admin
      .from("news_ingestions")
      .update({ discord_message_id: messageId })
      .eq("id", ingestionId);
    if (!error) return true;
    await sleep(200 * (attempt + 1));
  }
  return false;
}

/**
 * No answer, or a server error: either way Discord may have the message, so it
 * is not sent again on its own.
 */
function maySentAnyway(res: { status: number; unknownOutcome?: boolean }): boolean {
  return res.unknownOutcome === true || res.status >= 500;
}

/**
 * Discord may or may not have the message. The "already sent" marker stays, the
 * job counts as finished, and the owner is asked to look: "Send again" in
 * Moderation clears the marker (./failed-task-resolution.ts).
 */
async function reviewUnknownSend(
  admin: Admin,
  settings: BeaconBriefSettings,
  at: { ingestionId: string | null; articleId: string | null; name: string },
  error: string,
): Promise<void> {
  const row = {
    ingestion_id: at.ingestionId,
    article_id: at.articleId,
    type: "failed_task",
    status: "pending",
    detail: { job_type: "discord_unknown", error, attempts: 1 } as unknown as JsonColumn,
  };
  let { error: insertError } = await admin.from("beacon_brief_moderation").insert(row);
  if (insertError) ({ error: insertError } = await admin.from("beacon_brief_moderation").insert(row));
  await logBeaconBrief(admin, {
    stage: "discord_post",
    level: "error",
    ingestionId: at.ingestionId,
    message: `Discord did not confirm the send, so this message is not being sent again; check the channel (${error})${
      insertError ? `. The review row could not be written: ${insertError.message}` : ""
    }`,
  });
  const alert = await shouldEmailQueueFailure(admin, settings);
  // With no Moderation row the email is the only notice, so it is not throttled.
  if (alert.send || insertError) {
    await sendBeaconBriefFailureEmail({
      jobType: "discord_unknown",
      unsaved: Boolean(insertError),
      jobId: at.ingestionId ?? at.articleId ?? "",
      attempts: 1,
      error,
      messageName: at.name,
      suppressedSince: alert.suppressedSince,
    });
  }
}

/**
 * The Brief's Discord post (plan section 10.1): the one place in the feature
 * that mentions anyone and the one place that carries a link. Content is the
 * "@everyone" ping plus one line saying what has landed; everything else is an
 * embed built by ./brief-card.ts, which is where the shape and the size limits
 * are decided. It goes to the same webhook the Relay cards use.
 *
 * THE URL IS ON THE EMBED, NOT IN THE CONTENT. A bare link in content makes
 * Discord attach its own preview underneath ours, so the post carries the same
 * edition twice, once badly.
 *
 * Idempotent through brief_editions.discord_posted_at, stamped BEFORE the
 * send with a conditional update (only the caller that flips null to a time
 * proceeds) and cleared again on a clean send failure so a retry can post. A
 * crash between the send and the log leaves the stamp in place, which is the
 * safe side: one missed log line rather than a second ping.
 */
async function postBriefDiscord(
  admin: Admin,
  payload: QueueJobPayload,
  settings: BeaconBriefSettings,
): Promise<{ ok: boolean; retryAfterMs?: number | null; error?: string }> {
  const articleId = typeof payload.article_id === "string" ? payload.article_id : null;
  if (!articleId) return { ok: false, error: "brief discord_post job carries no article_id" };

  const { data: article, error: articleError } = await admin
    .from("articles")
    .select("id, slug, title, tl_dr, status, season, week, metadata")
    .eq("id", articleId)
    .maybeSingle();
  if (articleError) return { ok: false, error: `edition article could not be read: ${articleError.message}` };
  if (!article) return { ok: true }; // nothing to post; treat as done
  if (article.status !== "published") {
    await logBeaconBrief(admin, {
      stage: "discord_post",
      message: `brief ${article.slug} is ${article.status}; no post`,
    });
    return { ok: true };
  }
  const { data: edition, error: editionError } = await admin
    .from("brief_editions")
    .select("id, discord_posted_at, draft_payload")
    .eq("article_id", article.id)
    .maybeSingle();
  if (editionError) return { ok: false, error: `brief_editions could not be read: ${editionError.message}` };
  if (!edition) return { ok: false, error: `no brief_editions row for article ${article.id}` };
  if (edition.discord_posted_at) {
    await logBeaconBrief(admin, {
      stage: "discord_post",
      message: `brief ${article.slug} already posted to Discord; skipping`,
    });
    return { ok: true };
  }
  if (!settings.discordEnabled) {
    await logBeaconBrief(admin, { stage: "discord_post", message: `shadow mode: brief ${article.slug} not posted` });
    return { ok: true };
  }
  const url = await activeWebhookUrl(admin, settings);
  if (!url) return { ok: false, error: "no active Discord webhook configured" };

  const now = new Date().toISOString();
  const { data: won, error: stampError } = await admin
    .from("brief_editions")
    .update({ discord_posted_at: now })
    .eq("id", edition.id)
    .is("discord_posted_at", null)
    .select("id");
  if (stampError) return { ok: false, error: `failed to set pre-post sentinel: ${stampError.message}` };
  if (!won || won.length === 0) return { ok: true }; // another run got there first

  const origin = SITE.url.replace(/\/$/, "");
  const pageUrl = `${origin}/brief/${article.slug}`;
  const meta = parseEditionMetadata(article.metadata);
  // The draft is the only place the editor's take lives. A payload that no
  // longer parses is not a reason to refuse the post: the card simply falls
  // back to the gist, which the articles row carries on its own.
  const parsedDraft = draftSchema.safeParse(edition.draft_payload);
  const editorTake = parsedDraft.success ? parsedDraft.data.editor_take : null;

  const card = buildBriefCard({
    title: article.title,
    url: pageUrl,
    editorTake,
    tlDr: article.tl_dr,
    periodChip: periodChipLabel(article.season, article.week, meta.phase),
    periodCovered: (() => {
      const period = formatPeriod(meta.periodStart, meta.periodEnd);
      return period ? `Covers ${period}` : null;
    })(),
    // The same 1200x630 the page's social unfurl uses, so the Discord card and
    // a link pasted anywhere else cannot show different art for one edition.
    // Built on the PUBLIC origin: Discord fetches this itself, so a localhost
    // URL from a dev run is a broken image in the channel rather than no image.
    imageUrl: `${discordAssetOrigin()}/api/og/brief/${article.slug}`,
    formatsPhrase: formatsPhrase(meta.formats),
  });

  const res = await postWebhookMessage(url, {
    content: card.content,
    embeds: card.embeds,
    allowedRoleIds: [],
    allowEveryone: true,
  });
  await logBeaconBrief(admin, {
    stage: "discord_post",
    level: res.ok ? "info" : "error",
    message: res.ok
      ? `brief ${article.slug} posted (body: ${card.bodySource})`
      : `brief ${article.slug}: ${res.error}`,
    responsePayload: res as unknown as Json,
  });
  if (!res.ok) {
    if (maySentAnyway(res)) {
      await reviewUnknownSend(admin, settings, { ingestionId: null, articleId: article.id, name: article.title }, res.error);
      return { ok: true };
    }
    await admin.from("brief_editions").update({ discord_posted_at: null }).eq("id", edition.id);
    return { ok: false, retryAfterMs: res.retryAfterMs, error: res.error };
  }
  return { ok: true };
}

async function handleDiscordPost(
  admin: Admin,
  job: QueueRow,
  settings: BeaconBriefSettings,
): Promise<{ ok: boolean; retryAfterMs?: number | null; error?: string }> {
  const payload = job.payload as unknown as QueueJobPayload;
  // The Brief's edition post is its own shape; the ingestion-shaped payload
  // below stays the default (plan section 10.1).
  if (payload.kind === "brief") return postBriefDiscord(admin, payload, settings);
  const ingestion = await loadIngestion(admin, payload.ingestion_id);
  if (!ingestion) return { ok: true }; // nothing to post; treat as done
  const relay = await loadRelayForJob(admin, payload, ingestion.id);
  if (relay && relay.status !== "published") {
    // Hidden by the grounding check or an admin, or retracted: never a card
    // for this Relay. Updates folded into its card while it was published
    // still go out, on a card of their own making, rather than with it.
    const standing = (await loadCardUpdates(admin, ingestion.id)).some((r) => r.status === "published");
    if (!standing) {
      await logBeaconBrief(admin, {
        stage: "discord_post",
        ingestionId: ingestion.id,
        message: `relay is ${relay.status}; no card posted`,
      });
      return { ok: true };
    }
    await logBeaconBrief(admin, {
      stage: "discord_post",
      ingestionId: ingestion.id,
      message: `relay is ${relay.status}; posting the card with the updates folded into it`,
    });
  }
  const roleIds = relay
    ? []
    : Array.isArray(payload.role_ids)
      ? (payload.role_ids as string[])
      : resolvedFrom(ingestion).roleIds;
  return postDiscordCard(admin, ingestion, roleIds, settings, relay, cardJobTooOld(job));
}

export const OLD_CARD_REASON =
  "This post has been public for more than a day, so no card was sent. Use Send again to send it anyway.";

/**
 * Whether this job's post has been public too long for a card: it waited in the
 * queue, or is a failed card being retried. "Send again" sends at any age.
 */
function cardJobTooOld(job: QueueRow): boolean {
  const payload = job.payload as unknown as QueueJobPayload;
  if (payload.any_age === true) return false;
  return isTooOldForCard(payload.public_since ?? job.created_at);
}

/** Put the unsent card in Moderation, where "Send again" sends it. */
async function closeOldCard(admin: Admin, ingestionId: string): Promise<JobOutcome> {
  // A run killed after saving the item tries this job again.
  const { data: open, error: readError } = await admin
    .from("beacon_brief_moderation")
    .select("id")
    .eq("ingestion_id", ingestionId)
    .eq("type", "failed_task")
    .eq("status", "pending")
    .filter("detail->>job_type", "eq", "discord_old")
    .limit(1);
  if (readError) return { ok: false, error: `moderation could not be read: ${readError.message}` };
  if (open && open.length > 0) return { ok: true };
  const { error } = await admin.from("beacon_brief_moderation").insert({
    ingestion_id: ingestionId,
    article_id: null,
    type: "failed_task",
    status: "pending",
    detail: { job_type: "discord_old", error: OLD_CARD_REASON, attempts: 1 } as unknown as JsonColumn,
  });
  if (error) return { ok: false, error: `the unsent card could not be put in Moderation: ${error.message}` };
  await logBeaconBrief(admin, {
    stage: "discord_post",
    level: "warn",
    ingestionId,
    message: OLD_CARD_REASON,
  });
  return { ok: true };
}

/**
 * Send one post to Discord as a new card, with every idempotency guard.
 *
 * Split out of handleDiscordPost so the patch handler can fall back to it when the
 * card it was asked to update is too old to be worth editing. With a Relay the
 * card is the Relay's text; without one (a post from before migration 0284) it
 * is the legacy embed.
 */
async function postDiscordCard(
  admin: Admin,
  ingestion: Ingestion,
  roleIds: string[],
  settings: BeaconBriefSettings,
  relay: RelayRow | null = null,
  tooOld = false,
): Promise<{ ok: boolean; retryAfterMs?: number | null; error?: string }> {
  if (!settings.discordEnabled) {
    await logBeaconBrief(admin, {
      stage: "discord_post",
      ingestionId: ingestion.id,
      message: "shadow mode: skipped",
    });
    return { ok: true };
  }

  // Idempotency guard 1: a prior attempt already recorded the message id (the job
  // just never got marked done, e.g. a crash right after success). Do not repost.
  if (ingestion.discord_message_id) {
    await logBeaconBrief(admin, {
      stage: "discord_post",
      ingestionId: ingestion.id,
      message: "already posted (message id present); skipping repost",
    });
    return { ok: true };
  }
  // Idempotency guard 2: a prior attempt set the pre-post sentinel (webhook id)
  // but never recorded a message id, meaning it most likely posted and then
  // crashed before saving the id. Reposting would duplicate the card, so stop. The
  // card exists on Discord but cannot be patched; logged loudly for visibility (F10).
  if (ingestion.discord_webhook_id) {
    await logBeaconBrief(admin, {
      stage: "discord_post",
      level: "error",
      ingestionId: ingestion.id,
      message:
        "prior post attempt did not record a message id; not reposting to avoid a duplicate card",
    });
    return { ok: true };
  }

  const url = await activeWebhookUrl(admin, settings);
  if (!url) return { ok: false, error: "no active Discord webhook configured" };

  // Built BEFORE the sentinel, so a card with nothing publishable to show
  // leaves no sentinel behind to block a later legitimate post.
  const message = relay
    ? await buildCardMessage(admin, ingestion, relay, { existingCard: false })
    : buildDiscordMessage(ingestion, roleIds, await buildMediaAttachments(ingestion));
  if (!message) {
    await logBeaconBrief(admin, {
      stage: "discord_post",
      ingestionId: ingestion.id,
      message: `relay is ${relay?.status ?? "missing"} and no update on its card stands; no card posted`,
    });
    return { ok: true };
  }

  // Asked last, so only a card that would really go out is held back.
  if (tooOld) return closeOldCard(admin, ingestion.id);

  // Pre-post sentinel: record the target webhook BEFORE sending so a crash between
  // the send and the id-write cannot cause a duplicate repost (guard 2 above). On a
  // clean send failure we clear it again so a legitimate retry can repost.
  // Set only while it is empty, so of two jobs running at once one sends.
  const { data: claimed, error: sentinelErr } = await admin
    .from("news_ingestions")
    .update({ discord_webhook_id: settings.webhookId })
    .eq("id", ingestion.id)
    .is("discord_webhook_id", null)
    .is("discord_message_id", null)
    .select("id");
  if (sentinelErr)
    return {
      ok: false,
      error: `failed to set pre-post sentinel: ${sentinelErr.message}`,
    };
  if ((claimed ?? []).length === 0) {
    await logBeaconBrief(admin, {
      stage: "discord_post",
      level: "warn",
      ingestionId: ingestion.id,
      message: "another job is already sending this card; not sending a second one",
    });
    return { ok: true };
  }

  const res = await postWebhookMessage(url, message);
  await logBeaconBrief(admin, {
    stage: "discord_post",
    level: res.ok ? "info" : "error",
    ingestionId: ingestion.id,
    message: res.ok ? "posted" : res.error,
    responsePayload: res as unknown as Json,
  });
  if (!res.ok) {
    if (maySentAnyway(res)) {
      const name = relay?.headline ?? (ingestion.text ?? "").slice(0, 80);
      await reviewUnknownSend(admin, settings, { ingestionId: ingestion.id, articleId: null, name }, res.error);
      return { ok: true };
    }
    // The send did not create a message; clear the sentinel so a retry can repost.
    await admin
      .from("news_ingestions")
      .update({ discord_webhook_id: null })
      .eq("id", ingestion.id);
    return { ok: false, retryAfterMs: res.retryAfterMs, error: res.error };
  }

  const recorded = await recordDiscordMessageId(admin, ingestion.id, res.id);
  if (!recorded) {
    await logBeaconBrief(admin, {
      stage: "discord_post",
      level: "error",
      ingestionId: ingestion.id,
      message:
        "posted but failed to persist discord_message_id after retries; not reposting (card may not be patchable)",
    });
  }
  return { ok: true };
}

/**
 * What a job handler reports. deferMs, set only with ok false, means "not yet,
 * and not a failure": the job goes back to pending after that long without
 * spending an attempt. Used while a card waits on the story post it belongs to.
 */
type JobOutcome = {
  ok: boolean;
  retryAfterMs?: number | null;
  error?: string;
  deferMs?: number;
};

/**
 * How long a patch or a card refresh may wait on the story's own post before
 * waiting counts as failing. Far beyond any hold or ordinary retry, so in
 * practice only a post that is stuck reaches it, and from there the normal
 * attempts and the failed-task row make it visible.
 */
const STORY_POST_WAIT_LIMIT_MS = 2 * 3_600_000;

/** Wait for the story's post: until just after it is due, at least 20 seconds. */
function awaitStoryPost(job: QueueRow, postRunAfter: string, error: string): JobOutcome {
  const waited = Date.now() - new Date(job.created_at).getTime();
  if (waited > STORY_POST_WAIT_LIMIT_MS) return { ok: false, error: `${error}; waited past the limit` };
  const dueIn = new Date(postRunAfter).getTime() - Date.now();
  return { ok: false, error, deferMs: Math.min(Math.max(dueIn + 15_000, 20_000), 15 * 60_000) };
}

/**
 * Re-render a story's card from its current state: its own Relay plus every
 * update folded into it (lib/relays/threads.ts). Idempotent, so a refresh that
 * finds nothing new re-sends the same card.
 *
 * When the card has not posted, the refresh waits for it. When it is never
 * going to post (its Relay was hidden or retracted before it went out with no
 * update standing, or its post failed), every update folded into it is posted
 * as a card of its own: a second card is better than an update nobody sees.
 */
async function refreshStoryCard(
  admin: Admin,
  job: QueueRow,
  host: Ingestion,
  settings: BeaconBriefSettings,
): Promise<JobOutcome> {
  const hostRelay = await loadRelayForIngestion(admin, host.id);
  if (!host.discord_message_id) {
    const pending = await pendingDiscordPost(admin, host.id, { strict: true });
    if (pending) {
      return awaitStoryPost(job, pending.runAfter, "awaiting the story card's own post");
    }
    if (host.discord_webhook_id) {
      // The sentinel without an id: the story card most likely went out and its
      // id was lost, so it cannot be edited. The updates go out on their own.
      await logBeaconBrief(admin, {
        stage: "discord_patch",
        level: "warn",
        ingestionId: host.id,
        message: "story card has no recorded message id; posting its updates as cards of their own",
      });
    }
    return postUpdatesOnTheirOwn(admin, host, settings);
  }
  if (!hostRelay) {
    // A card from before Relays never takes updates; nothing joins one.
    return postUpdatesOnTheirOwn(admin, host, settings);
  }

  const message = await buildCardMessage(admin, host, hostRelay, { existingCard: true });
  if (!message) {
    await logBeaconBrief(admin, {
      stage: "discord_patch",
      ingestionId: host.id,
      message: `story relay is ${hostRelay.status} and no update on its card stands; card left as it was`,
    });
    return { ok: true };
  }
  const url = await activeWebhookUrl(admin, settings);
  if (!url) return { ok: false, error: "no active Discord webhook configured" };
  const res = await patchWebhookMessage(url, host.discord_message_id, message);
  await logBeaconBrief(admin, {
    stage: "discord_patch",
    level: res.ok ? "info" : "error",
    ingestionId: host.id,
    message: res.ok ? "story card refreshed with its updates" : res.error,
    responsePayload: res as unknown as Json,
  });
  if (!res.ok) {
    // A 404 means the card was deleted in the channel. Editing it can never
    // succeed, so its updates get cards of their own instead of retrying
    // into a failed task while nobody sees them.
    if (res.status === 404) return postUpdatesOnTheirOwn(admin, host, settings);
    // On the last attempt the same holds for any failure: a refresh that is
    // about to be marked failed would leave its updates in no card at all, so
    // they are tried as cards of their own first (and that attempt's own
    // failure still lands in the failed-task queue).
    if (job.attempts + 1 >= settings.queueMaxAttempts) {
      await logBeaconBrief(admin, {
        stage: "discord_patch",
        level: "warn",
        ingestionId: host.id,
        message: `story card refresh failed on its last attempt (${res.error}); posting its updates as cards of their own`,
      });
      return postUpdatesOnTheirOwn(admin, host, settings);
    }
    return { ok: false, retryAfterMs: res.retryAfterMs, error: res.error };
  }
  return { ok: true };
}

/**
 * Give every published update folded into a card that will never show it a
 * card of its own, and detach it. Posted first and detached after, so a failed
 * send leaves the update attached and the retried job finds it again; the
 * per-ingestion guards in postDiscordCard stop a retry from posting one twice.
 */
async function postUpdatesOnTheirOwn(
  admin: Admin,
  host: Ingestion,
  settings: BeaconBriefSettings,
): Promise<JobOutcome> {
  const updates = (await loadCardUpdates(admin, host.id)).filter((r) => r.status === "published");
  let sent = 0;
  for (const update of updates) {
    // An update on another card was public from when it was written, which for
    // a held post is long after it was posted.
    if (isTooOldForCard(update.created_at)) {
      await logBeaconBrief(admin, {
        stage: "discord_post",
        level: "warn",
        ingestionId: update.ingestion_id,
        message: `relay ${update.id} is too old for a card of its own; none posted`,
      });
      continue;
    }
    const ingestion = await loadIngestion(admin, update.ingestion_id);
    if (!ingestion) continue;
    if (sent > 0 && settings.discordPaceMs > 0) await sleep(settings.discordPaceMs);
    // Detached before rendering, so its own card renders as itself rather
    // than as part of the story card it is leaving.
    const detached = { ...update, discord_card_ingestion_id: null };
    const res = await postDiscordCard(admin, ingestion, [], settings, detached);
    if (!res.ok) return res;
    sent += 1;
    await admin.from("relays").update({ discord_card_ingestion_id: null }).eq("id", update.id);
  }
  await logBeaconBrief(admin, {
    stage: "discord_post",
    level: updates.length > 0 ? "warn" : "info",
    ingestionId: host.id,
    message:
      updates.length > 0
        ? `story card is not available; ${sent} update(s) posted as cards of their own`
        : "story card is not available and carries no published update; nothing to post",
  });
  return { ok: true };
}

async function handleDiscordPatch(
  admin: Admin,
  job: QueueRow,
  settings: BeaconBriefSettings,
): Promise<JobOutcome> {
  const payload = job.payload as unknown as QueueJobPayload;
  const newIngestion = await loadIngestion(admin, payload.ingestion_id);
  const targetId = (payload.target_ingestion_id as string) ?? null;
  const target = targetId ? await loadIngestion(admin, targetId) : null;
  if (!newIngestion || !target) return { ok: true };

  if (!settings.discordEnabled) {
    await logBeaconBrief(admin, {
      stage: "discord_patch",
      ingestionId: newIngestion.id,
      message: "shadow mode: skipped",
    });
    return { ok: true };
  }

  // The Relay behind the card being edited. A retraction or a native edit names
  // the target's own Relay; a follow-up carding on its own names the new post's.
  const targetRelay = await loadRelayForJob(admin, payload, target.id);

  // A card refresh, or any edit to a Relay that is shown as an update on
  // ANOTHER post's card, re-renders that card from its current state. The
  // Relay's own ingestion has no card, so patching it would edit nothing.
  if (payload.card_refresh === true) {
    return refreshStoryCard(admin, job, target, settings);
  }
  if (targetRelay?.discord_card_ingestion_id) {
    const host = await loadIngestion(admin, targetRelay.discord_card_ingestion_id);
    if (host) return refreshStoryCard(admin, job, host, settings);
  }

  if (!target.discord_message_id) {
    // The original post may simply not have landed YET (its discord_post is still
    // queued, held, or in flight). Distinguish "pending post" (wait for it, so
    // the revision is not silently lost, F8) from "never going to post" (give up).
    // The wait does not spend an attempt: a held card can take minutes to post,
    // and a correction must not fail for having arrived early.
    const pending = await pendingDiscordPost(admin, target.id, { strict: true });
    if (pending) {
      await logBeaconBrief(admin, {
        stage: "discord_patch",
        level: "info",
        ingestionId: newIngestion.id,
        message:
          "target original not posted yet (discord_post still pending); will retry",
      });
      return awaitStoryPost(job, pending.runAfter, "awaiting original discord_post (no message id yet)");
    }
    await logBeaconBrief(admin, {
      stage: "discord_patch",
      level: "warn",
      ingestionId: newIngestion.id,
      message:
        "target original has no message id and no pending post; nothing to patch",
    });
    return { ok: true };
  }

  // A Discord edit is silent: it fires no notification, pings no role, and leaves
  // the message where it already sits in the channel. That is fine for an update
  // to a card people are still looking at, and useless for one from days ago. When
  // Bijan Robinson's contract was folded into a three-day-old card, eight straight
  // patches landed and no reader saw any of them. Past the age limit the follow-up
  // gets a card of its own instead of a silent edit nobody will read.
  //
  // That rule is about NEW information. A correction to the card's own story
  // (a native edit of its post, or an admin's edit of its Relay) has no post of
  // its own to announce, and posting one would put the story in the channel
  // twice, so a Relay-backed card is corrected in place however old it is.
  // Until 2026-11-04 a native edit of a card past the limit went out as a
  // second card in the legacy format instead.
  //
  // A retraction is never too old to apply: a card that says something the
  // reporter withdrew must be corrected however long ago it was posted.
  const cardAgeMs =
    Date.now() -
    (discordSnowflakeTimeMs(target.discord_message_id) ?? new Date(target.created_at).getTime());
  const maxCardAgeMs = settings.patchMaxAgeMinutes * 60_000;
  const newRelay =
    newIngestion.id === target.id ? null : await loadRelayForIngestion(admin, newIngestion.id);
  const isCorrection = Boolean(targetRelay) && !newRelay;
  if (!payload.retract && !isCorrection && maxCardAgeMs > 0 && cardAgeMs > maxCardAgeMs) {
    await logBeaconBrief(admin, {
      stage: "discord_patch",
      level: "info",
      ingestionId: newIngestion.id,
      message: `target card is ${Math.round(cardAgeMs / 60_000)} minutes old (limit ${settings.patchMaxAgeMinutes}); posting a new card instead of a silent edit`,
    });
    return postDiscordCard(
      admin,
      newIngestion,
      newRelay ? [] : resolvedFrom(newIngestion).roleIds,
      settings,
      newRelay,
      cardJobTooOld(job),
    );
  }

  // A Relay that is not published never reaches the channel, on this path as on
  // the post path. A native source edit re-runs the grounding check through
  // updateRelayText, and text that fails it leaves the Relay hidden; patching
  // the card anyway would show Discord the exact words the check rejected while
  // the site hid them. The card is left as it was and the reason is logged.
  // (When updates folded into the card still stand, buildCardMessage shows
  // those instead, which carries none of the hidden text.)
  //
  // A retract patch (approved deletion or an admin retraction) overrides the
  // content with a notice; otherwise patch the original message id with the
  // current Relay text, or, for a post from before Relays, the NEW post content.
  // Every Relay-backed message goes through buildCardMessage so the updates on
  // the card survive a correction or a retraction of the story itself.
  let message: DiscordMessageInput | null;
  if (targetRelay) {
    const relayForCard =
      payload.retract && targetRelay.status !== "retracted"
        ? { ...targetRelay, status: "retracted" }
        : targetRelay;
    message = await buildCardMessage(admin, target, relayForCard, { existingCard: true });
    if (!message) {
      await logBeaconBrief(admin, {
        stage: "discord_patch",
        level: "warn",
        ingestionId: newIngestion.id,
        message: `relay ${targetRelay.id} is ${targetRelay.status} (${targetRelay.status_reason ?? "no reason recorded"}); the Discord card is left as it was rather than patched with text the site is not showing`,
      });
      return { ok: true };
    }
  } else if (payload.retract) {
    message = {
      content: "This story has been retracted. The original source post was removed.",
      embeds: [],
      allowedRoleIds: [],
      attachments: [],
    };
  } else {
    message = buildDiscordMessage(
      newIngestion,
      resolvedFrom(target).roleIds,
      await buildMediaAttachments(newIngestion),
    );
  }

  const url = await activeWebhookUrl(admin, settings);
  if (!url) return { ok: false, error: "no active Discord webhook configured" };
  const res = await patchWebhookMessage(
    url,
    target.discord_message_id,
    message,
  );
  await logBeaconBrief(admin, {
    stage: "discord_patch",
    level: res.ok ? "info" : "error",
    ingestionId: newIngestion.id,
    message: res.ok ? "patched" : res.error,
    responsePayload: res as unknown as Json,
  });
  if (!res.ok)
    return { ok: false, retryAfterMs: res.retryAfterMs, error: res.error };
  return { ok: true };
}

/**
 * IndexNow ping for an article that just became published, or that was
 * already published and just had its content change. Fired via after() so it
 * runs once this job's own write has committed and never adds to this job's
 * processing time; submitIndexNow never throws, so a failed or slow ping
 * cannot affect the write it follows.
 */
function pingIndexNowForArticle(slug: string): void {
  after(() => submitIndexNow([`/brief/${slug}`, "/brief"]));
}

/**
 * Fold a post into an existing article: rewrite the body to absorb the new
 * information, snapshot a revision, and mark the ingestion revised.
 *
 * Shared by the two paths that reach it. `mode: 'rewrite'` jobs, which curation
 * enqueues when it recognizes a follow-up up front, and the late duplicate guard in
 * the create path below, which catches the same-poll-window case curation is blind
 * to. Both want identical behavior, so the logic lives here once.
 *
 * `applied: false` means the target article no longer exists (deleted between
 * enqueue and execution). That is a success for the queue: there is nothing to
 * rewrite and retrying will not change it.
 */
async function applyRewriteToArticle(
  admin: Admin,
  settings: BeaconBriefSettings,
  ingestion: Ingestion,
  articleId: string,
  compact: unknown,
): Promise<{ ok: boolean; error?: string; applied: boolean; readFailed?: boolean }> {
  const { data: article, error: articleError } = await admin
    .from("articles")
    .select("id, slug, status, title, content_md, tl_dr, tags, category_id")
    .eq("id", articleId)
    .maybeSingle();
  // Reading as "gone" would write a second article.
  if (articleError) {
    return { ok: false, error: `article could not be read: ${articleError.message}`, applied: false, readFailed: true };
  }
  if (!article) return { ok: true, applied: false };

  // Does this post actually change the story? Most follow-ups do not: they restate
  // the same contract in fewer words with a link to someone else's write-up. Ask once,
  // on the cheap model, before spending anything on prose. See ./merge.ts.
  const gate = await postAddsNewInformation({
    admin,
    settings,
    article,
    post: compact,
    ingestionId: ingestion.id,
  });
  if (!gate.addsNewInformation) {
    await admin
      .from("news_ingestions")
      .update({ status: "revised", processed_at: new Date().toISOString() })
      .eq("id", ingestion.id);
    await logBeaconBrief(admin, {
      stage: "article_write",
      level: "info",
      ingestionId: ingestion.id,
      message: `folded into "${article.title}" with no rewrite: the post adds nothing the article does not already say`,
    });
    // applied: true. The post reached its decision and is recorded against the story;
    // there was simply nothing to write. Returning false here would send the caller
    // down the "target no longer exists" path and write a second article.
    return { ok: true, applied: true };
  }

  const result = await runStructuredCall<RevisionRewriteResult>({
    admin,
    stage: "article_write",
    model: settings.modelMergeRewrite || settings.modelArticle,
    system: settings.prompts.revisionRewrite,
    userContent: JSON.stringify({
      current_article: article,
      new_post: compact,
    }),
    schema: REWRITE_SCHEMA as unknown as Record<string, unknown>,
    ingestionId: ingestion.id,
    maxTokens: 4096,
    cacheSystem: settings.promptCacheEnabled,
  });
  if (!result)
    return { ok: false, error: "rewrite call failed", applied: false };

  await admin
    .from("articles")
    .update({
      title: result.title,
      meta_description: result.meta_description,
      tl_dr: result.tl_dr,
      content_md: result.body_md,
      last_updated: new Date().toISOString(),
    })
    .eq("id", article.id);
  clearBriefArticleCache();

  // Rewriting never changes status, so the status read before the update still
  // tells us whether this content change is live. A draft's URL 404s, so
  // pinging it would waste the submission.
  if (article.status === "published") pingIndexNowForArticle(article.slug);

  await snapshotRevision(
    admin,
    article.id,
    result.title,
    result.body_md,
    (article.tags as string[]) ?? [],
    article.category_id,
    ingestion.id,
    result.change_summary,
  );
  await admin
    .from("news_ingestions")
    .update({ status: "revised", processed_at: new Date().toISOString() })
    .eq("id", ingestion.id);
  return { ok: true, applied: true };
}

/**
 * Late duplicate guard for a 'create' job.
 *
 * Curation already asked whether this post continues a story we cover, and said no.
 * It can be wrong about that for one specific reason: when a sibling post about the
 * same event arrived in the same poll window, the sibling's article had not been
 * written yet, so it was not on the candidate list. By the time this job runs the
 * sibling's article exists, because queue jobs execute in sequence.
 *
 * So ask once more, restricted to articles created after this ingestion row. That is
 * exactly the set curation could not see. Runs before the research and article calls
 * so a duplicate costs one cheap triage call instead of two expensive writes.
 *
 * It applies the SAME two mechanical gates curation does (size floor, shared
 * subject), because this is the other door into a merge and a gate only one path
 * honors is not a gate. See ./followup.ts for why the model is not trusted alone.
 *
 * Returns the article to fold into, or null to write a new article as planned.
 */
async function findLateDuplicateTarget(
  admin: Admin,
  settings: BeaconBriefSettings,
  ingestion: Ingestion,
  compact: unknown,
): Promise<FollowupCandidate | null> {
  const refs = resolvedFrom(ingestion);
  const ai = (ingestion.ai_result ?? {}) as Record<string, unknown>;
  const subject: PostSubject = {
    playerIds: refs.playerIds,
    teamIds: refs.teamIds,
    relevanceTier:
      typeof ai.relevance_tier === "number" ? ai.relevance_tier : null,
  };

  // The event key first, exactly as at curation time and for the same reason. This is
  // the pass that catches what curation structurally cannot: two posts about one event
  // inside a single poll window, where the first post's article did not exist yet when
  // the second was curated. Both Peter Skoronski articles published through that gap,
  // two minutes apart.
  //
  // Unlike the model-judged passes below, this one is NOT bounded by
  // articleCreatedAfter. An exact key match is proof, and proof does not expire
  // because curation had a chance to see it and missed.
  if (ingestion.event_key) {
    const exact = await findExactEventMatch(admin, {
      eventKey: ingestion.event_key,
      windowHours: settings.eventKeyWindowHours,
      excludeArticleId: ingestion.article_id,
    });
    if (exact) {
      await logBeaconBrief(admin, {
        stage: "revision_link",
        ingestionId: ingestion.id,
        message: `late guard: same event as "${exact.title}" (event key ${ingestion.event_key}); folding in without asking the model`,
      });
      return {
        ingestion_id: exact.ingestion_id,
        article_id: exact.article_id,
        title: exact.title,
        summary: "",
        player_ids: refs.playerIds,
        team_ids: refs.teamIds,
      };
    }
  }

  if (mergeBlockedByTier(subject, settings.mergeBlockRelevanceTier)) {
    await logBeaconBrief(admin, {
      stage: "revision_link",
      ingestionId: ingestion.id,
      message: `major news (relevance tier ${subject.relevanceTier}) and no exact event match; keeping its own article`,
    });
    return null;
  }

  if (ingestion.event_key) {
    const overlaps = await loadOverlapCandidates(admin, {
      eventKey: ingestion.event_key,
      windowHours: settings.eventKeyWindowHours,
      excludeArticleId: ingestion.article_id,
    });
    if (overlaps.length === 0) return null;
    return findFollowupTarget({
      admin,
      settings,
      post: compact,
      candidates: overlaps,
      ingestionId: ingestion.id,
    });
  }

  // No usable key. Fall back to the original narrow question: only articles that did
  // not exist when this post was curated, because every older one was already offered
  // to the curate-time matcher and re-asking adds nothing but a second chance to err.
  const candidates = await loadFollowupCandidates(admin, {
    lookbackHours: settings.followupLookbackHours,
    excludeIngestionId: ingestion.id,
    articleCreatedAfter: ingestion.created_at,
  });
  const eligible = eligibleMergeCandidates(subject, candidates);
  if (eligible.length === 0) return null;
  return findFollowupTarget({
    admin,
    settings,
    post: compact,
    candidates: eligible,
    sourceId: ingestion.source_id,
    ingestionId: ingestion.id,
  });
}

/**
 * Pull a Discord card for a post the article stage decided does not belong here.
 *
 * The relevance gate in ./curate.ts stops the large majority of off-topic posts
 * before Discord ever sees them. This covers the residue it cannot catch: a post
 * whose text gives no clue what it is about, where only the research call reveals
 * the story is not ours. By then the discord_post job has usually already run.
 *
 * Cancel the job if it is still queued, delete the card if it already posted.
 *
 * This is now the ONLY thing that removes a card. A duplicate keeps its card (see the
 * Discord note in ./curate.ts processRevision); the card comes down only when the post
 * turns out not to belong on a fantasy football site at all.
 *
 * Never throws. The ingestion has already been marked filtered by the caller and
 * that outcome must stand even if Discord is unreachable; a stranded card is
 * removable by hand, a job bounced back for a retry would re-run the research and
 * article calls and spend the money a second time.
 */
async function retractDiscordCard(
  admin: Admin,
  settings: BeaconBriefSettings,
  ingestionId: string,
  why: string,
): Promise<void> {
  try {
    const { data: canceled } = await admin
      .from("beacon_brief_queue")
      .update({
        status: "done",
        last_error: `canceled: ${why}`,
        updated_at: new Date().toISOString(),
      })
      .eq("job_type", "discord_post")
      .eq("status", "pending")
      .filter("payload->>ingestion_id", "eq", ingestionId)
      .select("id");
    if (canceled && canceled.length > 0) {
      await logBeaconBrief(admin, {
        stage: "discord_post",
        level: "info",
        ingestionId,
        message: `canceled ${canceled.length} queued Discord post(s): ${why}`,
      });
    }

    // Re-read: the discord_post for this ingestion very likely ran earlier in
    // this same worker pass and recorded its message id after the caller's read.
    const row = await loadIngestion(admin, ingestionId);
    if (!row?.discord_message_id) return;
    const url = await activeWebhookUrl(admin, settings);
    if (!url) return;
    const res = await deleteWebhookMessage(url, row.discord_message_id);
    await logBeaconBrief(admin, {
      stage: "discord_patch",
      level: res.ok ? "info" : "error",
      ingestionId,
      message: res.ok
        ? `deleted Discord card: ${why}`
        : `failed to delete Discord card: ${res.error}`,
      responsePayload: res as unknown as Json,
    });
    if (res.ok) {
      // Clear the id so nothing downstream patches a card that is gone.
      // discord_webhook_id stays set: it is the sentinel that stops
      // handleDiscordPost from ever reposting this one.
      await admin
        .from("news_ingestions")
        .update({ discord_message_id: null })
        .eq("id", ingestionId);
    }
  } catch (err) {
    await logBeaconBrief(admin, {
      stage: "discord_patch",
      level: "error",
      ingestionId,
      message: `Discord retract failed; a card may remain in the channel: ${
        err instanceof Error ? err.message : "unknown error"
      }`,
    });
  }
}

/**
 * Close the reference-match rows an abandoned article leaves behind.
 *
 * Curation opens a moderation row for every name it could not confidently match,
 * with article_id null, expecting the writer to backfill it once the article
 * exists. When the writer aborts instead, that never happens, and the row sits in
 * the queue forever: it cannot be resolved (there is no article to link a team to)
 * and nothing else was ever going to close it. In the admin panel it reads as an
 * article stuck mid-write, which is how one sat pending for six hours after the
 * post it belonged to had already been correctly rejected.
 *
 * Best-effort by design: the article decision is already recorded and must stand
 * even if this cleanup fails.
 */
async function closeOrphanedMatchModeration(
  admin: Admin,
  ingestionId: string,
  why: string,
): Promise<void> {
  const { data: closed, error } = await admin
    .from("beacon_brief_moderation")
    .update({
      status: "rejected",
      resolved_at: new Date().toISOString(),
      detail: {
        auto_closed: true,
        reason: `no article was written: ${why}`,
      } as unknown as JsonColumn,
    })
    .eq("ingestion_id", ingestionId)
    .eq("status", "pending")
    .is("article_id", null)
    .in("type", ["player_match", "team_match"])
    .select("id");
  if (error) {
    await logBeaconBrief(admin, {
      stage: "article_write",
      level: "warn",
      ingestionId,
      message: `failed to close orphaned match moderation rows: ${error.message}`,
    });
    return;
  }
  if (closed && closed.length > 0) {
    await logBeaconBrief(admin, {
      stage: "article_write",
      level: "info",
      ingestionId,
      message: `closed ${closed.length} reference-match review(s): no article was written for this post`,
    });
  }
}

/**
 * Whether this post can be written from on its own, with no web research.
 *
 * Research is the most expensive thing the Brief does by a wide margin. The
 * web_search loop runs on Anthropic's servers and re-bills the whole accumulated
 * conversation every round, so one article's research averaged 126,553 input
 * tokens and the stage accounted for 95% of the monthly bill. Plenty of those
 * calls bought nothing: when Schefter posts the full terms of a trade, the search
 * comes back with the same facts the post already stated.
 *
 * So ask first, on the triage model. The gate prompt and a post come to roughly
 * 600 input tokens on Haiku 4.5, well under a tenth of a cent per call.
 *
 * Every path that is not a clear "the post says it all" researches. The decision
 * itself lives in ./research-gate.ts, with no IO in it, so the paths can be
 * enumerated in ./research-gate.test.ts. This function is the IO around it.
 *
 * Worth noting what the downstream guards already cover, because it bounds how
 * bad a wrong skip can be. Skipping leaves researchNotes null, so a short post
 * still hits the dropped_no_context check below and is never written. A long post
 * written without research is a thinner article, not an invented one, because the
 * article prompt admits only the post and the notes as sources.
 */
async function shouldSkipResearch(
  admin: Admin,
  settings: BeaconBriefSettings,
  ingestion: Ingestion,
  compact: unknown,
  postChars: number,
): Promise<boolean> {
  const pre = researchPrecheck({
    gateEnabled: settings.researchGateEnabled,
    postChars,
    minPostChars: settings.researchGateMinPostChars,
    gatePrompt: settings.prompts.researchGate,
  });
  if (pre.why !== "ask_model") {
    // Only the floor is worth a log line. The other two are configuration the
    // admin already set on purpose, and logging them on every post would bury
    // the gate's real decisions.
    if (pre.why === "post_too_short") {
      await logBeaconBrief(admin, {
        stage: "research_gate",
        level: "info",
        ingestionId: ingestion.id,
        message: `gate not consulted: the post carries ${postChars} characters of usable text, under the ${settings.researchGateMinPostChars} floor, so it researches regardless.`,
      });
    }
    return false;
  }

  const verdict = await runStructuredCall<ResearchGateVerdict>({
    admin,
    stage: "research_gate",
    model: settings.modelTriage,
    system: settings.prompts.researchGate,
    userContent: JSON.stringify(compact),
    schema: RESEARCH_GATE_SCHEMA as unknown as Record<string, unknown>,
    ingestionId: ingestion.id,
    maxTokens: 256,
    cacheSystem: settings.promptCacheEnabled,
  });

  if (!verdictAllowsSkip(verdict)) return false;

  await logBeaconBrief(admin, {
    stage: "research_gate",
    level: "info",
    ingestionId: ingestion.id,
    message: `research skipped: ${verdict?.reason || "the post carries its own facts"}`,
  });
  return true;
}

async function handleArticleWrite(
  admin: Admin,
  job: QueueRow,
  settings: BeaconBriefSettings,
): Promise<{ ok: boolean; error?: string }> {
  const payload = job.payload as unknown as QueueJobPayload;
  const ingestion = await loadIngestion(admin, payload.ingestion_id);
  if (!ingestion) return { ok: true };
  const refs = resolvedFrom(ingestion);

  const compact = {
    text: ingestion.text,
    author_handle: ingestion.author_handle,
    quoted: ingestion.quoted,
    retweeted: ingestion.retweeted,
  };

  if (payload.mode === "rewrite" && payload.article_id) {
    const r = await applyRewriteToArticle(
      admin,
      settings,
      ingestion,
      payload.article_id as string,
      compact,
    );
    return { ok: r.ok, error: r.error };
  }

  // mode 'create'
  const lateTarget = await findLateDuplicateTarget(
    admin,
    settings,
    ingestion,
    compact,
  );
  // A Relay-only candidate (article_id null) has no article to fold into; the
  // Relay side of duplicate detection already ran at curation time.
  if (lateTarget && lateTarget.article_id) {
    const r = await applyRewriteToArticle(
      admin,
      settings,
      ingestion,
      lateTarget.article_id,
      compact,
    );
    if (!r.ok) return { ok: false, error: r.error };
    if (r.applied) {
      // Record the merge on the ingestion row so the audit trail shows what
      // happened, later follow-ups on this story find the surviving article, and
      // any reference-match moderation opened at curation time can still resolve
      // against a real article_id.
      await admin
        .from("news_ingestions")
        .update({
          article_id: lateTarget.article_id,
          is_revision: true,
          revision_of_ingestion_id: lateTarget.ingestion_id,
        })
        .eq("id", ingestion.id);
      await admin
        .from("beacon_brief_moderation")
        .update({ article_id: lateTarget.article_id })
        .eq("ingestion_id", ingestion.id)
        .is("article_id", null)
        .in("type", ["player_match", "team_match"]);
      await logBeaconBrief(admin, {
        stage: "revision_link",
        level: "info",
        ingestionId: ingestion.id,
        message: `late duplicate guard: folded into article ${lateTarget.article_id} ("${lateTarget.title}") instead of writing a second article`,
      });
      // The Discord card stays. One article, but every beat of the story still lands
      // in the channel; see the Discord note in ./curate.ts processRevision.
      return { ok: true };
    }
    // The target was deleted between the match and the rewrite. Fall through and
    // write the article we were originally going to write, rather than dropping
    // the post because the thing we meant to merge into no longer exists.
    await logBeaconBrief(admin, {
      stage: "revision_link",
      level: "warn",
      ingestionId: ingestion.id,
      message: `late duplicate guard matched article ${lateTarget.article_id} but it no longer exists; writing a new article instead`,
    });
  }

  // Volume backstop. Runs before the research call, which is the expensive one, so a
  // runaway costs nothing rather than a dollar a post. See ./volume-guard.ts.
  const volume = await checkArticleVolume(admin, settings, refs.playerIds);
  if (volume.capped) {
    await admin
      .from("news_ingestions")
      .update({
        status: "filtered",
        filter_reason: "volume_cap",
        filter_detail: {
          player_id: volume.playerId,
          player_name: volume.playerName,
          articles_in_24h: volume.count,
          cap: volume.cap,
          stage: "article",
        } as unknown as Json,
        processed_at: new Date().toISOString(),
      })
      .eq("id", ingestion.id);
    await logBeaconBrief(admin, {
      stage: "article_write",
      level: "warn",
      ingestionId: ingestion.id,
      message: `daily article cap reached for ${volume.playerName}: ${volume.count} article(s) in 24h against a cap of ${volume.cap}. Discord card kept; article held in the Filtered queue.`,
    });
    await closeOrphanedMatchModeration(
      admin,
      ingestion.id,
      `daily article cap for ${volume.playerName}`,
    );
    const alert = await shouldEmailVolumeCap(admin, settings);
    if (alert.send) {
      await sendBeaconBriefVolumeCapEmail({
        playerName: volume.playerName ?? "a player",
        count: volume.count ?? 0,
        cap: volume.cap ?? 0,
        suppressedSince: alert.suppressedSince,
      });
    }
    // ok: the job reached a decision. A retry would re-check and re-decide the same
    // way, and the post is now visible in the admin queue for a one-click override.
    return { ok: true };
  }

  // How much the post says on its own. Read twice from here: the research gate
  // uses it as a floor, and the no-context guard below uses it as the other half
  // of its test. Computed once so the two can never disagree.
  const postChars = substantiveTextLength([
    ingestion.text,
    (ingestion.quoted as { text?: string } | null)?.text,
    (ingestion.retweeted as { text?: string } | null)?.text,
  ]);

  // The expensive call. See shouldSkipResearch above for why it is gated, and
  // migration 0186 for the token arithmetic behind the search cap.
  let researchNotes: string | null = null;
  if (settings.webSearchEnabled && settings.prompts.articleResearch) {
    const skip = await shouldSkipResearch(
      admin,
      settings,
      ingestion,
      compact,
      postChars,
    );
    if (!skip) {
      researchNotes = await runWebSearchResearch({
        admin,
        // Its own model, not modelArticle. Research gathers and quotes facts;
        // the writing call below is the one that needs the stronger model.
        model: settings.modelResearch,
        system: settings.prompts.articleResearch,
        userContent: JSON.stringify(compact),
        ingestionId: ingestion.id,
        maxTokens: 2048,
        maxSearches: settings.researchMaxSearches,
        allowedDomains: settings.researchDomains,
      });
    }
  }

  // Nothing to write from, in either source. Do not ask the writer anyway.
  //
  // This is the structural half of the fabrication fix in migration 0179. A model
  // handed a fragment and told to produce an article will produce one, and the only
  // material it has left to build from is what it already believes. That is exactly
  // how a post whose entire text was "Worst part of training camp:" became a
  // 700-word article about a groin injury on a named date, at a joint practice
  // against a named opponent, after a game with a specific score, quoting a head
  // coach. None of it happened.
  //
  // The prompts now forbid inventing those details, but a prompt is an instruction
  // and this is arithmetic: a post of 26 usable characters plus research that found
  // nothing is not enough to write from, whatever the writer is told. So the writer
  // is not asked.
  //
  // Both halves have to be empty. A thin post with real research notes is fine, and
  // a rich post is fine with no research at all, which is also what happens whenever
  // web search is turned off, or whenever the research gate skips the search.
  const researchIsEmpty =
    !researchNotes ||
    researchNotes.trim().length === 0 ||
    /^\W*no results\W*$/i.test(researchNotes.trim());
  if (postChars < MIN_SUBSTANTIVE_POST_CHARS && researchIsEmpty) {
    await admin
      .from("news_ingestions")
      .update({
        status: "dropped_no_context",
        processed_at: new Date().toISOString(),
      })
      .eq("id", ingestion.id);
    await logBeaconBrief(admin, {
      stage: "article_write",
      level: "warn",
      ingestionId: ingestion.id,
      message: `no article written: the post carries ${postChars} characters of usable text and research found nothing. Writing one would mean inventing it. Discord card kept.`,
    });
    await closeOrphanedMatchModeration(
      admin,
      ingestion.id,
      "not enough source material to write from",
    );
    // ok: a decision was reached. The Discord card stays; only the article is skipped.
    return { ok: true };
  }

  const result = await runStructuredCall<ArticleResult>({
    admin,
    stage: "article_write",
    model: settings.modelArticle,
    system: settings.prompts.article,
    userContent: JSON.stringify({
      post: compact,
      // "NO RESULTS", not an empty string. The article prompt keys its most
      // important instruction for this case on that exact token: "If the
      // research notes say NO RESULTS, write from the post alone. The article
      // will be short. That is the correct outcome and not a problem to solve by
      // adding background." An empty string never fires it, leaving the writer
      // with no guidance at the moment it is most likely to pad from memory.
      // Empty research used to be rare; the research gate makes it routine.
      research_notes: researchNotes ?? "NO RESULTS",
    }),
    schema: ARTICLE_SCHEMA as unknown as Record<string, unknown>,
    ingestionId: ingestion.id,
    maxTokens: 4096,
    cacheSystem: settings.promptCacheEnabled,
  });
  if (!result) return { ok: false, error: "article writing call failed" };

  // Late relevance abort. The curation gate scores a post from its text alone,
  // which is all it has. Research can surface something that text could not show:
  // the recruit whose post never names the sport turns out to play basketball.
  // The writer reports that verdict on fantasy_impact, and it is the last chance
  // to stop before the article becomes a public URL.
  //
  // Deliberately NOT gated on settings.relevanceFilterEnabled. That toggle governs
  // the tier threshold at curation time, a tuning dial. This is the writer saying
  // the story does not belong on the site at all, which is never something we want
  // to publish regardless of how the gate is tuned.
  if (result.fantasy_impact === false) {
    const why = result.no_impact_reason?.trim() || "no fantasy impact";
    await admin
      .from("news_ingestions")
      .update({
        status: "filtered",
        filter_reason: "ai_low_relevance",
        filter_detail: {
          reason: why,
          stage: "article",
          rejected_title: result.title,
        } as unknown as Json,
        processed_at: new Date().toISOString(),
      })
      .eq("id", ingestion.id);
    await logBeaconBrief(admin, {
      stage: "article_write",
      level: "warn",
      ingestionId: ingestion.id,
      message: `article aborted after research, no fantasy impact: ${why}`,
    });
    await retractDiscordCard(
      admin,
      settings,
      ingestion.id,
      "article stage found no fantasy impact",
    );
    await closeOrphanedMatchModeration(admin, ingestion.id, why);
    // ok: the job did its work and reached a decision. Returning false would
    // retry it and pay for the research and article calls all over again.
    return { ok: true };
  }

  // Last line of defense. The writer independently chose a slug that already exists on
  // a live article about one of the same players, from inside the merge window. That is
  // not a coincidence, it is the same story, and until migration 0177 it published
  // anyway behind five random hex characters.
  const { slug, collision } = await resolveSlug(
    admin,
    result.slug || result.title,
    { playerIds: refs.playerIds, windowHours: settings.eventKeyWindowHours },
  );
  if (collision) {
    await logBeaconBrief(admin, {
      stage: "article_write",
      level: "warn",
      ingestionId: ingestion.id,
      message: `slug collision with live article "${collision.title}" (/${collision.slug}) sharing a player inside the merge window; folding in rather than publishing a second URL`,
    });
    const r = await applyRewriteToArticle(
      admin,
      settings,
      ingestion,
      collision.article_id,
      compact,
    );
    if (r.ok && r.applied) {
      await admin
        .from("news_ingestions")
        .update({ article_id: collision.article_id, is_revision: true })
        .eq("id", ingestion.id);
      await admin
        .from("beacon_brief_moderation")
        .update({ article_id: collision.article_id })
        .eq("ingestion_id", ingestion.id)
        .is("article_id", null)
        .in("type", ["player_match", "team_match"]);
      return { ok: true };
    }
    // Not knowing whether the target is there is not a reason for a second URL.
    if (r.readFailed) return { ok: false, error: r.error };
    // The merge could not be applied (the target vanished, or the call failed). Publish
    // under the suffixed slug rather than dropping a post we have already paid to
    // research and write.
    await logBeaconBrief(admin, {
      stage: "article_write",
      level: "warn",
      ingestionId: ingestion.id,
      message: `slug-collision merge did not apply (${r.error ?? "target missing"}); publishing under ${slug}`,
    });
  }

  const published = settings.autopublish;
  const { data: created, error: artErr } = await admin
    .from("articles")
    .insert({
      slug,
      title: result.title,
      meta_description: result.meta_description,
      tl_dr: result.tl_dr,
      content_md: result.body_md,
      article_type: refs.categorySlug ?? "news",
      category_id: refs.categoryId,
      tags: refs.tags,
      origin: "beacon_brief",
      event_key: ingestion.event_key,
      status: published ? "published" : "draft",
      published_at: published ? new Date().toISOString() : null,
      metadata: (ingestion.metadata as Json) ?? {},
    })
    .select("id")
    .single();
  if (artErr || !created)
    return { ok: false, error: artErr?.message ?? "article insert failed" };

  // Only when the insert actually landed a published row: a draft (autopublish
  // off) does not change what the home page's article list shows, so busting
  // its cache early would win nothing and would just throw away five minutes
  // of a cache hit for every other reader.
  if (published) revalidateTag("home");
  // Next drops the tag when the request ends, after the player and team links
  // below are written.
  if (published) clearBriefArticleCache();

  // Same gate as the cache bust above: a draft has no public URL to submit.
  if (published) pingIndexNowForArticle(slug);

  if (refs.playerIds.length > 0) {
    await admin.from("article_players").insert(
      refs.playerIds.map((pid) => ({
        article_id: created.id,
        player_id: pid,
      })),
    );
  }
  if (refs.teamIds.length > 0) {
    await admin
      .from("article_teams")
      .insert(
        refs.teamIds.map((tid) => ({ article_id: created.id, team_id: tid })),
      );
  }
  await snapshotRevision(
    admin,
    created.id,
    result.title,
    result.body_md,
    refs.tags,
    refs.categoryId,
    ingestion.id,
    "Initial Beacon Brief article",
  );

  await admin
    .from("news_ingestions")
    .update({
      article_id: created.id,
      status: "published",
      processed_at: new Date().toISOString(),
    })
    .eq("id", ingestion.id);

  // Backfill the now-known article_id onto any reference-match moderation rows
  // curation opened for this ingestion, so one-click resolution can write the
  // article_players / article_teams link.
  await admin
    .from("beacon_brief_moderation")
    .update({ article_id: created.id })
    .eq("ingestion_id", ingestion.id)
    .is("article_id", null)
    .in("type", ["player_match", "team_match"]);

  // No deletion job is queued here on purpose. The batched sweep finds this post
  // by querying for published rows whose next checkpoint has passed, so the watch
  // needs no per-article bookkeeping and cannot be broken by a failed run.
  return { ok: true };
}

async function snapshotRevision(
  admin: Admin,
  articleId: string,
  title: string,
  bodyMd: string,
  tags: string[],
  categoryId: string | null,
  sourceIngestionId: string,
  changeSummary: string,
): Promise<void> {
  const { data: last } = await admin
    .from("article_revisions")
    .select("revision_number")
    .eq("article_id", articleId)
    .order("revision_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  const next = (last?.revision_number ?? 0) + 1;
  await admin.from("article_revisions").insert({
    article_id: articleId,
    revision_number: next,
    title,
    content_md: bodyMd,
    tags,
    category_id: categoryId,
    source_ingestion_id: sourceIngestionId,
    change_summary: changeSummary,
  });
}

/**
 * Keep exactly one deletion sweep in flight.
 *
 * The worker runs every minute, so this is the cheapest place to own the sweep's
 * cadence: if one is already queued or running, do nothing; otherwise queue one
 * when the interval has elapsed since the last completed sweep. A queue with no
 * sweep at all (a fresh database, or the state the 2026-07-31 outage left behind
 * when the old per-article chain snapped) self-heals on the very next run,
 * because "no sweep has ever completed" reads as due.
 */
async function ensureDeletionSweepScheduled(
  admin: Admin,
  settings: BeaconBriefSettings,
): Promise<void> {
  const { data: inFlight } = await admin
    .from("beacon_brief_queue")
    .select("id")
    .eq("job_type", "deletion_sweep")
    .in("status", ["pending", "processing"])
    .limit(1);
  if (inFlight && inFlight.length > 0) return;

  const { data: last } = await admin
    .from("beacon_brief_queue")
    .select("updated_at")
    .eq("job_type", "deletion_sweep")
    .eq("status", "done")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const intervalMs =
    (settings.deletionSweepIntervalMinutes > 0
      ? settings.deletionSweepIntervalMinutes
      : 60) * 60_000;
  if (last?.updated_at) {
    const since = Date.now() - new Date(last.updated_at).getTime();
    if (since < intervalMs) return;
  }

  await admin.from("beacon_brief_queue").insert({
    job_type: "deletion_sweep",
    payload: {} as unknown as JsonColumn,
    status: "pending",
    run_after: new Date().toISOString(),
  });
}

async function processJob(
  admin: Admin,
  job: QueueRow,
  settings: BeaconBriefSettings,
  summary: WorkerSummary,
): Promise<void> {
  let outcome: JobOutcome;
  try {
    if (job.job_type === "discord_post")
      outcome = await handleDiscordPost(admin, job, settings);
    else if (job.job_type === "discord_patch")
      outcome = await handleDiscordPatch(admin, job, settings);
    else if (job.job_type === "article_write")
      outcome = await handleArticleWrite(admin, job, settings);
    else if (job.job_type === "deletion_sweep") {
      const sweep = await runDeletionSweep(admin, settings);
      // A skipped sweep (X unavailable) is ok on purpose. The next sweep re-derives
      // what is due from table state, so treating an outage as a job failure would
      // buy nothing but retries and alert emails.
      outcome = sweep.ok
        ? { ok: true }
        : { ok: false, error: sweep.error ?? "deletion sweep failed" };
    } else if (job.job_type === "deletion_check") {
      // Legacy per-article job from before the batched sweep. Nothing to do: the
      // sweep now covers every published post from stored state. Retire it rather
      // than spending an X read to honor a schedule that no longer exists.
      await logBeaconBrief(admin, {
        stage: "deletion_check",
        level: "info",
        ingestionId: (job.payload as unknown as QueueJobPayload)?.ingestion_id,
        message:
          "legacy deletion_check retired; the batched sweep covers this post",
      });
      outcome = { ok: true };
    } else outcome = { ok: false, error: `unknown job type ${job.job_type}` };
  } catch (err) {
    outcome = {
      ok: false,
      error: err instanceof Error ? err.message : "job threw",
    };
  }

  if (outcome.ok) {
    await markDone(admin, job.id);
    summary.done += 1;
  } else if (outcome.deferMs && outcome.deferMs > 0) {
    // Not yet, and not a failure: back to pending without spending an attempt.
    // Guarded on 'processing' like every other transition out of a claim.
    const now = new Date().toISOString();
    const { data: won } = await admin
      .from("beacon_brief_queue")
      .update({
        status: "pending",
        last_error: outcome.error ?? null,
        run_after: new Date(Date.now() + outcome.deferMs).toISOString(),
        updated_at: now,
      })
      .eq("id", job.id)
      .eq("status", "processing")
      .select("id");
    if (won && won.length > 0) summary.deferred = (summary.deferred ?? 0) + 1;
  } else {
    const r = await failOrRetry(
      admin,
      job,
      settings,
      outcome.error ?? "unknown error",
      outcome.retryAfterMs,
    );
    if (r === "failed") summary.failed += 1;
    else if (r === "retry") summary.retried += 1;
    // "lost": a concurrent run already transitioned this job; do not count it.
  }
}

/** Entry point invoked by the worker cron and the CLI. */
export async function runWorker(admin: Admin): Promise<WorkerSummary> {
  const settings = await loadBeaconBriefSettings(admin, { strict: true });
  const summary: WorkerSummary = {
    claimed: 0,
    done: 0,
    retried: 0,
    failed: 0,
    reaped: 0,
    released: 0,
  };
  if (!settings.enabled) {
    return { ...summary, skipped: true, reason: "bb_enabled is off" };
  }

  // Soft wall-clock budget so a run never approaches the function timeout and
  // never piles up past the one-minute cadence.
  const deadline =
    Date.now() +
    (settings.workerMaxRuntimeMs > 0 ? settings.workerMaxRuntimeMs : 50_000);

  // First reclaim anything a previous run left stranded in 'processing'.
  await reapStaleJobs(admin, settings, summary);

  await ensureDeletionSweepScheduled(admin, settings);

  // Cap Discord jobs per run (stay under the webhook rate limit); other jobs
  // claimed separately so a flood of Discord work never starves article writing.
  // A job list that could not be read fails the run: it is not an empty queue.
  const { data: discordJobs, error: discordClaimError } = await admin.rpc("bb_claim_jobs", {
    p_limit: settings.discordJobsPerRun,
    p_job_types: ["discord_post", "discord_patch"],
  });
  if (discordClaimError) throw new Error(`could not claim Discord jobs: ${discordClaimError.message}`);
  // Reported after the Discord jobs already claimed have run.
  const { data: otherJobs, error: otherClaimError } = await admin.rpc("bb_claim_jobs", {
    p_limit: settings.articleJobsPerRun,
    // deletion_check is claimed only to retire the legacy rows that predate the
    // batched sweep; nothing creates new ones.
    p_job_types: ["article_write", "deletion_sweep", "deletion_check"],
  });

  // Discord jobs lead so the inter-send pacing applies to the contiguous batch.
  const jobs: QueueRow[] = [...(discordJobs ?? []), ...(otherJobs ?? [])];
  summary.claimed = jobs.length;

  let discordSends = 0;
  let i = 0;
  for (; i < jobs.length; i++) {
    if (Date.now() >= deadline) break; // out of budget; release the rest below
    const job = jobs[i];
    // Pace consecutive Discord sends (not before the first) so a burst never
    // trips the webhook rate limit; never sleep past the deadline.
    if (
      isDiscordJob(job.job_type) &&
      discordSends > 0 &&
      settings.discordPaceMs > 0
    ) {
      const wait = Math.min(settings.discordPaceMs, deadline - Date.now());
      if (wait > 0) await sleep(wait);
      if (Date.now() >= deadline) break;
    }
    await processJob(admin, job, settings, summary);
    if (isDiscordJob(job.job_type)) discordSends += 1;
  }

  // Any jobs we claimed but never reached (deadline hit) go straight back to
  // pending so the next run picks them up immediately, instead of waiting out
  // the stale-processing window.
  const leftover = jobs.slice(i);
  if (leftover.length > 0) {
    const now = new Date().toISOString();
    await admin
      .from("beacon_brief_queue")
      .update({ status: "pending", run_after: now, updated_at: now })
      .in(
        "id",
        leftover.map((j) => j.id),
      );
    summary.released = leftover.length;
  }
  if (otherClaimError) throw new Error(`could not claim article and sweep jobs: ${otherClaimError.message}`);
  return summary;
}
