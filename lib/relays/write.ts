/**
 * The one insert path for a Relay, and the admin edits that reuse it.
 *
 * writeRelay is called from three places and behaves the same in all of them:
 * the live curation pass (lib/beacon-brief/curate.ts, discord: true), the
 * force-push from the Filtered queue (discord: true), and the one-time backfill
 * (scripts/backfill-relays.ts, discord: false). Nothing else inserts into
 * `relays`.
 *
 * THE STATUS BADGE IS CHECKED TOO (./availability-evidence.ts). A value the post
 * does not state is stored as "none"; it never holds the Relay back. The owner's
 * own choice in the Relays manager (setRelayBadge) is kept as chosen, until the
 * source post itself is edited: the post changed, so its new reading replaces it.
 *
 * Order of operations, and why:
 *   1. Names are resolved (players, teams) because the grounding check needs
 *      them: "Eagles" is allowed when the post said "PHI" and the team matched.
 *   2. The grounding check runs BEFORE the insert. A Relay that fails it is
 *      written hidden with status_reason = 'grounding', its failing tokens are
 *      logged, and a moderation row opens so it appears in the queue. It never
 *      posts to Discord and never appears in the feed.
 *   3. Only a published Relay enqueues a Discord card, and only when the caller
 *      asked for one. The backfill never asks: an old report must never go out
 *      to the channel as if it were news.
 *
 * Idempotent on ingestion_id: a second call for the same post returns the row
 * that already exists rather than failing or duplicating it.
 */

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { logBeaconBrief } from "@/lib/beacon-brief/ai";
import { slugify } from "@/lib/beacon-brief/slug";
import type { CategorizeResult, QueueJobPayload } from "@/lib/beacon-brief/types";
import { availabilityIsStated } from "./availability-evidence";
import { normalizeRelayExtraction } from "./extract";
import { playersInCard } from "./card-names";
import {
  checkRelayGrounding,
  ungroundedNames,
  type GroundingFailure,
  type GroundingPost,
  type GroundingRelay,
  type GroundingResult,
} from "./grounding";
import {
  RELAY_HEADLINE_MIN,
  parseRelayFacts,
  type RelayAvailability,
  type RelayExtraction,
  type RelayFact,
  type RelayRow,
  type RelayStatus,
} from "./types";
import { assignRelayWeek, type NflStateLike } from "./week";
import { isPreviousRelaySlug, recordPreviousRelaySlug } from "./previous-slugs";
import {
  CARD_MAX_AGE_HOURS,
  enqueueCardRefresh,
  isTooOldForCard,
  pendingDiscordPost,
  republishAttachedRelay,
} from "./threads";
import { loadBeaconBriefSettings } from "@/lib/beacon-brief/settings";
import { enqueueQueueJob } from "@/lib/beacon-brief/queue";

type Admin = SupabaseClient<Database>;
type Ingestion = Database["public"]["Tables"]["news_ingestions"]["Row"];

export interface WriteRelayInput {
  ingestion: Pick<
    Ingestion,
    | "id"
    | "text"
    | "quoted"
    | "retweeted"
    | "author_handle"
    | "external_url"
    | "created_at"
    | "metadata"
  >;
  /** The classify result, which may or may not carry a `relay` object. */
  ai: CategorizeResult & { relay?: unknown };
  refs: { categoryId: string | null; playerIds: string[]; teamIds: string[] };
  nflState: NflStateLike | null;
  /** The earlier Relay this one updates, when the follow-up link matched one. */
  followsRelayId?: string | null;
  /** Enqueue the Discord card for a published Relay. The backfill passes false. */
  discord: boolean;
  /**
   * Hold the new card this many seconds before it posts, so posts arriving
   * with it can join it (bb_discord_hold_seconds). Live curation only; an
   * admin's force-push posts at once.
   */
  discordDelaySeconds?: number;
  /**
   * The ingestion whose existing card this Relay joins instead of getting its
   * own (lib/relays/threads.ts resolveCardHost). Honored only for a Relay that
   * publishes: a hidden one shows nowhere, and if it is published later it
   * gets a card of its own.
   */
  discordCardHostIngestionId?: string | null;
}

export interface WriteRelayResult {
  relayId: string;
  slug: string;
  status: RelayStatus;
  statusReason: string | null;
  groundingFailures: GroundingFailure[];
  discordQueued: boolean;
  /** True when the row already existed and nothing was written. */
  existed: boolean;
}

/** Player and team names as the grounding check wants them. */
async function loadReferenceNames(
  admin: Admin,
  playerIds: string[],
  teamIds: string[],
): Promise<{ playerNames: string[]; teamNames: string[]; primaryPlayerId: string | null; primaryPlayerNames: string[] }> {
  const [players, teams] = await Promise.all([
    playerIds.length > 0
      ? admin
          .from("players")
          .select("id, full_name, first_name, last_name")
          .in("id", playerIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string | null; first_name: string | null; last_name: string | null }[] }),
    teamIds.length > 0
      ? admin.from("nfl_teams").select("id, name, abbreviation").in("id", teamIds)
      : Promise.resolve({ data: [] as { id: string; name: string; abbreviation: string }[] }),
  ]);
  const playerNames: string[] = [];
  const primaryPlayerNames: string[] = [];
  for (const p of players.data ?? []) {
    const name = p.full_name ?? `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim();
    if (name) playerNames.push(name);
    if (name && p.id === playerIds[0]) primaryPlayerNames.push(name);
  }
  const teamNames: string[] = [];
  for (const t of teams.data ?? []) {
    teamNames.push(t.name, t.abbreviation);
  }
  return { playerNames, teamNames, primaryPlayerId: playerIds[0] ?? null, primaryPlayerNames };
}

function quotedText(value: Json | null): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const text = (value as { text?: unknown }).text;
  return typeof text === "string" ? text : null;
}

/** The post's own timestamp from the raw X object, or the ingestion's clock. */
function sourcePostedAt(ingestion: WriteRelayInput["ingestion"]): string {
  const meta = ingestion.metadata;
  if (meta && typeof meta === "object" && !Array.isArray(meta)) {
    const created = (meta as { created_at?: unknown }).created_at;
    if (typeof created === "string" && !Number.isNaN(new Date(created).getTime())) {
      return new Date(created).toISOString();
    }
  }
  return ingestion.created_at;
}

/** The deterministic suffix that disambiguates a colliding slug. */
function slugSuffix(ingestionId: string): string {
  return createHash("sha1").update(ingestionId).digest("hex").slice(0, 6);
}

/** The address of a Relay that has no headline safe to build one from. */
function placeholderSlug(ingestionId: string): string {
  return `relay-${slugSuffix(ingestionId)}`;
}

/** The players and teams the model named, from a classify result, stored or fresh. */
function modelNamesOf(ai: unknown): string[] {
  if (!ai || typeof ai !== "object") return [];
  const { players, teams } = ai as { players?: unknown; teams?: unknown };
  return [players, teams].flatMap((list) =>
    Array.isArray(list) ? list.filter((n): n is string => typeof n === "string") : [],
  );
}

/** Said in place of a failing word when the names in a card could not be looked up. */
const LOOKUP_FAILURE: GroundingFailure = {
  check: "lookup",
  token: "the player names in this Relay could not be looked up",
  where: "fact",
};

/**
 * The grounding check on a card, with the players the card itself names added
 * to the names it looks for. `post` comes back with them, for the address and
 * the tags. A lookup that fails fails the check: the Relay is held.
 */
async function groundCard(
  admin: Admin,
  post: GroundingPost,
  relay: GroundingRelay,
  joined: readonly string[] = [],
): Promise<GroundingResult & { post: GroundingPost; lookedUp: boolean }> {
  const prose = [...relay.facts.map((f) => f.label), relay.timeline ?? ""];
  const inCard = await playersInCard(admin, post, { prose, joined });
  const known = { ...post, modelNames: [...(post.modelNames ?? []), ...(inCard ?? [])] };
  const { failures } = checkRelayGrounding(known, relay);
  const all = inCard ? failures : [...failures, LOOKUP_FAILURE];
  return { ok: all.length === 0, failures: all, post: known, lookedUp: inCard !== null };
}

/**
 * The model writes the address and the tags as well, so neither may name a
 * player or team the Relay could not. The address is the suggested one, else
 * the headline, else empty for the placeholder; a tag that names one is dropped.
 */
function groundedAddressAndTags(
  post: GroundingPost,
  ai: CategorizeResult,
  headline: string,
  /** False when the players they name could not be looked up: neither is used. */
  lookedUp: boolean,
): { slugBase: string; tags: string[] } {
  // A name the model put in the headline and not in its lists counts too.
  const inHeadline = checkRelayGrounding(post, { headline, facts: [], timeline: null })
    .failures.filter((f) => f.check === "name")
    .map((f) => f.token);
  // As one name, so "JalinHyatt" in a tag is caught as well as the two words.
  const known = { ...post, modelNames: [...(post.modelNames ?? []), inHeadline.join(" ")] };
  const isClean = (text: string) => lookedUp && ungroundedNames(known, text).length === 0;
  const suggested = ai.suggested_slug ?? "";
  return {
    slugBase: suggested && isClean(suggested) ? suggested : inHeadline.length === 0 ? headline : "",
    tags: (ai.tags ?? []).filter(isClean),
  };
}

/** Said when another publish gave the Relay its address first. */
const CHANGED_WHILE_PUBLISHING = "This Relay changed while you were publishing it. Reload and try again.";

/**
 * A new address for a held Relay going out for the first time. It was written
 * under the placeholder because its headline named somebody the post did not;
 * the owner has now settled the headline. Null when the address stays: nobody
 * has seen a placeholder address, and any other may already be shared. The old
 * address is recorded first, and stays in use when it cannot be.
 */
async function slugOnFirstPublish(
  admin: Admin,
  relay: { id: string; slug: string; status: string; ingestion_id: string },
  headline: string,
): Promise<string | null> {
  if (relay.status !== "hidden" || relay.slug !== placeholderSlug(relay.ingestion_id)) return null;
  const { data: card, error } = await admin
    .from("news_ingestions")
    .select("discord_message_id")
    .eq("id", relay.ingestion_id)
    .maybeSingle();
  if (error || card?.discord_message_id) return null;
  const slug = await uniqueRelaySlug(admin, headline, relay.ingestion_id);
  const recorded = await recordPreviousRelaySlug(admin, relay.id, relay.slug);
  if (recorded.error) {
    await logBeaconBrief(admin, {
      stage: "error",
      level: "error",
      ingestionId: relay.ingestion_id,
      message: `relay ${relay.id} keeps its address because the old one could not be recorded: ${recorded.error}`,
    });
    return null;
  }
  return slug;
}

/**
 * A slug that is not already taken by another Relay, now or in the past: a new
 * Relay at an old address would take over the links shared for the first one.
 *
 * The length cap and the empty-result guard apply on BOTH branches: a headline
 * that slugifies to nothing would otherwise be stored as an empty slug, and a
 * long one would be capped only when it happened to collide.
 */
async function uniqueRelaySlug(admin: Admin, base: string, ingestionId: string): Promise<string> {
  const suffix = slugSuffix(ingestionId);
  const slug = (base.trim() ? slugify(base).slice(0, 72) : "") || placeholderSlug(ingestionId);
  const { data: taken } = await admin.from("relays").select("id").eq("slug", slug).maybeSingle();
  // Unreadable counts as taken: a suffix costs nothing.
  if (!taken && (await isPreviousRelaySlug(admin, slug)) === false) return slug;
  return `${slug}-${suffix}`;
}

/** Fallback when the classify call returned no usable relay object. */
function fallbackExtraction(ai: CategorizeResult, text: string | null): RelayExtraction | null {
  const headline = (ai.suggested_title ?? "").trim();
  const candidate = headline.length >= RELAY_HEADLINE_MIN ? headline : (text ?? "").replace(/\s+/g, " ").trim().slice(0, 220);
  if (candidate.length < RELAY_HEADLINE_MIN) return null;
  return { headline: candidate, kind: "other", facts: [], timeline: null, availability: "none" };
}

async function openGroundingModeration(
  admin: Admin,
  ingestionId: string,
  relayId: string,
  reason: string,
  failures: GroundingFailure[],
): Promise<void> {
  // This row is the whole mechanism plan 4.6 relies on to surface a hidden
  // Relay, so a failed insert is logged rather than swallowed: without it the
  // Relay is hidden and nothing ever asks anyone to look at it.
  const { error } = await admin.from("beacon_brief_moderation").insert({
    ingestion_id: ingestionId,
    article_id: null,
    type: "failed_task",
    status: "pending",
    detail: {
      job_type: "relay_grounding",
      relay_id: relayId,
      error: reason,
      failures,
      attempts: 0,
    } as unknown as JsonColumn,
  });
  if (error) {
    await logBeaconBrief(admin, {
      stage: "error",
      level: "error",
      ingestionId,
      message: `relay ${relayId} is hidden but the moderation row could not be opened: ${error.message}`,
    });
  }
}

/**
 * Close the review row a hidden Relay opened, because the owner has now
 * decided it somewhere else.
 *
 * A Relay that fails grounding opens a row in beacon_brief_moderation, and
 * until 2026-09-29 only a grounded EDIT closed it. Publish anyway, unhide,
 * hide with a reason and retract all left it pending, so every Relay the owner
 * had already dealt with in the Relays manager sat in the Moderation queue as
 * well, waiting for a second click on Skip. Every decision on a Relay now
 * closes its row: publishing marks it approved, keeping it hidden or
 * retracting it marks it rejected, the same two outcomes Skip and Retry write.
 *
 * Idempotent. "approved" also moves rejected rows: it is the record that the
 * Relay was public (heldAndNeverPublic). "rejected" moves only pending ones.
 * False when the write failed.
 */
export async function settleRelayReview(
  admin: Admin,
  ingestionId: string,
  outcome: "approved" | "rejected",
  resolvedBy?: string | null,
): Promise<boolean> {
  const { error } = await admin
    .from("beacon_brief_moderation")
    .update({ status: outcome, resolved_at: new Date().toISOString(), resolved_by: resolvedBy ?? null })
    .eq("ingestion_id", ingestionId)
    .in("status", outcome === "approved" ? ["pending", "rejected"] : ["pending"])
    .eq("type", "failed_task")
    .filter("detail->>job_type", "eq", "relay_grounding");
  if (error) {
    await logBeaconBrief(admin, {
      stage: "error",
      level: "error",
      ingestionId,
      message: `relay review row could not be closed after the owner decided it: ${error.message}`,
    });
  }
  return !error;
}

export interface RelayAssessment {
  names: Awaited<ReturnType<typeof loadReferenceNames>>;
  extraction: RelayExtraction;
  status: RelayStatus;
  statusReason: string | null;
  failures: GroundingFailure[];
  /** The address to build a slug from; empty when nothing safe names the Relay. */
  slugBase: string;
  tags: string[];
  /** The model's status, when the post does not state it and it was removed. */
  droppedAvailability: RelayAvailability | null;
}

/**
 * Everything writeRelay decides before it inserts: the extraction (or the
 * fallback headline), the grounding verdict and the resulting status. Exported
 * so the backfill's dry run can report grounding failures without writing.
 * Null when there is no usable headline at all.
 */
export async function assessRelay(admin: Admin, input: WriteRelayInput): Promise<RelayAssessment | null> {
  const { ingestion, ai, refs } = input;
  const names = await loadReferenceNames(admin, refs.playerIds, refs.teamIds);

  const post: GroundingPost = {
    text: ingestion.text ?? "",
    quotedText: quotedText(ingestion.quoted),
    retweetedText: quotedText(ingestion.retweeted),
    playerNames: names.playerNames,
    teamNames: names.teamNames,
    modelNames: modelNamesOf(ai),
  };

  const extracted = normalizeRelayExtraction(ai.relay);
  let status: RelayStatus = "published";
  let statusReason: string | null = null;
  let failures: GroundingFailure[] = [];

  const extraction = extracted ?? fallbackExtraction(ai, ingestion.text);
  if (!extraction) return null;
  const stated = availabilityIsStated(extraction.availability, {
    text: post.text,
    quotedText: post.quotedText,
    retweetedText: post.retweetedText,
    primaryPlayerNames: names.primaryPlayerNames,
  });
  const droppedAvailability = stated ? null : extraction.availability;
  if (!stated) extraction.availability = "none";
  const grounding = await groundCard(admin, post, extraction, [ai.suggested_slug ?? "", ...(ai.tags ?? [])]);
  if (!extracted) {
    status = "hidden";
    statusReason = "extraction";
  } else if (!grounding.ok) {
    status = "hidden";
    statusReason = "grounding";
    failures = grounding.failures;
  }
  return {
    names,
    extraction,
    status,
    statusReason,
    failures,
    droppedAvailability,
    ...groundedAddressAndTags(grounding.post, ai, extraction.headline, grounding.lookedUp),
  };
}

export async function writeRelay(admin: Admin, input: WriteRelayInput): Promise<WriteRelayResult> {
  const { ingestion, ai, refs } = input;

  const { data: existing } = await admin
    .from("relays")
    .select("id, slug, status, status_reason")
    .eq("ingestion_id", ingestion.id)
    .maybeSingle();
  if (existing) {
    return {
      relayId: existing.id,
      slug: existing.slug,
      status: existing.status as RelayStatus,
      statusReason: existing.status_reason,
      groundingFailures: [],
      discordQueued: false,
      existed: true,
    };
  }

  const assessed = await assessRelay(admin, input);
  if (!assessed) {
    throw new Error(`relay: no usable headline for ingestion ${ingestion.id}`);
  }
  const { names, extraction, status, statusReason, failures, slugBase, tags, droppedAvailability } = assessed;

  const postedAt = sourcePostedAt(ingestion);
  const week = assignRelayWeek(input.nflState, postedAt);
  const slug = await uniqueRelaySlug(admin, slugBase, ingestion.id);

  const cardHost =
    input.discord && status === "published" && input.discordCardHostIngestionId
      ? input.discordCardHostIngestionId
      : null;

  const row = {
    ingestion_id: ingestion.id,
    kind: extraction.kind,
    headline: extraction.headline,
    facts: extraction.facts as unknown as JsonColumn,
    timeline: extraction.timeline,
    availability: extraction.availability,
    category_id: refs.categoryId,
    relevance_tier: ai.relevance_tier ?? 0,
    tags,
    season: week.season,
    week: week.week,
    source_handle: ingestion.author_handle ?? "",
    source_url: ingestion.external_url ?? "",
    source_posted_at: postedAt,
    follows_relay_id: input.followsRelayId ?? null,
    discord_card_ingestion_id: cardHost,
    status,
    status_reason: statusReason,
  };

  let finalSlug = slug;
  let { data: inserted, error } = await admin
    .from("relays")
    .insert({ ...row, slug: finalSlug })
    .select("id")
    .single();
  if (error || !inserted) {
    // A concurrent write for the same ingestion: return the winner.
    const { data: race } = await admin
      .from("relays")
      .select("id, slug, status, status_reason")
      .eq("ingestion_id", ingestion.id)
      .maybeSingle();
    if (race) {
      return {
        relayId: race.id,
        slug: race.slug,
        status: race.status as RelayStatus,
        statusReason: race.status_reason,
        groundingFailures: [],
        discordQueued: false,
        existed: true,
      };
    }
    // No competing row for this ingestion, so a unique violation is a SLUG
    // collision that the pre-check lost a race on. Retry once with the
    // deterministic suffix rather than throwing the post away; every other
    // error still throws, because it is not something a retry can fix.
    if (error?.code === "23505") {
      finalSlug = `${slug.slice(0, 72)}-${slugSuffix(ingestion.id)}`;
      ({ data: inserted, error } = await admin
        .from("relays")
        .insert({ ...row, slug: finalSlug })
        .select("id")
        .single());
    }
    if (error || !inserted) {
      throw new Error(`relay insert failed: ${error?.message ?? "no row"}`);
    }
  }
  const relayId = inserted.id;
  if (droppedAvailability) {
    await logBeaconBrief(admin, {
      stage: "categorize",
      level: "info",
      ingestionId: ingestion.id,
      message: `relay ${relayId}: status ${droppedAvailability} dropped, the post does not state it`,
    });
  }

  // The join rows are what the player and team feeds read, so a silent failure
  // here is a Relay that exists and is unreachable from either archive.
  if (refs.playerIds.length > 0) {
    const { error: linkErr } = await admin.from("relay_players").upsert(
      refs.playerIds.map((pid) => ({
        relay_id: relayId,
        player_id: pid,
        is_primary: pid === names.primaryPlayerId,
      })),
      { onConflict: "relay_id,player_id", ignoreDuplicates: true },
    );
    if (linkErr) {
      await logBeaconBrief(admin, {
        stage: "error",
        level: "error",
        ingestionId: ingestion.id,
        message: `relay ${relayId} players could not be linked: ${linkErr.message}`,
      });
    }
  }
  if (refs.teamIds.length > 0) {
    const { error: linkErr } = await admin.from("relay_teams").upsert(
      refs.teamIds.map((tid) => ({ relay_id: relayId, team_id: tid })),
      { onConflict: "relay_id,team_id", ignoreDuplicates: true },
    );
    if (linkErr) {
      await logBeaconBrief(admin, {
        stage: "error",
        level: "error",
        ingestionId: ingestion.id,
        message: `relay ${relayId} teams could not be linked: ${linkErr.message}`,
      });
    }
  }

  if (status === "hidden") {
    const reason =
      statusReason === "grounding"
        ? `grounding failed: ${failures.map((f) => `${f.token} (${f.check}, ${f.where})`).join("; ")}. Edit and publish it from the Relays manager.`
        : "the classify call returned no relay object; the headline is the suggested title. Review it in the Relays manager.";
    await openGroundingModeration(admin, ingestion.id, relayId, reason, failures);
    await logBeaconBrief(admin, {
      stage: "categorize",
      level: "warn",
      ingestionId: ingestion.id,
      message: `relay written hidden (${statusReason}): ${reason}`,
      responsePayload: { relay_id: relayId, failures } as unknown as Json,
    });
  } else {
    await logBeaconBrief(admin, {
      stage: "categorize",
      level: "info",
      ingestionId: ingestion.id,
      message: `relay written: ${extraction.headline}`,
      responsePayload: { relay_id: relayId, slug } as unknown as Json,
    });
  }

  let discordQueued = false;
  let ownCard = status === "published" && input.discord;
  if (ownCard && cardHost) {
    // Joins the story's card: the card is re-rendered with this Relay as an
    // update rather than a second card going out.
    discordQueued = await enqueueCardRefresh(admin, {
      hostIngestionId: cardHost,
      triggerIngestionId: ingestion.id,
    });
    if (discordQueued) {
      ownCard = false;
    } else {
      // Nothing would ever put this update on the story's card, so it is
      // detached and gets a card of its own: a second card beats no card.
      // If even the detach fails, the card of its own still goes out: a later
      // refresh of the story card may then show it twice, which beats never.
      const { error: detachErr } = await admin
        .from("relays")
        .update({ discord_card_ingestion_id: null })
        .eq("id", relayId);
      await logBeaconBrief(admin, {
        stage: "error",
        level: "warn",
        ingestionId: ingestion.id,
        message: `relay ${relayId} could not queue a refresh of the card on ingestion ${cardHost}; posting it as a card of its own${detachErr ? ` (detach also failed: ${detachErr.message})` : ""}`,
      });
    }
  }
  if (ownCard) {
    const payload: QueueJobPayload = {
      ingestion_id: ingestion.id,
      relay_id: relayId,
      role_ids: [],
    };
    const delayMs = Math.max(0, Math.min(input.discordDelaySeconds ?? 0, 900)) * 1000;
    discordQueued = await enqueueQueueJob(
      admin,
      "discord_post",
      payload,
      new Date(Date.now() + delayMs).toISOString(),
    );
  }

  return {
    relayId,
    slug: finalSlug,
    status,
    statusReason,
    groundingFailures: failures,
    discordQueued,
    existed: false,
  };
}

/** The Relay written for one ingestion, or null. A failed read throws. */
export async function loadRelayForIngestion(admin: Admin, ingestionId: string): Promise<RelayRow | null> {
  const { data, error } = await admin.from("relays").select("*").eq("ingestion_id", ingestionId).maybeSingle();
  if (error) throw new Error(`relay could not be read: ${error.message}`);
  return data ?? null;
}

/** Player and team names for a stored Relay, for re-grounding an edit. */
async function namesForRelay(admin: Admin, relayId: string) {
  const [{ data: rp }, { data: rt }] = await Promise.all([
    admin.from("relay_players").select("player_id, is_primary").eq("relay_id", relayId),
    admin.from("relay_teams").select("team_id").eq("relay_id", relayId),
  ]);
  return loadReferenceNames(
    admin,
    // The primary first: loadReferenceNames takes the first id as the primary.
    [...(rp ?? [])].sort((a, b) => Number(b.is_primary) - Number(a.is_primary)).map((r) => r.player_id),
    (rt ?? []).map((r) => r.team_id),
  );
}

export interface RelayTextEdit {
  headline: string;
  facts: RelayFact[];
  timeline: string | null;
  /**
   * Passed only by the native-edit path, with the fresh classify result: it is
   * checked against the edited post like a new one. Left out, the badge stays.
   */
  availability?: RelayAvailability;
}

/**
 * An admin edit of a Relay's text. Re-runs the grounding check against the
 * stored post, publishes on a pass, keeps it hidden with the failures on a
 * miss, and patches the Discord card when one exists.
 *
 * `discord` defaults to true and is the same guarantee writeRelay's own flag
 * carries: the backfill passes false, and no queue row is written at all on
 * that path. Writing one and deleting it afterwards is not equivalent, because
 * the worker runs every minute and a job it has already claimed is no longer
 * pending for the delete to find.
 */
export async function updateRelayText(
  admin: Admin,
  relayId: string,
  edit: RelayTextEdit,
  opts: {
    publishIfGrounded: boolean;
    discord?: boolean;
    resolvedBy?: string | null;
    /** The fresh classify result this text came from, when a native edit was re-read. */
    ai?: CategorizeResult;
  },
): Promise<{
  ok: boolean;
  status: RelayStatus;
  failures: GroundingFailure[];
  error?: string;
  /** What happened to the Discord card, when there is something to tell. */
  note?: string;
  warning?: string;
}> {
  const discord = opts.discord !== false;
  const { data: relay } = await admin.from("relays").select("*").eq("id", relayId).maybeSingle();
  if (!relay) return { ok: false, status: "hidden", failures: [], error: "Relay not found." };
  if (relay.status === "retracted") {
    return { ok: false, status: "retracted", failures: [], error: "A retracted Relay cannot be edited." };
  }
  const { data: ingestion } = await admin
    .from("news_ingestions")
    .select("id, text, quoted, retweeted, discord_message_id, ai_result")
    .eq("id", relay.ingestion_id)
    .maybeSingle();
  if (!ingestion) return { ok: false, status: relay.status as RelayStatus, failures: [], error: "Source post not found." };

  const normalized = normalizeRelayExtraction({
    headline: edit.headline,
    kind: relay.kind,
    facts: edit.facts,
    timeline: edit.timeline,
    availability: edit.availability ?? relay.availability ?? "none",
  });
  if (!normalized) {
    return { ok: false, status: relay.status as RelayStatus, failures: [], error: `The headline must be at least ${RELAY_HEADLINE_MIN} characters.` };
  }

  const names = await namesForRelay(admin, relayId);
  const grounding = await groundCard(
    admin,
    {
      text: ingestion.text ?? "",
      quotedText: quotedText(ingestion.quoted),
      retweetedText: quotedText(ingestion.retweeted),
      playerNames: names.playerNames,
      teamNames: names.teamNames,
      modelNames: [...modelNamesOf(ingestion.ai_result), ...modelNamesOf(opts.ai)],
    },
    normalized,
  );

  const badge =
    edit.availability === undefined
      ? {}
      : {
          availability: availabilityIsStated(normalized.availability, {
            text: ingestion.text,
            quotedText: quotedText(ingestion.quoted),
            retweetedText: quotedText(ingestion.retweeted),
            primaryPlayerNames: names.primaryPlayerNames,
          })
            ? normalized.availability
            : "none",
        };

  const nextStatus: RelayStatus = grounding.ok
    ? opts.publishIfGrounded
      ? "published"
      : (relay.status as RelayStatus)
    : "hidden";
  const slug = nextStatus === "published" ? await slugOnFirstPublish(admin, relay, normalized.headline) : null;
  // A public Relay going hidden: put on record that it was public, before the write.
  const recorded =
    nextStatus === "hidden" && relay.status === "published"
      ? await settleRelayReview(admin, relay.ingestion_id, "approved", opts.resolvedBy)
      : true;
  const write = admin
    .from("relays")
    .update({
      ...(slug ? { slug } : {}),
      headline: normalized.headline,
      facts: normalized.facts as unknown as JsonColumn,
      timeline: normalized.timeline,
      ...badge,
      status: nextStatus,
      status_reason: grounding.ok ? (nextStatus === "hidden" ? relay.status_reason : null) : "grounding",
      updated_at: new Date().toISOString(),
    })
    .eq("id", relayId);
  // Only from the address that was recorded: a second publish at the same
  // moment would otherwise replace the first one's and leave no record of it.
  const { data: written, error } = await (slug ? write.eq("slug", relay.slug) : write).select("id").maybeSingle();
  if (error) return { ok: false, status: relay.status as RelayStatus, failures: grounding.failures, error: error.message };
  if (slug && !written) {
    return { ok: false, status: relay.status as RelayStatus, failures: [], error: CHANGED_WHILE_PUBLISHING };
  }

  // An edit that fails the check hides the Relay, and the review queue is
  // driven by moderation rows, so a Relay hidden here without one (a published
  // Relay whose source post was edited on X, or one the owner edited after
  // publishing) would drop out of sight. Open a row unless one is already
  // pending for this post.
  if (!grounding.ok) {
    const { count } = await admin
      .from("beacon_brief_moderation")
      .select("id", { count: "exact", head: true })
      .eq("ingestion_id", relay.ingestion_id)
      .eq("status", "pending")
      .eq("type", "failed_task")
      .filter("detail->>job_type", "eq", "relay_grounding");
    if (!count) {
      const reason = `grounding failed after an edit: ${grounding.failures
        .map((f) => `${f.token} (${f.check}, ${f.where})`)
        .join("; ")}.`;
      await openGroundingModeration(admin, relay.ingestion_id, relayId, reason, grounding.failures);
    }
  }

  let note: string | undefined;
  let warning: string | undefined = recorded ? undefined : NOT_RECORDED_WARNING;
  if (grounding.ok && nextStatus === "published") {
    // Read before the review row is closed, which marks it approved.
    const neverPublic =
      discord && relay.status === "hidden" ? await heldAndNeverPublic(admin, relay.ingestion_id) : false;
    await settleRelayReview(admin, relay.ingestion_id, "approved", opts.resolvedBy);
    if (!discord) {
      // Nothing to enqueue, by the caller's instruction.
    } else if (relay.discord_card_ingestion_id) {
      // Shown as an update on another post's card. A correction re-renders
      // that card; a Relay coming back from hidden joins it only while the
      // card is young, else gets a card of its own (republishAttachedRelay).
      if (relay.status === "published") {
        await enqueueCardRefresh(admin, {
          hostIngestionId: relay.discord_card_ingestion_id,
          triggerIngestionId: relay.ingestion_id,
        });
      } else {
        const settings = await loadBeaconBriefSettings(admin);
        const sent = await republishAttachedRelay(admin, relay, settings.discordEditWindowMinutes);
        if (sent === "too_old") note = OLD_POST_NOTE;
      }
    } else if (ingestion.discord_message_id) {
      const payload: QueueJobPayload = {
        ingestion_id: relay.ingestion_id,
        target_ingestion_id: relay.ingestion_id,
        relay_id: relayId,
      };
      await enqueueQueueJob(admin, "discord_patch", payload);
    } else if (relay.status !== "published") {
      ({ note, warning } = await queueFirstCard(admin, relay, neverPublic));
    }
  }

  return {
    ok: true,
    status: nextStatus,
    failures: grounding.failures,
    ...(note ? { note } : {}),
    ...(warning ? { warning } : {}),
  };
}

/**
 * Set or remove a Relay's status badge and nothing else: no grounding check, no
 * change of status, headline or time, no Discord job and no email. An edit
 * through updateRelayText can hide a published report, so the badge does not go
 * that way. The caller checks the admin.
 */
export async function setRelayBadge(
  admin: Admin,
  relayId: string,
  availability: RelayAvailability,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data, error } = await admin
    .from("relays")
    .update({ availability })
    .eq("id", relayId)
    .neq("status", "retracted")
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  return data ? { ok: true } : { ok: false, error: "Relay not found, or it is retracted." };
}

/**
 * Hide, unhide or retract a Relay. Publishing a held one queues its Discord
 * card when it never had one (queueFirstCard). A retraction edits the Discord
 * card through the existing discord_patch job and, when a published Brief already cites the
 * Relay, opens a brief_correction moderation row against that Brief. The
 * system never edits a published Brief on its own.
 *
 * PUBLISHING RE-RUNS THE GROUNDING CHECK. Plan 15 says a Relay that fails the
 * check is never published and never posted, and a hidden Relay is hidden
 * because it failed one (or because the extraction fell back to a suggested
 * title that was never checked at all). Unhiding without re-checking was a
 * one-click route past the guarantee.
 */
export async function setRelayStatus(
  admin: Admin,
  relayId: string,
  status: RelayStatus,
  reason: string | null,
  options: {
    /**
     * The OWNER'S override. Publishes without re-running the grounding check,
     * for a Relay the owner has read against the source post and judged
     * correct where the check disagreed. The check exists to stop the model
     * publishing from memory; it was never meant to outrank the person whose
     * byline the site carries. Recorded in status_reason so the override is
     * visible in the manager afterwards.
     */
    force?: boolean;
    /** The admin who made the decision, recorded on the closed review row. */
    resolvedBy?: string | null;
  } = {},
): Promise<{
  ok: boolean;
  error?: string;
  /** What happened to the Discord card, when a Relay was published. */
  note?: string;
  warning?: string;
  failures?: GroundingFailure[];
}> {
  const { data: relay } = await admin
    .from("relays")
    .select("id, slug, ingestion_id, status, brief_id, headline, kind, facts, timeline, availability, discord_card_ingestion_id, source_posted_at")
    .eq("id", relayId)
    .maybeSingle();
  if (!relay) return { ok: false, error: "Relay not found." };
  if (relay.status === "retracted") return { ok: false, error: "A retracted Relay stays retracted." };
  if ((status === "hidden" || status === "retracted") && !reason?.trim()) {
    return { ok: false, error: "A reason is required." };
  }

  if (status === "published" && relay.status !== "published" && !options.force) {
    const check = await recheckStoredGrounding(admin, relay);
    if (check && check.failures.length > 0 && check.failures.every((f) => f.check === "lookup")) {
      return {
        ok: false,
        error: "The player names in this Relay could not be looked up. Try again in a few minutes.",
        failures: check.failures,
      };
    }
    if (check && !check.ok) {
      return {
        ok: false,
        error: `The grounding check still fails on the stored text: ${check.failures
          .map((f) => `${f.token} (${f.check}, ${f.where})`)
          .join("; ")}. Edit the text and publish from the edit form.`,
        failures: check.failures,
      };
    }
  }

  const slug = status === "published" ? await slugOnFirstPublish(admin, relay, relay.headline) : null;
  // A public Relay going hidden: put on record that it was public, before the write.
  const wasPublic = status === "hidden" && relay.status === "published";
  const recorded = wasPublic
    ? await settleRelayReview(admin, relay.ingestion_id, "approved", options.resolvedBy)
    : true;

  // brief_id is read back from the write itself: an approval may have stamped it
  // since the read above.
  const write = admin
    .from("relays")
    .update({ ...(slug ? { slug } : {}), status, status_reason: reason?.trim() || null, updated_at: new Date().toISOString() })
    .eq("id", relayId);
  // Only from the address that was recorded, as in updateRelayText.
  const { data: updated, error } = await (slug ? write.eq("slug", relay.slug) : write).select("brief_id").maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (slug && !updated) return { ok: false, error: CHANGED_WHILE_PUBLISHING };
  const briefId = updated?.brief_id ?? relay.brief_id;

  // Read before the review row is closed, which marks it approved.
  const neverPublic =
    status === "published" && relay.status === "hidden"
      ? await heldAndNeverPublic(admin, relay.ingestion_id)
      : false;

  // Whatever the owner decided here, the review row is answered.
  if (!wasPublic) {
    await settleRelayReview(admin, relay.ingestion_id, status === "published" ? "approved" : "rejected", options.resolvedBy);
  }

  // A Relay shown as an update on another post's card: publishing or hiding it
  // re-renders that card so it matches the site. A retraction reaches the same
  // card through the discord_patch below, which the worker redirects to it.
  let warning: string | undefined = recorded ? undefined : NOT_RECORDED_WARNING;
  let note: string | undefined;
  if (relay.discord_card_ingestion_id && status !== "retracted" && status !== relay.status) {
    if (status === "published") {
      const settings = await loadBeaconBriefSettings(admin);
      const sent = await republishAttachedRelay(admin, relay, settings.discordEditWindowMinutes);
      if (sent === "too_old") note = OLD_POST_NOTE;
    } else {
      await enqueueCardRefresh(admin, {
        hostIngestionId: relay.discord_card_ingestion_id,
        triggerIngestionId: relay.ingestion_id,
      });
    }
  }

  if (status === "published" && relay.status === "hidden" && !relay.discord_card_ingestion_id) {
    ({ note, warning } = await queueFirstCard(admin, relay, neverPublic));
  }
  if (status === "retracted") {
    const payload: QueueJobPayload = {
      ingestion_id: relay.ingestion_id,
      target_ingestion_id: relay.ingestion_id,
      relay_id: relayId,
      retract: true,
    };
    if (!(await enqueueQueueJob(admin, "discord_patch", payload))) {
      warning = RETRACT_CARD_WARNING;
    }
    const card = await retractCardRecord(admin, relay);
    if (card === "unconfirmed") warning = RETRACT_UNKNOWN_CARD_WARNING;
    if (card === "unread") warning ??= RETRACT_UNCHECKED_CARD_WARNING;
    if (briefId) {
      const { error: modErr } = await admin.from("beacon_brief_moderation").insert({
        article_id: briefId,
        ingestion_id: relay.ingestion_id,
        type: "brief_correction",
        status: "pending",
        detail: { relay_id: relayId, headline: relay.headline, reason: reason?.trim() ?? "" } as unknown as JsonColumn,
      });
      if (modErr) {
        await logBeaconBrief(admin, {
          stage: "error",
          level: "error",
          ingestionId: relay.ingestion_id,
          message: `retracted relay ${relayId} is cited by brief ${briefId} but the correction row could not be opened: ${modErr.message}`,
        });
      }
    }
  }
  return { ok: true, ...(note ? { note } : {}), ...(warning ? { warning } : {}) };
}

const OLD_POST_NOTE = `The post is more than ${CARD_MAX_AGE_HOURS} hours old, so no Discord card was sent.`;

/**
 * True for a Relay that was held for review and has never been public, false
 * for any other, null when the review rows cannot be read. A row opened by a
 * failed edit does not count: that Relay could have been public before it. An
 * approved row means it was published.
 */
async function heldAndNeverPublic(admin: Admin, ingestionId: string): Promise<boolean | null> {
  const { data, error } = await admin
    .from("beacon_brief_moderation")
    .select("status, detail")
    .eq("ingestion_id", ingestionId)
    .eq("type", "failed_task")
    .filter("detail->>job_type", "eq", "relay_grounding");
  if (error || !data) return null;
  if (data.some((row) => row.status === "approved")) return false;
  return data.some((row) => {
    const reason = (row.detail as { error?: unknown } | null)?.error;
    return !String(reason ?? "").startsWith("grounding failed after an edit");
  });
}

/**
 * Queue the first Discord card of a Relay that was just published, unless it has
 * one, may have one or has one on the way. Says which, for the owner. Two jobs
 * for one post still send one card: the worker claims the post before it sends.
 *
 * A held report that was never public has no age limit: publishing it by hand is
 * deliberate. Anything else, such as a public or backfilled Relay that was
 * hidden and published again, sends no card for an old post.
 */
async function queueFirstCard(
  admin: Admin,
  relay: { id: string; ingestion_id: string; source_posted_at: string },
  neverPublic: boolean | null,
): Promise<{ note?: string; warning?: string }> {
  const { data: card, error } = await admin
    .from("news_ingestions")
    .select("discord_message_id, discord_webhook_id")
    .eq("id", relay.ingestion_id)
    .maybeSingle();
  if (error || !card) {
    return { warning: "The site could not check for a Discord card, so none was queued. Look at the channel. For a post under 24 hours old, hiding and unhiding the Relay tries again." };
  }
  if (card.discord_message_id) return { note: "Its Discord card was sent earlier." };
  if (card.discord_webhook_id) {
    return { warning: "Its Discord card may have been sent earlier, so a second one was not queued. Check the channel." };
  }
  if (!(await loadBeaconBriefSettings(admin)).discordEnabled) {
    return { note: "Discord posting is off, so no card was sent." };
  }
  if (await pendingDiscordPost(admin, relay.ingestion_id)) return { note: "Its Discord card is already queued." };
  if (neverPublic !== true && isTooOldForCard(relay.source_posted_at)) {
    return neverPublic === null
      ? {
          warning: `The site could not check whether this report was public before. The post is more than ${CARD_MAX_AGE_HOURS} hours old, so no Discord card was queued.`,
        }
      : { note: OLD_POST_NOTE };
  }
  const payload: QueueJobPayload = {
    ingestion_id: relay.ingestion_id,
    relay_id: relay.id,
    role_ids: [],
    // The worker counts a late republish from the post, not from this job. A
    // report never public counts from the job: it is public from now.
    ...(neverPublic === true ? {} : { public_since: relay.source_posted_at }),
  };
  return (await enqueueQueueJob(admin, "discord_post", payload))
    ? { note: "Its Discord card is queued." }
    : { warning: "Its Discord card could not be queued." };
}

export const NOT_RECORDED_WARNING =
  "The site could not record that this report was public. Publishing it again could send a new Discord card for an old post. Check the channel before you do.";

export const RETRACT_CARD_WARNING =
  "The Discord card change could not be queued, so the card may still show this report. Edit or delete it in Discord.";

export const RETRACT_UNKNOWN_CARD_WARNING =
  "The site has no record of this card's Discord message, so it cannot change the card. If the card is in the channel, edit or delete it there.";

export const RETRACT_UNCHECKED_CARD_WARNING =
  "The Discord card could not be checked. Look at the channel, and edit or delete the card if it still shows this report.";

/**
 * Whether the card a retraction edits can be found. A marker with no message id
 * is a send that was never confirmed, so there is no message to change. A
 * failed read is not "no card".
 */
async function retractCardRecord(
  admin: Admin,
  relay: Pick<RelayRow, "ingestion_id" | "discord_card_ingestion_id">,
): Promise<"ok" | "unconfirmed" | "unread"> {
  const { data: card, error } = await admin
    .from("news_ingestions")
    .select("discord_message_id, discord_webhook_id")
    .eq("id", relay.discord_card_ingestion_id ?? relay.ingestion_id)
    .maybeSingle();
  if (error) return "unread";
  return card?.discord_webhook_id && !card.discord_message_id ? "unconfirmed" : "ok";
}

/**
 * What a retraction does beyond the site, done again for a Relay that is
 * already retracted: an earlier try may have failed at any of it. The card
 * change only edits the card, so queuing it twice is safe. ok false when the
 * card change or the Brief correction item still could not be saved.
 */
export async function repeatRetractionFollowUps(
  admin: Admin,
  relay: Pick<
    RelayRow,
    "id" | "ingestion_id" | "discord_card_ingestion_id" | "brief_id" | "headline" | "status_reason"
  >,
): Promise<{ ok: true; warning?: string } | { ok: false; error: string }> {
  const payload: QueueJobPayload = {
    ingestion_id: relay.ingestion_id,
    target_ingestion_id: relay.ingestion_id,
    relay_id: relay.id,
    retract: true,
  };
  if (!(await enqueueQueueJob(admin, "discord_patch", payload))) {
    return { ok: false, error: "the Discord card change could not be queued" };
  }
  const card = await retractCardRecord(admin, relay);
  const done = {
    ok: true as const,
    ...(card === "unconfirmed" ? { warning: RETRACT_UNKNOWN_CARD_WARNING } : {}),
    ...(card === "unread" ? { warning: RETRACT_UNCHECKED_CARD_WARNING } : {}),
  };
  if (!relay.brief_id) return done;
  const { data: rows, error: readError } = await admin
    .from("beacon_brief_moderation")
    .select("id")
    .eq("ingestion_id", relay.ingestion_id)
    .eq("type", "brief_correction")
    .limit(1);
  if (readError) return { ok: false, error: readError.message };
  if (rows && rows.length > 0) return done;
  const { error } = await admin.from("beacon_brief_moderation").insert({
    article_id: relay.brief_id,
    ingestion_id: relay.ingestion_id,
    type: "brief_correction",
    status: "pending",
    detail: { relay_id: relay.id, headline: relay.headline, reason: relay.status_reason ?? "" } as unknown as JsonColumn,
  });
  return error ? { ok: false, error: error.message } : done;
}

/**
 * Re-run the grounding check on a Relay's STORED text against its stored post.
 * Null when the post is gone, which is not evidence either way, so the caller
 * treats it as no verdict rather than as a pass or a failure.
 */
async function recheckStoredGrounding(
  admin: Admin,
  relay: {
    id: string;
    ingestion_id: string;
    kind: string;
    headline: string;
    facts: Json;
    timeline: string | null;
    availability: string | null;
  },
): Promise<{ ok: boolean; failures: GroundingFailure[] } | null> {
  const { data: ingestion } = await admin
    .from("news_ingestions")
    .select("id, text, quoted, retweeted, ai_result")
    .eq("id", relay.ingestion_id)
    .maybeSingle();
  if (!ingestion) return null;
  const names = await namesForRelay(admin, relay.id);
  return groundCard(
    admin,
    {
      text: ingestion.text ?? "",
      quotedText: quotedText(ingestion.quoted),
      retweetedText: quotedText(ingestion.retweeted),
      playerNames: names.playerNames,
      teamNames: names.teamNames,
      modelNames: modelNamesOf(ingestion.ai_result),
    },
    {
      headline: relay.headline,
      facts: parseRelayFacts(relay.facts),
      timeline: relay.timeline,
    },
  );
}

/** Link a resolved player or team reference to the Relay for an ingestion, when one exists. */
export async function linkRelayReference(
  admin: Admin,
  ingestionId: string,
  ref: { kind: "player"; playerId: string } | { kind: "team"; teamId: string },
): Promise<boolean> {
  const relay = await loadRelayForIngestion(admin, ingestionId);
  if (!relay) return false;
  if (ref.kind === "player") {
    const { error } = await admin
      .from("relay_players")
      .upsert({ relay_id: relay.id, player_id: ref.playerId }, { onConflict: "relay_id,player_id", ignoreDuplicates: true });
    return !error;
  }
  const { error } = await admin
    .from("relay_teams")
    .upsert({ relay_id: relay.id, team_id: ref.teamId }, { onConflict: "relay_id,team_id", ignoreDuplicates: true });
  return !error;
}
