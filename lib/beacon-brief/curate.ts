/**
 * The Beacon Brief curation pass (fast path only).
 *
 * Runs on the 5-minute cron. For each active source it ingests new posts,
 * normalizes them, dedupes against the (source_id, source_external_id) safety
 * net, detects revisions (native edit deterministically, or AI-linked follow-up),
 * runs the inline context-score/categorize classification, resolves the named
 * players/teams/category to ids + Discord role ids, and ENQUEUES the slow work
 * (discord_post / discord_patch / article_write). It makes NO inline Discord
 * calls and NO inline article-writing calls.
 *
 * Every poll passes through the circuit breaker in ./health.ts first. While the
 * X integration is down the pass exits without spending a request, apart from
 * one recovery probe per interval, so an outage costs one log line rather than
 * one per source per run.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { fetchSourceItems } from "./ingest-x";
import { logBeaconBrief, runStructuredCall, type AiFailure } from "./ai";
import {
  countHeldPosts,
  DATA_ERROR,
  HELD_STATUS,
  holdPost,
  holdUnsavablePost,
  itemFromHeldRow,
  linkRelay,
  loadHeldPosts,
  noteReleaseFailure,
  queueMissingCard,
  reclaimStaleClaims,
  SaveError,
  saveIngestion,
  setAsideHeldPost,
  storable,
  type HeldClaim,
} from "./held";
import { loadBeaconBriefSettings } from "./settings";
import { matchReferences } from "./match";
import { postTextOf } from "./player-grounding";
import { classifyContent } from "./player-initials";
import { matchBlockedKeywords, parseBlocklist } from "./keyword-filter";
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
import { buildEventKey, classifyEventKind } from "./event-key";
import { sendBeaconBriefMatchDigestEmail } from "./email";
import {
  beginXCall,
  loadHealth,
  recordAiFailure,
  recordAiSuccess,
  recordXFailure,
  recordXSuccess,
} from "./health";
import { postAddsNewInformation } from "./merge";
import { enqueueQueueJob } from "./queue";
import { loadBriefDeskSettings } from "@/lib/brief-desk/settings";
import { RELAY_SCHEMA_FRAGMENT, withRelaySection } from "@/lib/relays/extract";
import {
  findExactRelayMatch,
  loadRecentRelayCandidates,
  loadRelayOverlapCandidates,
} from "@/lib/relays/duplicates";
import { parseRelayFacts } from "@/lib/relays/types";
import { loadRelayForIngestion, updateRelayText, writeRelay } from "@/lib/relays/write";
import { normalizeRelayExtraction } from "@/lib/relays/extract";
import type { NflStateLike } from "@/lib/relays/week";
import {
  cardHostId,
  findThreadTarget,
  isTooOldForCard,
  loadCardUpdates,
  pendingDiscordPost,
  resolveCardHost,
  type MatchRoute,
} from "@/lib/relays/threads";
import { earlierEditIds, orderForThreads, referencedPostIds, repliedToIds, safeCursor } from "./thread";
import { getNflState } from "@/lib/sleeper";
import type {
  BeaconBriefSourceItem,
  CategorizeResult,
  CategorizeResultWithRelay,
  PendingReferenceMatch,
} from "./types";

type NewsSource = Database["public"]["Tables"]["news_sources"]["Row"];
type Ingestion = Database["public"]["Tables"]["news_ingestions"]["Row"];
type Admin = SupabaseClient<Database>;

/**
 * The classify call's strict schema. `relay` (lib/relays/extract.ts) rides on
 * the same call as the legacy fields rather than on a second one: one prompt,
 * one charge, one log row per post.
 */
const CATEGORIZE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "non_football",
    "relevance_tier",
    "relevance_reason",
    "context_score",
    "look_back",
    "category_slug",
    "players",
    "teams",
    "tags",
    "suggested_title",
    "suggested_slug",
    "relay",
  ],
  properties: {
    non_football: { type: "integer" },
    relevance_tier: { type: "integer" },
    relevance_reason: { type: "string" },
    context_score: { type: "integer" },
    look_back: { type: "integer" },
    category_slug: { type: "string" },
    players: { type: "array", items: { type: "string" } },
    teams: { type: "array", items: { type: "string" } },
    tags: { type: "array", items: { type: "string" } },
    suggested_title: { type: "string" },
    suggested_slug: { type: "string" },
    relay: RELAY_SCHEMA_FRAGMENT,
  },
} as const;

/**
 * The classify system prompt: the stored categorize prompt followed by the
 * RELAY section from the bd_relay_extract_prompt setting, which is the only
 * copy of that section the model reads (see withRelaySection).
 */
async function classifySystemPrompt(
  admin: Admin,
  settings: Awaited<ReturnType<typeof loadBeaconBriefSettings>>,
  categorySlugs: string,
): Promise<string> {
  const desk = await loadBriefDeskSettings(admin, { strict: true });
  return withRelaySection(settings.prompts.categorize || "", desk.relayExtractPrompt).replace(
    "{categories}",
    categorySlugs,
  );
}

/** A blank prompt would sort posts with no instructions, so nothing is sorted. */
function requireCategorizePrompt(prompt: string): void {
  if (!prompt.trim()) throw new Error("the categorize prompt is empty, so no posts were sorted");
}

/** Sleeper's live NFL state, or null when unreachable. Memoised inside getNflState. */
async function nflStateOrNull(): Promise<NflStateLike | null> {
  try {
    return await getNflState();
  } catch {
    return null;
  }
}

/** One classify request may take this long before it counts as a failure. */
const CLASSIFY_TIMEOUT_MS = 30_000;

/**
 * This far into a run no held post is started and new posts are held instead
 * of classified, so the run stays inside the cron limit.
 */
const RUN_DEADLINE_MS = 120_000;

/** What the probe sends in place of a post. */
const PROBE_POST = {
  text: "This is a routine check that the service is answering.",
  author_handle: "ffbeacon",
  media: [],
  quoted: null,
  retweeted: null,
};

/** Held posts that may fail in one run before the release stops. */
const MAX_HELD_FAILURES = 5;

/** The AI service failed the request: the post is held, never aged out. */
class AiServiceError extends Error {
  constructor(readonly failure: AiFailure) {
    super(`AI service failure: ${failure.detail}`);
  }
}

/** The service answered, but with nothing usable for this post. */
class AiAnswerError extends Error {}

/**
 * The classify call. Throws AiServiceError when the request failed, so that is
 * never read as an empty answer.
 */
async function classify(
  args: Parameters<typeof runStructuredCall>[0],
  summary?: CurationSummary,
): Promise<CategorizeResultWithRelay | null> {
  const seen: { failure?: AiFailure } = {};
  const result = await runStructuredCall<CategorizeResultWithRelay>({
    ...args,
    timeoutMs: CLASSIFY_TIMEOUT_MS,
    // The five minute cron is the retry.
    maxRetries: 0,
    onServiceError: (failure) => {
      seen.failure = failure;
    },
  });
  if (seen.failure) throw new AiServiceError(seen.failure);
  if (result && summary) summary.aiAnswers += 1;
  return result;
}

/**
 * Record a failed Relay write. The review row goes in first: the post is marked
 * 'error' only once somebody can see it. Otherwise it stays 'processing', for
 * the next run to reclaim (./held.ts).
 */
async function recordRelayWriteFailure(
  admin: Admin,
  ingestionId: string,
  message: string,
): Promise<void> {
  const error = message.slice(0, 400);
  const { error: insertError } = await admin.from("beacon_brief_moderation").insert({
    ingestion_id: ingestionId,
    article_id: null,
    type: "failed_task",
    status: "pending",
    detail: { job_type: "relay_write", error, attempts: 0 } as unknown as JsonColumn,
  });
  if (insertError) return;
  await admin
    .from("news_ingestions")
    .update({
      status: "error",
      filter_detail: { stage: "relay_write", error } as unknown as Json,
    })
    .eq("id", ingestionId);
}

/** Compact, model-facing view of a post (keeps prompts small + stable). */
function compactItem(item: BeaconBriefSourceItem) {
  return {
    text: item.text,
    author_handle: item.author_handle,
    media: item.media.map((m) => m.type),
    quoted: item.quoted
      ? { text: item.quoted.text, author_handle: item.quoted.author_handle }
      : null,
    retweeted: item.retweeted
      ? {
          text: item.retweeted.text,
          author_handle: item.retweeted.author_handle,
        }
      : null,
  };
}

/** A published Relay whose own card job was not saved. */
function cardNotQueued(written: Awaited<ReturnType<typeof writeRelay>>): boolean {
  return written.status === "published" && !written.discordQueued && !written.existed;
}

/** One non-confident reference match opened for review this run (for the digest). */
interface MatchReview {
  kind: "player" | "team";
  rawName: string;
  candidateCount: number;
}

/**
 * Open a beacon_brief_moderation row for each non-confident reference. article_id
 * is left null here and backfilled by the worker once the article is written, so
 * resolution can link the real player_id/team_id. Confident refs are NOT touched
 * (they auto-link via ai_result.resolved); only guesses land here.
 */
async function openMatchModeration(
  admin: Admin,
  ingestionId: string,
  pending: PendingReferenceMatch[],
  reviews: MatchReview[],
): Promise<void> {
  if (pending.length === 0) return;
  const rows = pending.map((p) => ({
    ingestion_id: ingestionId,
    article_id: null,
    type: p.kind === "player" ? "player_match" : "team_match",
    status: "pending",
    raw_name: p.rawName,
    candidates: p.candidates as unknown as Json,
    detail: { reason: p.reason } as unknown as JsonColumn,
  }));
  const { error } = await admin.from("beacon_brief_moderation").insert(rows);
  if (error) {
    await logBeaconBrief(admin, {
      stage: "categorize",
      level: "error",
      ingestionId,
      message: `failed to open match moderation: ${error.message}`,
    });
    return;
  }
  for (const p of pending)
    reviews.push({
      kind: p.kind,
      rawName: p.rawName,
      candidateCount: p.candidates.length,
    });
  await logBeaconBrief(admin, {
    stage: "categorize",
    level: "warn",
    ingestionId,
    message: `${pending.length} reference(s) need manual match review`,
  });
}

interface CurationSummary {
  sources: number;
  ingested: number;
  articlesQueued: number;
  discordQueued: number;
  revisions: number;
  filtered: number;
  errors: number;
  /** Posts stored this run to be classified once the AI service answers. */
  held: number;
  /** Held posts classified and routed this run. */
  released: number;
  /** Classify calls the AI service answered this run. */
  aiAnswers: number;
  /** Sources not polled because the X circuit breaker is open. */
  skippedForOutage?: number;
  skipped?: boolean;
  reason?: string;
}

/** Entry point invoked by the curation cron and the CLI. */
export async function runCuration(admin: Admin): Promise<CurationSummary> {
  const deadline = Date.now() + RUN_DEADLINE_MS;
  const settings = await loadBeaconBriefSettings(admin, { strict: true });
  if (!settings.enabled) {
    return {
      sources: 0,
      ingested: 0,
      articlesQueued: 0,
      discordQueued: 0,
      revisions: 0,
      filtered: 0,
      errors: 0,
      held: 0,
      released: 0,
      aiAnswers: 0,
      skipped: true,
      reason: "bb_enabled is off",
    };
  }

  const { data: sources, error: sourcesError } = await admin
    .from("news_sources")
    .select("*")
    .eq("is_active", true);
  // A list that could not be read is not a run with no sources.
  if (sourcesError) throw new Error(`could not read the news sources: ${sourcesError.message}`);

  const summary: CurationSummary = {
    sources: sources?.length ?? 0,
    ingested: 0,
    articlesQueued: 0,
    discordQueued: 0,
    revisions: 0,
    filtered: 0,
    errors: 0,
    held: 0,
    released: 0,
    aiAnswers: 0,
  };
  if (!sources || sources.length === 0) return summary;

  // With no categorize prompt nothing is sorted, so new posts are held as in an
  // AI outage, at no age limit, and the run fails at the end to say so.
  const promptBlank = !settings.prompts.categorize.trim();
  // Built once, before anything is downloaded: a failed settings read stops the
  // run here rather than partway through it.
  const classifyPrompt = promptBlank
    ? ""
    : await classifySystemPrompt(admin, settings, await activeCategorySlugs(admin));
  // Non-confident reference matches opened this run, batched into one digest email.
  const reviews: MatchReview[] = [];

  // Per-run item budget shared across all sources, so a stale cursor cannot dump
  // a large backlog in one run. 0 (or less) means unbounded.
  let remaining =
    settings.maxItemsPerRun > 0
      ? settings.maxItemsPerRun
      : Number.POSITIVE_INFINITY;
  const ageCutoffMs =
    settings.maxPostAgeMinutes > 0 ? settings.maxPostAgeMinutes * 60_000 : 0;

  // A run that starts inside an AI failure ages nothing out.
  const aiWasFailing =
    ((await loadHealth(admin, "ai"))?.consecutive_failures ?? 0) > 0;
  const sourceIds = (sources as NewsSource[]).map((s) => s.id);

  // Recorded the moment it is first seen, so a run that is killed later has
  // still counted it. alsoWaiting is the posts about to be held.
  const outage = { seen: false };
  const reportAiFailure = async (failure: AiFailure, alsoWaiting = 0) => {
    if (outage.seen) return;
    outage.seen = true;
    const held = await countHeldPosts(admin, sourceIds);
    await recordAiFailure(admin, settings, failure, held === null ? null : held + alsoWaiting);
  };

  await reclaimStaleClaims(admin, settings, sourceIds);

  // Held posts go first, oldest first, and need no call to X.
  const release = promptBlank
    ? { used: 0, waiting: true }
    : await releaseHeldPosts({
        admin,
        sources: sources as NewsSource[],
        settings,
        classifyPrompt,
        summary,
        reviews,
        limit: remaining,
        deadline,
        reportAiFailure,
      });
  remaining -= release.used;
  // While the service is failing, or older posts are still waiting, new posts
  // join the queue: that keeps their order and costs no AI call.
  let holding = outage.seen || release.waiting;

  for (const source of sources as NewsSource[]) {
    // Budget exhausted; remaining sources next run. Holding spends none.
    if (!holding && remaining <= 0) break;

    // Ask the circuit breaker before spending a request. While X is down this
    // returns false for every source but one probe per interval, which is what
    // stopped the 2026-07-31 outage from writing 12 identical error rows an hour
    // for 16 hours straight.
    const gate = await beginXCall(admin, settings);
    if (!gate.allowed) {
      summary.skippedForOutage = (summary.skippedForOutage ?? 0) + 1;
      break; // every source shares the one integration; none of them can poll
    }

    const fetched = await fetchSourceItems(source);
    if (!fetched.ok) {
      summary.errors += 1;
      if (fetched.xError) {
        await recordXFailure(admin, settings, fetched.xError);
      }
      await admin
        .from("news_sources")
        .update({
          last_polled_at: new Date().toISOString(),
          last_poll_status: "error",
          last_poll_error: fetched.error ?? "unknown",
          external_account_id: fetched.accountId ?? source.external_account_id,
          updated_at: new Date().toISOString(),
        })
        .eq("id", source.id);
      await logBeaconBrief(admin, {
        stage: "ingest",
        level: "error",
        sourceId: source.id,
        message: fetched.error ?? "fetch failed",
      });
      continue;
    }
    await recordXSuccess(admin);

    if (fetched.truncatedByPageBudget) {
      await logBeaconBrief(admin, {
        stage: "ingest",
        level: "warn",
        sourceId: source.id,
        message:
          "source exceeded the per-poll page budget; oldest new posts deferred to a later run",
      });
    }

    const uninitialized = !source.last_cursor;
    // Oldest first so the cursor advances monotonically and revisions link to
    // prior ingestions.
    let items = [...fetched.items].reverse();

    if (uninitialized) {
      // Cold start: adding a source means "watch from now". Process only the
      // most recent backfillCount posts (0 = nothing on the first poll).
      const n = settings.backfillCount > 0 ? settings.backfillCount : 0;
      items = n > 0 ? items.slice(-n) : [];
      if (n === 0) {
        await logBeaconBrief(admin, {
          stage: "ingest",
          sourceId: source.id,
          message: "cold start: watching from now (no backfill)",
        });
      }
    }

    // Time order decides the cursor; processing order puts each post after any
    // post in this batch it quotes, replies to, retweets or edits, so the link
    // to it can be found (./thread.ts orderForThreads). The cursor only ever
    // advances past a post once it and every older post are done, so a
    // failure mid-batch can never skip an older post that was reordered later.
    const chronological = items;
    const done = new Set<string>();
    let cursorId: string | null = null;
    const ordered = orderForThreads(items);
    for (const [index, item] of ordered.entries()) {
      // Age cutoff: stale posts are ingested for the audit/dedup record but never
      // routed to Discord or article creation.
      const skipStale =
        !aiWasFailing &&
        ageCutoffMs > 0 &&
        Date.now() - new Date(item.created_at).getTime() > ageCutoffMs;
      let processed = false;
      try {
        let handled = false;
        // Out of budget or time: the rest of this download is held, not
        // dropped, so X is not asked for it again.
        const defer =
          holding || (!skipStale && (remaining <= 0 || Date.now() >= deadline));
        if (!defer) {
          remaining -= 1;
          try {
            await processItem(
              admin,
              source,
              item,
              settings,
              classifyPrompt,
              summary,
              skipStale,
              reviews,
            );
            handled = true;
          } catch (err) {
            if (err instanceof AiServiceError) {
              holding = true;
              await reportAiFailure(err.failure, ordered.length - index);
            } else if (!(err instanceof AiAnswerError)) {
              throw err;
            }
            // An unusable answer holds this post only; the release sorts out
            // whether the fault is the post's or the service's.
            summary.errors += 1;
            await logBeaconBrief(admin, {
              stage: "error",
              level: "warn",
              sourceId: source.id,
              message: err.message,
            });
          }
        }
        if (!handled && (await holdPost(admin, source.id, item))) {
          summary.held += 1;
        }
        processed = true;
      } catch (err) {
        summary.errors += 1;
        await logBeaconBrief(admin, {
          stage: "error",
          level: "error",
          sourceId: source.id,
          message:
            err instanceof Error ? err.message : "item processing failed",
        });
        // A post the database refuses for what is in it would stop its source
        // for good, and X bills every download of it.
        processed = await holdUnsavablePost(admin, settings, source.id, item, err, skipStale);
      }
      if (!processed) {
        // Do NOT advance the cursor past a failed item. Stop this source for the
        // run so the next poll re-fetches from the last success and retries the
        // failed item (the unique constraint dedupes the already-ingested ones).
        await logBeaconBrief(admin, {
          stage: "error",
          level: "warn",
          sourceId: source.id,
          message: `stopped at ${item.source_external_id}; will retry next run`,
        });
        break;
      }
      done.add(item.source_external_id);
      // Incremental cursor advance: persist progress per item so an interrupted
      // or budget-capped run never reprocesses what it already handled.
      const nextCursor = safeCursor(chronological, done);
      if (nextCursor && nextCursor !== cursorId) {
        cursorId = nextCursor;
        await admin
          .from("news_sources")
          .update({
            last_cursor: cursorId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", source.id);
      }
    }

    // Reconcile poll status. The cursor was already advanced incrementally per
    // processed item, so we do NOT re-write it here. The one exception is a cold
    // start with nothing to process (backfillCount 0, or no posts): advance to
    // "now" (newestId) so we watch forward instead of re-scanning history.
    const pollUpdate: Database["public"]["Tables"]["news_sources"]["Update"] = {
      last_polled_at: new Date().toISOString(),
      last_poll_status: "success",
      last_poll_error: null,
      external_account_id: fetched.accountId ?? source.external_account_id,
      updated_at: new Date().toISOString(),
    };
    if (uninitialized && items.length === 0 && fetched.newestId) {
      pollUpdate.last_cursor = fetched.newestId;
    }
    await admin.from("news_sources").update(pollUpdate).eq("id", source.id);
  }

  if (promptBlank) {
    throw new Error("the categorize prompt is empty, so new posts are held and none were sorted");
  }

  // Only the classify call is tracked. A failing follow-up or merge gate call
  // fails open (a possible duplicate story) and is not reported as an outage.
  if (!outage.seen && summary.aiAnswers > 0) {
    await recordAiSuccess(admin, await countHeldPosts(admin, sourceIds));
  }

  // One digest email per run listing every reference that needs manual review.
  if (reviews.length > 0) {
    await sendBeaconBriefMatchDigestEmail({ reviews });
  }

  return summary;
}

/**
 * Classify and route held posts, oldest first, within this run's budget. The
 * first one doubles as the test of whether the AI service is back.
 *
 * A post that fails on its own (refused, or an unusable answer) is set aside
 * only when the service answered AFTER that failure, so an outage that starts
 * mid-run sets nothing aside. When no later post gave that proof, one probe
 * call does.
 */
async function releaseHeldPosts(args: {
  admin: Admin;
  sources: NewsSource[];
  settings: Awaited<ReturnType<typeof loadBeaconBriefSettings>>;
  classifyPrompt: string;
  summary: CurationSummary;
  reviews: MatchReview[];
  limit: number;
  deadline: number;
  reportAiFailure: (failure: AiFailure) => Promise<void>;
}): Promise<{ used: number; waiting: boolean }> {
  const { admin, sources, settings, classifyPrompt, summary, reviews } = args;
  const sourceIds = sources.map((s) => s.id);
  const rows = await loadHeldPosts(admin, sourceIds, args.limit);
  if (rows.length === 0) return { used: 0, waiting: false };

  const byExternalId = new Map(rows.map((r) => [`${r.source_id}:${r.source_external_id}`, r]));
  const failed: Array<{ row: Ingestion; error: unknown; answersBefore: number }> = [];
  let used = 0;

  for (const item of orderForThreads(rows.map(itemFromHeldRow))) {
    if (Date.now() >= args.deadline) break;
    const row = byExternalId.get(`${item.source_id}:${item.source_external_id}`);
    const source = sources.find((s) => s.id === item.source_id);
    if (!row || !source) continue;
    used += 1;
    const claim: HeldClaim = { id: row.id, lost: false, detail: row.filter_detail };
    try {
      await processItem(admin, source, item, settings, classifyPrompt, summary, false, reviews, claim);
      if (!claim.lost) summary.released += 1;
    } catch (err) {
      summary.errors += 1;
      failed.push({ row, error: err, answersBefore: summary.aiAnswers });
      await logBeaconBrief(admin, {
        stage: "error",
        level: "error",
        sourceId: source.id,
        ingestionId: row.id,
        message: err instanceof Error ? err.message : "held post failed",
      });
      const serviceDown = err instanceof AiServiceError && err.failure.kind !== "rejected";
      if (serviceDown || failed.length >= MAX_HELD_FAILURES) break;
    }
  }

  let outage: AiFailure | null = null;
  const unproven: Array<{ id: string; message: string }> = [];
  for (const { row, error, answersBefore } of failed) {
    const message = error instanceof Error ? error.message : "held post failed";
    if (error instanceof AiServiceError && error.failure.kind !== "rejected") {
      outage = error.failure;
    } else if (error instanceof AiServiceError || error instanceof AiAnswerError) {
      if (summary.aiAnswers > answersBefore) {
        await setAsideHeldPost(admin, settings, row.id, message);
      } else {
        unproven.push({ id: row.id, message });
      }
    } else {
      await noteReleaseFailure(admin, settings, row, message);
    }
  }

  if (!outage && unproven.length > 0) {
    outage = await probeAiService(admin, settings, classifyPrompt, summary);
    if (!outage) {
      for (const { id, message } of unproven) {
        await setAsideHeldPost(admin, settings, id, message);
      }
    }
  }
  if (outage) await args.reportAiFailure(outage);

  const left = await countHeldPosts(admin, sourceIds);
  return { used, waiting: left === null || left > 0 };
}

/**
 * One classify call on a fixed sentence, with the model, prompt and schema a
 * real post gets. Null when it is answered; otherwise the service, the model or
 * the request shape is at fault and no post should be blamed.
 */
async function probeAiService(
  admin: Admin,
  settings: Awaited<ReturnType<typeof loadBeaconBriefSettings>>,
  classifyPrompt: string,
  summary: CurationSummary,
): Promise<AiFailure | null> {
  try {
    const answer = await classify(
      {
        admin,
        stage: "categorize",
        model: settings.modelTriage,
        system: classifyPrompt,
        userContent: JSON.stringify(PROBE_POST),
        schema: CATEGORIZE_SCHEMA as unknown as Record<string, unknown>,
        maxTokens: 1536,
      },
      summary,
    );
    return answer
      ? null
      : { kind: "rejected", status: null, detail: "the check call got no usable answer" };
  } catch (err) {
    if (err instanceof AiServiceError) return err.failure;
    throw err;
  }
}

async function activeCategorySlugs(admin: Admin): Promise<string> {
  const { data, error } = await admin
    .from("news_categories")
    .select("slug")
    .eq("is_active", true)
    .order("display_order");
  if (error) throw new Error(`could not read the news categories: ${error.message}`);
  return (data ?? []).map((c) => c.slug).join(", ");
}

/**
 * Compute the event key for a post from everything we know about it.
 *
 * The classifier's own suggested title and slug go into the haystack alongside the
 * post text, because the text alone is sometimes just a stat line or a quote-tweet
 * stub, and the slug is what says which event it belongs to. See ./event-key.ts.
 */
function eventKeyForPost(
  item: BeaconBriefSourceItem,
  ai: CategorizeResult,
  playerIds: string[],
): string | null {
  const kind = classifyEventKind([
    item.text,
    item.quoted?.text,
    item.retweeted?.text,
    ai.suggested_title,
    ai.suggested_slug,
    (ai.tags ?? []).join(" "),
  ]);
  return buildEventKey(kind, playerIds);
}

interface DuplicateMatch {
  target: FollowupCandidate;
  route: MatchRoute;
}

/**
 * Decide whether this post belongs to a story we have already published.
 *
 * Three passes, cheapest first, and the first hit wins.
 *
 *   1. Exact event key. Same kind of event, same set of people, inside the window.
 *      Free, deterministic, and it OUTRANKS the relevance-tier floor: a proven
 *      same-event match is never "too important to merge", because six articles about
 *      one signing is the failure the floor exists to prevent, not an instance of it
 *      working.
 *   2. Overlapping event key. Same kind, some of the same people, different set. One
 *      cheap triage call against a short list the model has a real chance of judging.
 *   3. No key at all (unresolved names, or an event kind we cannot read). Falls back
 *      to the original behavior: recent stories filtered by the shared-subject gate.
 *
 * Each pass asks the article table first (legacy stories) and then the Relay
 * table (lib/relays/duplicates.ts). With the article path off, the Relay pass is
 * the one that fires; the article pass stays so a post about a story that still
 * has a live legacy article folds into it rather than beside it.
 *
 * Returns the story to merge into (an article, a Relay, or both), or null to
 * write our own.
 */
async function findDuplicateTarget(
  admin: Admin,
  source: NewsSource,
  item: BeaconBriefSourceItem,
  settings: Awaited<ReturnType<typeof loadBeaconBriefSettings>>,
  opts: {
    subject: PostSubject;
    lookbackHours: number;
    eventKey: string | null;
  },
): Promise<DuplicateMatch | null> {
  // 1. Exact event key.
  if (opts.eventKey) {
    const exact = await findExactEventMatch(admin, {
      eventKey: opts.eventKey,
      windowHours: settings.eventKeyWindowHours,
    });
    if (exact) {
      await logBeaconBrief(admin, {
        stage: "revision_link",
        sourceId: source.id,
        message: `same event as "${exact.title}" (event key ${opts.eventKey}); folding in without asking the model`,
      });
      return {
        route: "event_key",
        target: {
          ingestion_id: exact.ingestion_id,
          article_id: exact.article_id,
          title: exact.title,
          summary: "",
          player_ids: opts.subject.playerIds,
          team_ids: opts.subject.teamIds,
        },
      };
    }
    const exactRelay = await findExactRelayMatch(admin, {
      eventKey: opts.eventKey,
      windowHours: settings.eventKeyWindowHours,
    });
    if (exactRelay) {
      await logBeaconBrief(admin, {
        stage: "revision_link",
        sourceId: source.id,
        message: `same event as relay "${exactRelay.title}" (event key ${opts.eventKey}); folding in without asking the model`,
      });
      return { route: "event_key", target: exactRelay };
    }
  }

  // The size floor still governs the two model-judged passes below, where a wrong
  // merge is a real risk. It is disabled by default (migration 0177) but stays
  // honored so the knob keeps working for anyone who turns it back on.
  if (mergeBlockedByTier(opts.subject, settings.mergeBlockRelevanceTier)) {
    await logBeaconBrief(admin, {
      stage: "revision_link",
      sourceId: source.id,
      message: `major news (relevance tier ${opts.subject.relevanceTier}) and no exact event match; writing its own article`,
    });
    return null;
  }

  // 2. Overlapping event key.
  if (opts.eventKey) {
    const [articleOverlaps, relayOverlaps] = await Promise.all([
      loadOverlapCandidates(admin, {
        eventKey: opts.eventKey,
        windowHours: settings.eventKeyWindowHours,
      }),
      loadRelayOverlapCandidates(admin, {
        eventKey: opts.eventKey,
        windowHours: settings.eventKeyWindowHours,
      }),
    ]);
    const overlaps = [...articleOverlaps, ...relayOverlaps];
    if (overlaps.length > 0) {
      const matched = await findFollowupTarget({
        admin,
        settings,
        post: compactItem(item),
        candidates: overlaps,
        sourceId: source.id,
      });
      if (matched) return { route: "model", target: matched };
      return null;
    }
  }

  // 3. No usable key: the original path, now across every source rather than one.
  const [articleCandidates, relayCandidates] = await Promise.all([
    loadFollowupCandidates(admin, { lookbackHours: opts.lookbackHours }),
    loadRecentRelayCandidates(admin, { lookbackHours: opts.lookbackHours }),
  ]);
  const candidates = [...articleCandidates, ...relayCandidates];
  const eligible = eligibleMergeCandidates(opts.subject, candidates);
  if (eligible.length < candidates.length) {
    await logBeaconBrief(admin, {
      stage: "revision_link",
      sourceId: source.id,
      message: `${candidates.length - eligible.length} of ${candidates.length} follow-up candidate(s) rejected: no shared player or team with this post`,
    });
  }
  const matched = await findFollowupTarget({
    admin,
    settings,
    post: compactItem(item),
    candidates: eligible,
    sourceId: source.id,
  });
  return matched ? { route: "model", target: matched } : null;
}

/**
 * Insert a post as a revision of an earlier one: patch the existing Discord card
 * and, when the change is critical, queue a rewrite of the existing article.
 *
 * Shared by both revision paths (a native source edit, and an AI-linked follow-up)
 * so they behave identically. aiStored is null only for native edits, which reach
 * here without a classification; every other caller now has one, which is why a
 * merged post finally carries its own ai_result and context_score instead of the
 * nulls that used to make merged rows unreadable after the fact.
 */
async function processRevision(
  admin: Admin,
  source: NewsSource,
  item: BeaconBriefSourceItem,
  settings: Awaited<ReturnType<typeof loadBeaconBriefSettings>>,
  summary: CurationSummary,
  opts: {
    revisionOfIngestionId: string;
    revisionTargetArticleId: string | null;
    aiStored: Json | null;
    contextScore: number | null;
    /** Null for native edits, which reach here with no classification. */
    eventKey?: string | null;
    /**
     * True when the event key proved this is the same event. The rewrite triage below
     * is skipped in that case: the merge gate in ./merge.ts asks the better question
     * ("does this change the article?") at the same price, and the worker owns it, so
     * asking twice would spend twice.
     */
    provenSameEvent?: boolean;
    /**
     * True only when the source rewrote its OWN post. Decides what happens in Discord:
     * an edited post patches the card it already has, a separate post about the same
     * story gets a card of its own.
     */
    nativeEdit?: boolean;
    /**
     * How the story was matched, which decides how long its Discord card stays
     * open to this post (lib/relays/threads.ts resolveCardHost).
     */
    route?: MatchRoute;
    /** Discord role ids to mention, when this post gets its own card. */
    roleIds?: string[];
    /** The Relay the matched story already has, when the matcher found one. */
    targetRelayId?: string | null;
    /** The classification, for writing this post's own Relay. Null for native edits. */
    ai?: CategorizeResultWithRelay | null;
    refs?: { categoryId: string | null; playerIds: string[]; teamIds: string[] } | null;
    nflState?: NflStateLike | null;
    /** The post as the pipeline received it, for the Relay write. */
    item?: BeaconBriefSourceItem;
    /** The held row this post already has, when it is being released. */
    claim?: HeldClaim | null;
    /** Names that need review, opened once this post has a Relay to link them to. */
    pending?: PendingReferenceMatch[];
    reviews?: MatchReview[];
  },
): Promise<void> {
  // Revisions insert immediately: the patch job needs the row id, and there is
  // no inline AI gate that could fail before the row is needed.
  const { data: inserted, error: insErr } = await saveIngestion(
    admin,
    {
      source_id: source.id,
      source_type: item.source_type,
      source_external_id: item.source_external_id,
      external_url: item.external_url,
      author_handle: item.author_handle,
      text: item.text,
      media: item.media as unknown as Json,
      quoted: (item.quoted as unknown as Json) ?? null,
      retweeted: (item.retweeted as unknown as Json) ?? null,
      metadata: (item.raw as Json) ?? {},
      is_revision: true,
      revision_of_ingestion_id: opts.revisionOfIngestionId,
      ai_result: opts.aiStored,
      context_score: opts.contextScore,
      event_key: opts.eventKey ?? null,
      status: "processing",
      // The claim time while 'processing' (./held.ts reclaimStaleClaims).
      processed_at: new Date().toISOString(),
    },
    opts.claim ?? null,
  );
  if (insErr || !inserted) {
    await logBeaconBrief(admin, {
      stage: "ingest",
      level: "warn",
      sourceId: source.id,
      message: `insert skipped (${insErr?.message ?? "no row"})`,
    });
    return;
  }
  const ingestionId = inserted.id;
  let relayFailed = false;
  let cardMissing = false;
  summary.ingested += 1;
  summary.revisions += 1;
  await logBeaconBrief(admin, {
    stage: "ingest",
    sourceId: source.id,
    ingestionId,
    message: `ingested ${item.source_external_id} (revision)`,
  });

  // A native source edit: the reporter rewrote the post we already carded. There
  // is no new post, so there is nothing to announce, and the existing card is
  // edited in place. When the earlier post has a Relay, the edit is folded into
  // it by refreshRelayForNativeEdit (called from processItem) before the patch
  // job runs, so the card is re-rendered from the corrected Relay.
  if (opts.nativeEdit) {
    const priorRelay = await loadRelayForIngestion(admin, opts.revisionOfIngestionId);
    const queued = await enqueueQueueJob(admin, "discord_patch", {
      ingestion_id: ingestionId,
      target_ingestion_id: opts.revisionOfIngestionId,
      ...(priorRelay ? { relay_id: priorRelay.id } : {}),
    });
    if (queued) summary.discordQueued += 1;
  } else if (opts.ai && opts.refs && opts.item) {
    // A separate post about a story we already have. The merge gate decides,
    // against the earlier Relay's headline and facts, whether this post adds
    // anything. No new information means the post is recorded as a revision and
    // no Relay is written; new information means a new Relay with
    // follows_relay_id pointing at the earlier one, and its own Discord card.
    // Nothing is rewritten (plan section 4.4).
    const named = opts.targetRelayId
      ? await admin.from("relays").select("*").eq("id", opts.targetRelayId).maybeSingle()
      : null;
    if (named?.error) throw new Error(`relay could not be read: ${named.error.message}`);
    const target = named?.data ?? (await loadRelayForIngestion(admin, opts.revisionOfIngestionId));

    let addsNewInformation = true;
    if (target) {
      // Everything the story's card already says, not only the matched Relay:
      // a third post repeating what the second added is not new either.
      const hostId = cardHostId(target);
      const onCard = (await loadCardUpdates(admin, hostId)).filter(
        (r) => r.status === "published" && r.id !== target.id,
      );
      if (hostId !== target.ingestion_id) {
        const hostRelay = await loadRelayForIngestion(admin, hostId);
        if (hostRelay && hostRelay.status === "published" && hostRelay.id !== target.id) onCard.unshift(hostRelay);
      }
      const factsLine = (facts: unknown) =>
        parseRelayFacts(facts)
          .map((f) => `${f.label}: ${f.value}`)
          .join(". ");
      const gate = await postAddsNewInformation({
        admin,
        settings,
        article: {
          title: target.headline,
          tl_dr: [factsLine(target.facts), ...onCard.map((r) => `${r.headline} ${factsLine(r.facts)}`.trim())]
            .filter(Boolean)
            .join(". "),
          content_md: target.timeline,
        },
        post: compactItem(opts.item),
        ingestionId,
      });
      addsNewInformation = gate.addsNewInformation;
      if (!addsNewInformation) {
        await logBeaconBrief(admin, {
          stage: "revision_link",
          sourceId: source.id,
          ingestionId,
          message: `folded into relay "${target.headline}" with no new relay: the post adds nothing the relay does not already say`,
        });
      }
    }

    if (addsNewInformation) {
      // One card per story: join the story's card while it is still news,
      // else post a card of its own (lib/relays/threads.ts).
      const host = await resolveCardHost(admin, {
        targetRelay: target ?? null,
        route: opts.route ?? "model",
        editWindowMinutes: settings.discordEditWindowMinutes,
        coalesceMinutes: settings.discordCoalesceMinutes,
      });
      await logBeaconBrief(admin, {
        stage: "revision_link",
        sourceId: source.id,
        ingestionId,
        message: `Discord: ${host.why}`,
      });
      try {
        const written = await writeRelay(admin, {
          ingestion: {
            id: ingestionId,
            text: opts.item.text,
            quoted: (opts.item.quoted as unknown as Json) ?? null,
            retweeted: (opts.item.retweeted as unknown as Json) ?? null,
            author_handle: opts.item.author_handle,
            external_url: opts.item.external_url,
            created_at: opts.item.created_at,
            metadata: (opts.item.raw as Json) ?? {},
          },
          ai: opts.ai,
          refs: opts.refs,
          nflState: opts.nflState ?? null,
          followsRelayId: target?.id ?? null,
          discord: true,
          discordDelaySeconds: settings.discordHoldSeconds,
          discordCardHostIngestionId: host.hostIngestionId,
        });
        if (written.discordQueued) summary.discordQueued += 1;
        cardMissing = cardNotQueued(written);
      } catch (err) {
        // The revision row already exists, so a throw here would leave it
        // looking processed: the dedupe skips it on every later run and the
        // follow-up never becomes a Relay or a card, with nobody told. Recorded
        // where a person will see it instead, the same way the root path does.
        relayFailed = true;
        const message = err instanceof Error ? err.message : String(err);
        await recordRelayWriteFailure(admin, ingestionId, message);
        await logBeaconBrief(admin, {
          stage: "error",
          level: "error",
          ingestionId,
          message: `relay write failed for follow-up ${ingestionId}: ${message}`,
        });
      }
      await openMatchModeration(admin, ingestionId, opts.pending ?? [], opts.reviews ?? []);
    }
  }

  // The legacy article path. Off by default since migration 0285; kept so an
  // admin can turn it back on without a deploy. The worker runs the merge gate
  // against the full article body immediately before the rewrite.
  if (opts.revisionTargetArticleId && settings.articleWriteEnabled) {
    const queued = await enqueueQueueJob(admin, "article_write", {
      ingestion_id: ingestionId,
      mode: "rewrite",
      article_id: opts.revisionTargetArticleId,
    });
    if (queued) summary.articlesQueued += 1;
  }
  // Left 'processing' when the card could not be queued, for a later run.
  if (relayFailed || cardMissing) return;
  await admin
    .from("news_ingestions")
    .update({ status: "revised", processed_at: new Date().toISOString() })
    .eq("id", ingestionId);
}

/**
 * Fold a native edit into the earlier post's Relay.
 *
 * The reporter rewrote their own post, so the Relay extracted from the old text
 * may now carry a figure the post no longer states. Re-classify the edited text
 * and hand the new extraction to updateRelayText, which re-runs the grounding
 * check against the EDITED post and patches the card. A failed classify request
 * throws, so the edit is held and tried again. An answer with no usable Relay,
 * or an update that was refused, opens a Moderation item naming the Relay.
 */
async function refreshRelayForNativeEdit(
  admin: Admin,
  source: NewsSource,
  item: BeaconBriefSourceItem,
  settings: Awaited<ReturnType<typeof loadBeaconBriefSettings>>,
  priorIngestionId: string,
  summary: CurationSummary,
  classifyPrompt: string,
): Promise<void> {
  const relay = await loadRelayForIngestion(admin, priorIngestionId);
  if (!relay || relay.status === "retracted") return;
  // Asked before the paid call: with Moderation unreadable the edit is retried.
  await hasOpenCorrection(admin, priorIngestionId);
  const ai = await classify(
    {
      admin,
      stage: "categorize",
      model: settings.modelTriage,
      system: classifyPrompt,
      userContent: await classifyContent(admin, compactItem(item)),
      schema: CATEGORIZE_SCHEMA as unknown as Record<string, unknown>,
      ingestionId: priorIngestionId,
      sourceId: source.id,
      maxTokens: 1024,
    },
    summary,
  );
  // Saved even with no usable answer, so the owner's correction is checked
  // against the edited post.
  await saveEditedPost(admin, priorIngestionId, item);

  const extraction = ai ? normalizeRelayExtraction(ai.relay) : null;
  if (!extraction) {
    await openCorrectionReview(admin, priorIngestionId, relay, "the edited post gave no usable Relay");
    await logBeaconBrief(admin, {
      stage: "revision_link",
      level: "warn",
      sourceId: source.id,
      ingestionId: priorIngestionId,
      message: "native edit: re-classification returned no relay; the earlier relay stands and is in Moderation",
    });
    return;
  }
  const result = await updateRelayText(
    admin,
    relay.id,
    {
      headline: extraction.headline,
      facts: extraction.facts,
      timeline: extraction.timeline,
      availability: extraction.availability,
    },
    { publishIfGrounded: relay.status === "published", ai: ai ?? undefined },
  );
  if (!result.ok) {
    await openCorrectionReview(admin, priorIngestionId, relay, result.error ?? "the update failed");
  }
  await logBeaconBrief(admin, {
    stage: "revision_link",
    level: result.ok && !result.warning ? "info" : "warn",
    sourceId: source.id,
    ingestionId: priorIngestionId,
    message: result.ok
      ? `native edit folded into relay (${result.status})${result.warning ? `. ${result.warning}` : ""}`
      : `native edit could not update the relay: ${result.error}`,
  });
}

/**
 * The edited text is now the post of record for the Relay's grounding check,
 * and the edited post's images and quoted context are what the card shows: a
 * reporter often edits a post to ADD the photo, and the card renders its images
 * from this row. metadata keeps the original raw object, by rule.
 */
async function saveEditedPost(admin: Admin, ingestionId: string, item: BeaconBriefSourceItem): Promise<void> {
  const write = (post: BeaconBriefSourceItem) =>
    admin
      .from("news_ingestions")
      .update({
        text: post.text,
        media: post.media as unknown as Json,
        quoted: (post.quoted as unknown as Json) ?? null,
        retweeted: (post.retweeted as unknown as Json) ?? null,
      })
      .eq("id", ingestionId);
  let { error } = await write(item);
  // Text the database refuses (a NUL, say) is saved cleaned, or this post
  // would stop its source for good.
  if (error && DATA_ERROR.test(error.code ?? "")) ({ error } = await write(storable(item)));
  if (error) throw new SaveError(`the edited post could not be saved: ${error.message}`, error.code);
}

/** Whether this post already has an open correction item. A failed read throws. */
async function hasOpenCorrection(admin: Admin, ingestionId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("beacon_brief_moderation")
    .select("detail")
    .eq("ingestion_id", ingestionId)
    .eq("status", "pending")
    .eq("type", "failed_task");
  if (error) throw new Error(`moderation could not be read: ${error.message}`);
  return (data ?? []).some(
    (r) => (r.detail as { job_type?: unknown } | null)?.job_type === "relay_correction",
  );
}

/**
 * Ask the owner to check a Relay whose source post was edited and that was not
 * updated to match. One open item per post. Throws when it cannot be saved, so
 * the edit is not recorded as handled with nobody told.
 */
async function openCorrectionReview(
  admin: Admin,
  ingestionId: string,
  relay: { id: string; headline: string },
  why: string,
): Promise<void> {
  if (await hasOpenCorrection(admin, ingestionId)) return;
  const { error } = await admin.from("beacon_brief_moderation").insert({
    ingestion_id: ingestionId,
    article_id: null,
    type: "failed_task",
    status: "pending",
    detail: {
      job_type: "relay_correction",
      relay_id: relay.id,
      error: `Relay "${relay.headline}" was not updated: ${why}`.slice(0, 400),
      attempts: 1,
    } as unknown as JsonColumn,
  });
  if (error) throw new Error(`the correction could not be put in Moderation: ${error.message}`);
}

/**
 * The row an edited post edits: the one that carries the story.
 *
 * X gives an edit the ids of EVERY earlier version, and the row we hold may be
 * any of them. The old lookup matched only the version immediately before, so
 * a second edit found the first edit's revision row, which has no Relay and no
 * card, and the correction went nowhere. Preference: a row with a Relay (the
 * post the story was written from), then a root row, then the exact previous
 * version as before. Same source only, as before: a native edit is always the
 * same account's own post.
 */
async function findNativeEditPrior(
  admin: Admin,
  sourceId: string,
  item: BeaconBriefSourceItem,
): Promise<{ id: string; article_id: string | null; source_external_id: string; hasRelay: boolean } | null> {
  const earlier = earlierEditIds(item.raw, item.source_external_id).filter((id) => /^\d{1,25}$/.test(id));
  if (item.edit_of_external_id && /^\d{1,25}$/.test(item.edit_of_external_id) && !earlier.includes(item.edit_of_external_id)) {
    earlier.unshift(item.edit_of_external_id);
  }
  const exact = async () => {
    if (!item.edit_of_external_id) return null;
    const { data, error } = await admin
      .from("news_ingestions")
      .select("id, article_id, source_external_id")
      .eq("source_id", sourceId)
      .eq("source_external_id", item.edit_of_external_id)
      .neq("status", HELD_STATUS)
      .maybeSingle();
    if (error) throw new Error(`the edited post's earlier version could not be read: ${error.message}`);
    if (!data) return null;
    const { count, error: countError } = await admin
      .from("relays")
      .select("id", { count: "exact", head: true })
      .eq("ingestion_id", data.id);
    if (countError) throw new Error(`relay could not be read: ${countError.message}`);
    return { ...data, hasRelay: (count ?? 0) > 0 };
  };
  if (earlier.length === 0) return exact();

  const { data: rows, error } = await admin
    .from("news_ingestions")
    .select("id, article_id, source_external_id, is_revision, created_at")
    .eq("source_id", sourceId)
    .overlaps("source_external_ids", earlier)
    .neq("status", HELD_STATUS)
    .order("created_at", { ascending: true })
    .limit(20);
  if (error || !rows || rows.length === 0) return exact();

  const { data: relays, error: relaysError } = await admin
    .from("relays")
    .select("ingestion_id")
    .in(
      "ingestion_id",
      rows.map((r) => r.id),
    );
  if (relaysError) throw new Error(`relays could not be read: ${relaysError.message}`);
  const withRelay = new Set((relays ?? []).map((r) => r.ingestion_id));
  const pick =
    rows.find((r) => withRelay.has(r.id)) ??
    rows.find((r) => !r.is_revision) ??
    rows.find((r) => r.source_external_id === item.edit_of_external_id) ??
    null;
  return pick
    ? {
        id: pick.id,
        article_id: pick.article_id,
        source_external_id: pick.source_external_id,
        hasRelay: withRelay.has(pick.id),
      }
    : exact();
}

async function processItem(
  admin: Admin,
  source: NewsSource,
  item: BeaconBriefSourceItem,
  settings: Awaited<ReturnType<typeof loadBeaconBriefSettings>>,
  classifyPrompt: string,
  summary: CurationSummary,
  skipStale: boolean,
  reviews: MatchReview[],
  claim: HeldClaim | null = null,
): Promise<void> {
  // Dedup: skip if we already ingested this source post. A released post is its
  // own row, so it is not looked up.
  const { data: existing } = claim
    ? { data: null }
    : await admin
        .from("news_ingestions")
        .select("id")
        .eq("source_id", source.id)
        .eq("source_external_id", item.source_external_id)
        .maybeSingle();
  if (existing) {
    await logBeaconBrief(admin, {
      stage: "dedupe",
      sourceId: source.id,
      message: `already ingested ${item.source_external_id}`,
    });
    return;
  }

  // Age cutoff: record the post for audit/dedup but do not route it anywhere.
  if (skipStale) {
    // A correction to a story is not dropped unseen: its Relay goes to the
    // owner first. No AI call for a post past the limit.
    if (item.is_native_edit && item.edit_of_external_id) {
      const prior = await findNativeEditPrior(admin, source.id, item);
      const relay = prior?.hasRelay ? await loadRelayForIngestion(admin, prior.id) : null;
      if (prior && relay && relay.status !== "retracted") {
        await saveEditedPost(admin, prior.id, item);
        await openCorrectionReview(admin, prior.id, relay, "the edit was first seen after the age limit");
      }
    }
    const { data: dropped } = await saveIngestion(
      admin,
      {
        source_id: source.id,
        source_type: item.source_type,
        source_external_id: item.source_external_id,
        external_url: item.external_url,
        author_handle: item.author_handle,
        text: item.text,
        media: item.media as unknown as Json,
        status: "dropped_no_context",
        metadata: (item.raw as Json) ?? {},
        processed_at: new Date().toISOString(),
      },
      null,
    );
    await logBeaconBrief(admin, {
      stage: "ingest",
      level: "info",
      sourceId: source.id,
      ingestionId: dropped?.id ?? null,
      message: "skipped: post older than max age cutoff",
    });
    return;
  }

  // Revision detection, part 1: a native source edit. Deterministic, costs no AI
  // call, and is a revision by definition (the source rewrote its own post), so it
  // short-circuits ahead of every gate below exactly as it always has.
  if (item.is_native_edit && item.edit_of_external_id) {
    const found = await findNativeEditPrior(admin, source.id, item);
    // An edit of a post that never became a story (a quote that added nothing,
    // a post the filters held back) has no Relay to correct and no card to
    // patch, so taking the native-edit path would swallow it: the edit may be
    // exactly where the new fact is. It goes through the full pipeline
    // instead, where the thread link still ties it to the story it belongs to.
    // A legacy article-backed post keeps the native path, as before.
    const prior = found && (found.hasRelay || found.article_id) ? found : null;
    if (found && !prior) {
      await logBeaconBrief(admin, {
        stage: "revision_link",
        sourceId: source.id,
        message: `edit of ${found.source_external_id}, which has no Relay; processing the edited post as a post in its own right`,
      });
    }
    if (prior) {
      await logBeaconBrief(admin, {
        stage: "revision_link",
        sourceId: source.id,
        message: `native edit of ${prior.source_external_id}`,
      });
      // The Relay is corrected first so the discord_patch job queued by
      // processRevision renders the edited text rather than the old one.
      await refreshRelayForNativeEdit(admin, source, item, settings, prior.id, summary, classifyPrompt);
      await processRevision(admin, source, item, settings, summary, {
        revisionOfIngestionId: prior.id,
        revisionTargetArticleId: prior.article_id,
        aiStored: null,
        contextScore: null,
        nativeEdit: true,
        claim,
      });
      return;
    }
  }

  // The common ingestion row payload (our UUID identity). Built once and reused by
  // both insert paths below.
  const baseRow = {
    source_id: source.id,
    source_type: item.source_type,
    source_external_id: item.source_external_id,
    external_url: item.external_url,
    author_handle: item.author_handle,
    text: item.text,
    media: item.media as unknown as Json,
    quoted: (item.quoted as unknown as Json) ?? null,
    retweeted: (item.retweeted as unknown as Json) ?? null,
    metadata: (item.raw as Json) ?? {},
  };

  // Gate 1 (keyword pre-filter): a post containing any blocked keyword is
  // diverted to the Filtered review queue BEFORE the AI call, so non-football
  // noise never reaches Discord or an article and we skip the AI cost. Native
  // edits returned above and skip this; a possible AI follow-up does NOT, because
  // the follow-up decision now happens after classification and an off-sport post
  // should never merge into a football story either. Force-push from the review
  // queue bypasses this gate, so a forced post can never loop back into filtered.
  if (settings.keywordFilterEnabled) {
    const blocklist = parseBlocklist(settings.keywordFilter);
    const haystack = [item.text, item.quoted?.text, item.retweeted?.text]
      .filter(Boolean)
      .join("\n");
    const matched = matchBlockedKeywords(haystack, blocklist);
    if (matched.length > 0) {
      const { data: inserted } = await saveIngestion(
        admin,
        {
          ...baseRow,
          is_revision: false,
          revision_of_ingestion_id: null,
          status: "filtered",
          filter_reason: "keyword",
          filter_detail: { matched_terms: matched } as unknown as Json,
          processed_at: new Date().toISOString(),
        },
        claim,
      );
      summary.filtered += 1;
      await logBeaconBrief(admin, {
        stage: "ingest",
        sourceId: source.id,
        ingestionId: inserted?.id ?? null,
        message: `filtered (keyword: ${matched.join(", ")})`,
      });
      return;
    }
  }

  // New post: classify + context score BEFORE inserting the row, so a post is
  // never stored downgraded to Discord-only (F9). A failed AI request
  // (AiServiceError) and an unusable answer (AiAnswerError) both make the caller
  // hold the post (./held.ts), at no age limit.
  const ai = await classify(
    {
      admin,
      stage: "categorize",
      model: settings.modelTriage,
      system: classifyPrompt,
      userContent: await classifyContent(admin, compactItem(item)),
      schema: CATEGORIZE_SCHEMA as unknown as Record<string, unknown>,
      ingestionId: claim?.id ?? null,
      sourceId: source.id,
      // The relay object adds roughly 150 output tokens per post.
      maxTokens: 1536,
    },
    summary,
  );
  if (!ai) {
    throw new AiAnswerError(
      `categorize failed for ${item.source_external_id}; will retry`,
    );
  }

  // Gate 2 (AI non-football flag): the classifier flags posts that are not about
  // football (other sports, unrelated topics). These divert to the Filtered
  // review queue: no Discord, no article. The AI result is kept for the reviewer.
  // Force-push from the review queue bypasses this gate.
  if (settings.nonFootballFilterEnabled && (ai.non_football ?? 0) === 1) {
    const { data: inserted } = await saveIngestion(
      admin,
      {
        ...baseRow,
        is_revision: false,
        revision_of_ingestion_id: null,
        ai_result: ai as unknown as Json,
        context_score: ai.context_score ?? 0,
        status: "filtered",
        filter_reason: "ai_non_football",
        processed_at: new Date().toISOString(),
      },
      claim,
    );
    summary.filtered += 1;
    await logBeaconBrief(admin, {
      stage: "categorize",
      sourceId: source.id,
      ingestionId: inserted?.id ?? null,
      message: "filtered (AI flagged non-football)",
    });
    return;
  }

  // Gate 3 (fantasy relevance): the post IS about football but does not carry a
  // fantasy decision. Obituaries, uniform reveals, stadium and ownership news,
  // ceremonies, league business, front office moves. Gates 1 and 2 cannot catch
  // these because they are genuinely football content.
  //
  // This gate sits ahead of the ingestion insert on purpose, so a filtered post
  // never reaches the discord_post enqueue below. Every earlier exit is a "no
  // Discord" exit too; this one has to behave the same way, because the whole
  // point is that these stories do not reach the channel. Force-push from the
  // review queue bypasses this gate.
  const tier = ai.relevance_tier ?? 0;
  if (settings.relevanceFilterEnabled && tier < settings.relevanceThreshold) {
    const { data: inserted } = await saveIngestion(
      admin,
      {
        ...baseRow,
        is_revision: false,
        revision_of_ingestion_id: null,
        ai_result: ai as unknown as Json,
        context_score: ai.context_score ?? 0,
        status: "filtered",
        filter_reason: "ai_low_relevance",
        filter_detail: {
          relevance_tier: tier,
          threshold: settings.relevanceThreshold,
          reason: ai.relevance_reason ?? "",
          stage: "categorize",
        } as unknown as Json,
        processed_at: new Date().toISOString(),
      },
      claim,
    );
    summary.filtered += 1;
    await logBeaconBrief(admin, {
      stage: "categorize",
      sourceId: source.id,
      ingestionId: inserted?.id ?? null,
      message: `filtered (relevance tier ${tier} below threshold ${settings.relevanceThreshold}: ${ai.relevance_reason ?? "no reason given"})`,
    });
    return;
  }

  // Gate 4 (look back): the post is football and fantasy relevant, but it is
  // not news. It revisits something already reported: a look back at an
  // off-season trade because the two teams meet today, a recap of every move
  // made this season, a reminder, an anniversary. Sent to the channel it reads
  // as breaking news, which is exactly what happened on 2026-12-06 with a look
  // back at the Jaylen Waddle trade. Held for review, not dropped: one click in
  // the Filtered queue still publishes it, and force-push bypasses this gate
  // like the other three. It sits ahead of the ingestion insert for the same
  // reason gate 3 does, and ahead of the follow-up match so a recap can never
  // be folded into a live story as an update either.
  if (settings.lookBackFilterEnabled && (ai.look_back ?? 0) === 1) {
    const { data: inserted } = await saveIngestion(
      admin,
      {
        ...baseRow,
        is_revision: false,
        revision_of_ingestion_id: null,
        ai_result: ai as unknown as Json,
        context_score: ai.context_score ?? 0,
        status: "filtered",
        filter_reason: "ai_look_back",
        filter_detail: { stage: "categorize" } as unknown as Json,
        processed_at: new Date().toISOString(),
      },
      claim,
    );
    summary.filtered += 1;
    await logBeaconBrief(admin, {
      stage: "categorize",
      sourceId: source.id,
      ingestionId: inserted?.id ?? null,
      message: "filtered (AI flagged a look back at earlier news)",
    });
    return;
  }

  // Resolve references with confidence: only an exact, unambiguous match on a
  // player the post itself names auto-links.
  const refs = await matchReferences(admin, ai, settings, postTextOf(item));
  const resolved = {
    categoryId: refs.categoryId,
    playerIds: refs.playerIds,
    teamIds: refs.teamIds,
    roleIds: refs.roleIds,
  };
  const aiStored = {
    ...ai,
    resolved,
    pending: refs.pending,
  } as unknown as Json;

  // Revision detection, part 2: the AI follow-up link. This catches a story that
  // develops across poll runs, where the earlier post already has a written article
  // to point at. It CANNOT catch two posts about one event in the same poll window:
  // the first post's article does not exist yet, so it is not a candidate. The
  // worker re-asks just before writing to close that gap; see ./followup.ts.
  //
  // It runs HERE, after classification, rather than before it as it used to. The
  // two gates that keep it honest both need the classifier's output: the size floor
  // reads relevance_tier, and the subject check needs this post's resolved player
  // and team ids. Asking first and classifying later is what let a tier-3 contract
  // story disappear into an unrelated article, and it also left every merged post
  // with no ai_result at all.
  const subject: PostSubject = {
    playerIds: refs.playerIds,
    teamIds: refs.teamIds,
    relevanceTier: ai.relevance_tier ?? null,
  };
  const eventKey = eventKeyForPost(item, ai, refs.playerIds);
  const nflState = await nflStateOrNull();

  // A post that quotes, replies to, retweets or edits a post we already hold
  // belongs to that post's story: X says so, no model involved. Checked first,
  // and still gated on a shared subject inside findThreadTarget.
  const thread = await findThreadTarget(admin, {
    postIds: [...referencedPostIds(item.raw), ...earlierEditIds(item.raw, item.source_external_id)],
    replyIds: repliedToIds(item.raw),
    windowHours: settings.eventKeyWindowHours,
    subject,
  });
  if (thread.rejected) {
    await logBeaconBrief(admin, {
      stage: "revision_link",
      sourceId: source.id,
      message: `thread link not used: ${thread.rejected}`,
    });
  }
  let followup: DuplicateMatch | null = null;
  if (thread.found) {
    await logBeaconBrief(admin, {
      stage: "revision_link",
      sourceId: source.id,
      message: `${item.source_external_id} threads into "${thread.found.target.title}" (it quotes, replies to, retweets or edits that story's post${thread.found.proven ? "" : ", which was itself matched in"})`,
    });
    followup = { route: thread.found.proven ? "thread" : "model", target: thread.found.target };
  } else {
    followup = await findDuplicateTarget(admin, source, item, settings, {
      subject,
      lookbackHours: settings.followupLookbackHours,
      eventKey,
    });
  }
  if (followup) {
    await processRevision(admin, source, item, settings, summary, {
      revisionOfIngestionId: followup.target.ingestion_id,
      revisionTargetArticleId: followup.target.article_id,
      targetRelayId: followup.target.relay_id ?? null,
      aiStored,
      contextScore: ai.context_score ?? 0,
      eventKey,
      provenSameEvent: followup.route !== "model",
      route: followup.route,
      roleIds: refs.roleIds,
      ai,
      refs: resolved,
      nflState,
      item,
      claim,
      pending: refs.pending,
      reviews,
    });
    return;
  }

  // A retweet whose original could not be resolved carries only the truncated
  // "RT @user:" stub as its text, so it never becomes an article (F2). The
  // legacy article path is also gated by bb_article_write_enabled, off since
  // migration 0285; the Relay below is what every post becomes now.
  const meetsThreshold = (ai.context_score ?? 0) >= settings.contextThreshold;
  const makeArticle =
    settings.articleWriteEnabled && meetsThreshold && !item.retweet_unresolved;

  // New post insert, now carrying the AI result. Guarded by the unique constraint
  // against a race; skip if a concurrent run beat us to it. It is claimed as
  // 'processing' until the Relay is written, so a killed run can be picked up.
  const { data: inserted, error: insErr } = await saveIngestion(
    admin,
    {
      ...baseRow,
      is_revision: false,
      revision_of_ingestion_id: null,
      ai_result: aiStored,
      context_score: ai.context_score ?? 0,
      event_key: eventKey,
      status: "processing",
      processed_at: new Date().toISOString(),
    },
    claim,
  );
  if (insErr || !inserted) {
    await logBeaconBrief(admin, {
      stage: "ingest",
      level: "warn",
      sourceId: source.id,
      message: `insert skipped (${insErr?.message ?? "no row"})`,
    });
    return;
  }
  const ingestionId = inserted.id;
  summary.ingested += 1;
  await logBeaconBrief(admin, {
    stage: "ingest",
    sourceId: source.id,
    ingestionId,
    message: `ingested ${item.source_external_id}`,
  });

  // The Relay: the grounding check runs inside writeRelay, a passing Relay
  // enqueues its own Discord card (no mentions, no links), and a failing one is
  // written hidden with a moderation row. This replaces the unconditional
  // discord_post enqueue: the card now reads the Relay, so the card and the site
  // say the same thing.
  // A throw here would leave the ingestion 'published' with no Relay at all:
  // invisible on the site and in Discord, skipped by the dedupe check on every
  // later run, and still spending deletion-sweep budget. So the failure is
  // caught and recorded where a person will see it, rather than stopping the
  // source's run and then vanishing.
  let relayFailed = false;
  let cardMissing = false;
  try {
    const written = await writeRelay(admin, {
      ingestion: {
        id: ingestionId,
        text: item.text,
        quoted: (item.quoted as unknown as Json) ?? null,
        retweeted: (item.retweeted as unknown as Json) ?? null,
        author_handle: item.author_handle,
        external_url: item.external_url,
        created_at: item.created_at,
        metadata: (item.raw as Json) ?? {},
      },
      ai,
      refs: resolved,
      nflState,
      followsRelayId: null,
      discord: true,
      discordDelaySeconds: settings.discordHoldSeconds,
    });
    if (written.discordQueued) summary.discordQueued += 1;
    cardMissing = cardNotQueued(written);
  } catch (err) {
    relayFailed = true;
    const message = err instanceof Error ? err.message : String(err);
    await recordRelayWriteFailure(admin, ingestionId, message);
    await logBeaconBrief(admin, {
      stage: "error",
      level: "error",
      ingestionId,
      message: `relay write failed for ${ingestionId}: ${message}`,
    });
  }

  let articleQueued = false;
  if (makeArticle) {
    articleQueued = await enqueueQueueJob(admin, "article_write", {
      ingestion_id: ingestionId,
      mode: "create",
    });
    if (articleQueued) summary.articlesQueued += 1;
  }

  // Release the claim. 'published' means the post is live as a Relay; a legacy
  // article row stays 'processing' for its job, which stamps 'published'. A
  // Relay whose card could not be queued stays claimed, so a later run queues it.
  if (!relayFailed && !cardMissing) {
    await admin
      .from("news_ingestions")
      .update(
        articleQueued
          ? { processed_at: null }
          : { status: "published", processed_at: new Date().toISOString() },
      )
      .eq("id", ingestionId)
      .eq("status", "processing");
  }

  // Non-confident names open moderation rows. Resolution links the chosen
  // player or team to the Relay (and to the article too, when the legacy path
  // later writes one); confident refs auto-linked inside writeRelay.
  await openMatchModeration(admin, ingestionId, refs.pending, reviews);
}

/** Compact, model-facing view rebuilt from a stored ingestion row (force-push). */
function compactFromRow(row: Ingestion) {
  const media = Array.isArray(row.media)
    ? (row.media as Array<{ type?: unknown }>).map((m) =>
        m && typeof m.type === "string" ? m.type : "media",
      )
    : [];
  const quoted = row.quoted as {
    text?: string;
    author_handle?: string | null;
  } | null;
  const retweeted = row.retweeted as {
    text?: string;
    author_handle?: string | null;
  } | null;
  return {
    text: row.text ?? "",
    author_handle: row.author_handle ?? "",
    media,
    quoted:
      quoted && typeof quoted.text === "string"
        ? { text: quoted.text, author_handle: quoted.author_handle ?? null }
        : null,
    retweeted:
      retweeted && typeof retweeted.text === "string"
        ? {
            text: retweeted.text,
            author_handle: retweeted.author_handle ?? null,
          }
        : null,
  };
}

/** Does a stored ai_result already carry the categorize fields we can reuse? */
function hasCategorizeFields(ai: unknown): ai is CategorizeResult {
  return (
    !!ai &&
    typeof ai === "object" &&
    "suggested_title" in (ai as Record<string, unknown>)
  );
}

/**
 * Force a filtered post back through the pipeline (admin action from the Filtered
 * review queue). Bypasses ALL FOUR filter gates so a forced post can never loop
 * back into 'filtered': it does NOT re-run the keyword check, and it IGNORES
 * non_football, relevance_tier and look_back. An AI-filtered post reuses its stored
 * categorize result; a keyword-filtered post (never classified) is classified
 * now. Reusing the stored result is what makes the relevance bypass work: the
 * tier is read from that object nowhere in this function. It then enqueues
 * discord_post and, when the post meets the context threshold, article_write,
 * exactly like a normal new post.
 */
export async function forcePushFilteredPost(
  admin: Admin,
  ingestionId: string,
): Promise<{ ok: boolean; error?: string; warning?: string }> {
  const { data: row } = await admin
    .from("news_ingestions")
    .select("*")
    .eq("id", ingestionId)
    .maybeSingle();
  if (!row) return { ok: false, error: "post not found" };
  if (row.status !== "filtered")
    return { ok: false, error: "post is not in the filtered state" };

  const settings = await loadBeaconBriefSettings(admin, { strict: true });

  // Reuse the stored classification when present (AI-filtered) AND it carries a
  // relay object; otherwise classify now (keyword-filtered posts were never
  // classified, and posts classified before migration 0285 have no relay).
  // Either way non_football is ignored here so the forced post is not re-filtered.
  const stored = hasCategorizeFields(row.ai_result)
    ? (row.ai_result as CategorizeResultWithRelay)
    : null;
  let ai: CategorizeResultWithRelay | null =
    stored && normalizeRelayExtraction(stored.relay) ? stored : null;
  if (!ai) {
    requireCategorizePrompt(settings.prompts.categorize);
    const categorySlugs = await activeCategorySlugs(admin);
    ai = await runStructuredCall<CategorizeResultWithRelay>({
      admin,
      stage: "categorize",
      model: settings.modelTriage,
      system: await classifySystemPrompt(admin, settings, categorySlugs),
      userContent: await classifyContent(admin, compactFromRow(row)),
      schema: CATEGORIZE_SCHEMA as unknown as Record<string, unknown>,
      ingestionId,
      sourceId: row.source_id,
      maxTokens: 1536,
    });
    if (!ai) return { ok: false, error: "classification failed; try again" };
    // A stored classification decided the tier the admin is overriding; a fresh
    // one must not re-filter. Keep the stored relevance fields when present.
    if (stored) {
      ai = {
        ...ai,
        relevance_tier: stored.relevance_tier,
        relevance_reason: stored.relevance_reason,
        non_football: stored.non_football,
      };
    }
  }

  const refs = await matchReferences(admin, ai, settings, postTextOf(row));
  const aiStored = {
    ...ai,
    resolved: {
      categoryId: refs.categoryId,
      playerIds: refs.playerIds,
      teamIds: refs.teamIds,
      roleIds: refs.roleIds,
    },
    pending: refs.pending,
  } as unknown as Json;

  const makeArticle =
    settings.articleWriteEnabled &&
    (ai.context_score ?? 0) >= settings.contextThreshold;

  // The key is recorded but NOT acted on here. A force-push is an explicit decision
  // that this post deserves to be in the pipeline, and the duplicate machinery is
  // deliberately not given a second chance to overrule it; the worker's late guard
  // still catches a genuine same-event collision before anything publishes.
  const forcedEventKey = buildEventKey(
    classifyEventKind([
      row.text,
      (row.quoted as { text?: string } | null)?.text,
      (row.retweeted as { text?: string } | null)?.text,
      ai.suggested_title,
      ai.suggested_slug,
      (ai.tags ?? []).join(" "),
    ]),
    refs.playerIds,
  );

  // A post with a Relay was public already. Any other was only ever held back,
  // so its card is owed however old it is, also when a later run queues it.
  const wasPublic = await loadRelayForIngestion(admin, ingestionId);
  // Claimed as 'processing' until the Relay is written, as a live post is, so a
  // run killed here is picked up (./held.ts reclaimStaleClaims) and the post is
  // never left 'published' with no Relay.
  const { data: claimed, error: claimError } = await admin
    .from("news_ingestions")
    .update({
      ai_result: aiStored,
      context_score: ai.context_score ?? 0,
      event_key: forcedEventKey,
      status: "processing",
      filter_reason: null,
      filter_detail: wasPublic ? null : { held_back: true },
      processed_at: new Date().toISOString(),
    })
    .eq("id", ingestionId)
    .eq("status", "filtered")
    .select("id");
  if (claimError || !claimed || claimed.length === 0) {
    return { ok: false, error: "The post could not be taken from the Filtered queue. Try again." };
  }

  // The same write path as a live post: grounding first, then the card.
  let forced: Awaited<ReturnType<typeof writeRelay>>;
  try {
    forced = await writeRelay(admin, {
      ingestion: row,
      ai,
      refs: {
        categoryId: refs.categoryId,
        playerIds: refs.playerIds,
        teamIds: refs.teamIds,
      },
      nflState: await nflStateOrNull(),
      followsRelayId: null,
      discord: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await logBeaconBrief(admin, {
      stage: "error",
      level: "error",
      ingestionId,
      message: `relay write failed for forced post ${ingestionId}: ${message}`,
    });
    // With a Relay already written the claim stays, for the next run to finish.
    // A read that fails is not "no Relay".
    const { data: relay, error: relayError } = await admin
      .from("relays")
      .select("id")
      .eq("ingestion_id", ingestionId)
      .maybeSingle();
    if (relayError || relay) throw err;
    await admin
      .from("news_ingestions")
      .update({
        status: "filtered",
        filter_reason: row.filter_reason,
        filter_detail: row.filter_detail,
        processed_at: row.processed_at,
      })
      .eq("id", ingestionId)
      .eq("status", "processing");
    return {
      ok: false,
      error: "The Relay could not be written, so the post is still in the Filtered queue. Try again.",
    };
  }
  const articleQueued =
    makeArticle &&
    (await enqueueQueueJob(admin, "article_write", {
      ingestion_id: ingestionId,
      mode: "create",
    }));
  // A card that could not be queued is queued by a later run, which only looks
  // at sources that are switched on.
  let warning: string | undefined;
  let leaveClaimed = false;
  if (cardNotQueued(forced)) {
    const { data: source, error: sourceError } = await admin
      .from("news_sources")
      .select("is_active")
      .eq("id", row.source_id)
      .maybeSingle();
    leaveClaimed = !!sourceError || source?.is_active !== false;
    warning = leaveClaimed
      ? "The Relay is on the site, but its Discord card could not be queued. The next runs will try again."
      : "The Relay is on the site, but its Discord card could not be queued, so it will not be sent.";
  }
  if (!leaveClaimed) {
    await admin
      .from("news_ingestions")
      .update(
        articleQueued
          ? { processed_at: null }
          : { status: "published", processed_at: new Date().toISOString() },
      )
      .eq("id", ingestionId)
      .eq("status", "processing");
  }
  // Non-confident names open moderation rows (no digest email for a manual
  // force-push, so pass an empty review list).
  await openMatchModeration(admin, ingestionId, refs.pending, []);

  await logBeaconBrief(admin, {
    stage: "ingest",
    level: "info",
    sourceId: row.source_id,
    ingestionId,
    message: "force-pushed from the filtered review queue",
  });

  // A force push whose Relay the grounding check held back put no card out and
  // nothing on the site, so reporting success would be false. The check itself
  // ran, which is what plan 15 requires; what changes here is only the answer
  // the admin is given.
  if (forced.status !== "published") {
    return {
      ok: false,
      error: `The Relay was written ${forced.status} (${forced.statusReason ?? "no reason recorded"}) and no Discord card went out. It is in the Relays manager for editing.`,
    };
  }

  return { ok: true, ...(warning ? { warning } : {}) };
}

/**
 * Write the Relay a failed write left a post without (the relay_write item in
 * Moderation), from the saved post and its stored sort result. Safe to repeat:
 * writeRelay keeps one Relay per post, and a post whose Relay already exists
 * only gets what was left undone. A card follows the 24 hour rule. Throws with
 * a message for the owner when nothing could be done.
 */
export async function retryRelayWrite(admin: Admin, ingestionId: string): Promise<{ warning?: string }> {
  const { data: row, error: readError } = await admin
    .from("news_ingestions")
    .select("*")
    .eq("id", ingestionId)
    .maybeSingle();
  if (readError) throw new Error(`The post could not be read: ${readError.message}`);
  if (!row) throw new Error("The post for this item no longer exists. Skip the item.");
  const existing = await loadRelayForIngestion(admin, ingestionId);
  // An earlier try finished; only the item was left open.
  if (existing && (row.status === "published" || row.status === "revised")) return {};
  if (row.status === "processing" && !existing) {
    throw new Error("This post is being processed. Try again in 10 minutes.");
  }
  if (row.status !== "error" && row.status !== "processing") {
    throw new Error("This post is no longer waiting for its Relay. Skip the item.");
  }

  // Only a sorted post has 'resolved' beside the classify fields.
  const stored = row.ai_result as unknown as
    | (CategorizeResultWithRelay & {
        resolved?: { categoryId: string | null; playerIds: string[]; teamIds: string[] };
      })
    | null;
  if (!existing && !stored?.resolved) {
    throw new Error("The stored sort result for this post is missing, so its Relay cannot be written.");
  }

  // The claim drops any held_back mark, so a run that finishes this later
  // follows the 24 hour rule too.
  const { data: claimed, error: claimError } = await admin
    .from("news_ingestions")
    .update({ status: "processing", processed_at: new Date().toISOString(), filter_detail: null })
    .eq("id", ingestionId)
    .eq("status", row.status)
    .select("id");
  if (claimError || !claimed || claimed.length === 0) {
    throw new Error("The post could not be taken for a retry. Try again.");
  }

  const posted = (row.metadata as { created_at?: unknown } | null)?.created_at;
  const tooOld = isTooOldForCard(typeof posted === "string" ? posted : row.created_at);
  let status: string;
  let cardWanted: boolean;
  let cardQueued = true;
  try {
    if (existing) {
      status = existing.status;
      await linkRelay(admin, existing.id, row.ai_result);
      cardWanted = status === "published" && !row.discord_message_id && !row.discord_webhook_id;
      if (cardWanted && !tooOld) cardQueued = await queueMissingCard(admin, ingestionId, existing);
    } else {
      const settings = await loadBeaconBriefSettings(admin, { strict: true });
      const target =
        row.is_revision && row.revision_of_ingestion_id
          ? await loadRelayForIngestion(admin, row.revision_of_ingestion_id)
          : null;
      const host = target
        ? await resolveCardHost(admin, {
            targetRelay: target,
            route: "model",
            editWindowMinutes: settings.discordEditWindowMinutes,
            coalesceMinutes: settings.discordCoalesceMinutes,
          })
        : null;
      const written = await writeRelay(admin, {
        ingestion: row,
        ai: stored!,
        refs: stored!.resolved!,
        nflState: await nflStateOrNull(),
        followsRelayId: target?.id ?? null,
        discord: !tooOld,
        discordCardHostIngestionId: host?.hostIngestionId ?? null,
      });
      status = written.status;
      cardWanted = status === "published";
      if (cardWanted && !tooOld) cardQueued = written.discordQueued;
    }
  } catch (err) {
    // Back to 'error' only when no Relay was written; otherwise the claim stays
    // and a later run finishes it. A failed read is not "no Relay".
    const { data: relay, error: relayError } = await admin
      .from("relays")
      .select("id")
      .eq("ingestion_id", ingestionId)
      .maybeSingle();
    if (!relayError && !relay) {
      await admin
        .from("news_ingestions")
        .update({ status: "error" })
        .eq("id", ingestionId)
        .eq("status", "processing");
    }
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`The Relay could not be written: ${message}`);
  }

  let warning: string | undefined;
  let leaveClaimed = false;
  if (status !== "published") {
    warning = `The Relay was written ${status}, so it is not on the site. It is in the Relays manager.`;
  } else if (cardWanted && tooOld) {
    // A job already waiting may still send, so nothing is promised then. The
    // worker holds back one whose post has been public for more than 24 hours.
    warning = (await pendingDiscordPost(admin, ingestionId, { strict: true }))
      ? "Its Discord card is already queued."
      : "The Relay is on the site. No Discord card will be sent, because the post is more than 24 hours old.";
  } else if (cardWanted && !cardQueued) {
    const { data: source, error: sourceError } = await admin
      .from("news_sources")
      .select("is_active")
      .eq("id", row.source_id)
      .maybeSingle();
    leaveClaimed = !!sourceError || source?.is_active !== false;
    warning = leaveClaimed
      ? "The Relay is on the site, but its Discord card could not be queued. The next runs will try again."
      : "The Relay is on the site, but its Discord card could not be queued, so it will not be sent.";
  }
  if (!leaveClaimed) {
    const { error: finishError } = await admin
      .from("news_ingestions")
      .update({
        status: row.is_revision ? "revised" : "published",
        filter_detail: null,
        processed_at: new Date().toISOString(),
      })
      .eq("id", ingestionId)
      .eq("status", "processing");
    if (finishError) {
      throw new Error("The Relay was written, but the post could not be marked finished. Press Retry again.");
    }
  }
  await logBeaconBrief(admin, {
    stage: "ingest",
    sourceId: row.source_id,
    ingestionId,
    message: "relay written again from the moderation queue",
  });
  return warning ? { warning } : {};
}
