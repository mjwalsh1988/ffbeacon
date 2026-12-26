/**
 * The Beacon Brief: shared, source-agnostic types.
 *
 * BeaconBriefSourceItem is the contract every ingestor must emit. Stage 2 (the
 * curation routing) and the queue worker operate ONLY on this shape, so adding a
 * new source later means writing a new ingestor that produces this type and
 * nothing downstream changes.
 */

export type BeaconBriefSourceType = "x";

export interface BeaconBriefMedia {
  type: "photo" | "video" | "gif";
  url: string;
}

/** Quoted or retweeted content carried along with a post for context. */
export interface BeaconBriefQuoted {
  author_handle: string | null;
  text: string;
  media: BeaconBriefMedia[];
}

/** The normalized post every source ingestor emits. */
export interface BeaconBriefSourceItem {
  source_type: BeaconBriefSourceType;
  /** Our news_sources.id (UUID). */
  source_id: string;
  /** The source's native post id (e.g. tweet id). Dedup key with source_id. */
  source_external_id: string;
  external_url: string;
  author_handle: string;
  author_display_name: string;
  text: string;
  media: BeaconBriefMedia[];
  quoted: BeaconBriefQuoted | null;
  retweeted: BeaconBriefQuoted | null;
  /**
   * True when this post is a retweet whose original could NOT be resolved (the
   * referenced tweet was deleted, withheld, or not returned by the API even after
   * hydration). In that state `text` is only the truncated "RT @user:" stub, so
   * the item must never be turned into an article (it would publish stub text).
   */
  retweet_unresolved: boolean;
  /** True when this post is a native source edit of an earlier post. */
  is_native_edit: boolean;
  /** The earlier post id this natively edits, if any. */
  edit_of_external_id: string | null;
  /** ISO timestamp of the post. */
  created_at: string;
  /** The full raw source object, preserved verbatim into metadata. */
  raw: unknown;
}

/** Strict JSON returned by the inline categorize + context-score call. */
export interface CategorizeResult {
  /** 1 = not about football (filtered to review); 0 = football, continue. */
  non_football: number;
  /**
   * How much a fantasy manager would act on this, 0 to 3.
   *   3 a current player's football situation changed
   *   2 a team's deployment of its players changed
   *   1 real football news that changes no fantasy decision
   *   0 not football at all
   * Compared against bb_relevance_threshold. Distinct from context_score, which
   * only asks whether there is enough information to write an article at all: a
   * well-sourced obituary scores 1 on context and 1 on relevance.
   */
  relevance_tier: number;
  /** One clause explaining the tier. Shown to the admin in the Filtered queue. */
  relevance_reason: string;
  /** 0 = not enough context for an article (Discord only); 1 = make an article. */
  context_score: number;
  /**
   * 1 = the post revisits something already reported (a look back, a recap, a
   * reminder, an anniversary) instead of reporting something new; 0 = news.
   * Optional because results stored before migration 0387 do not carry it; a
   * missing value is treated as 0. Held for review when
   * bb_look_back_filter_enabled is on.
   */
  look_back?: number;
  category_slug: string | null;
  /** NFL player full names mentioned. */
  players: string[];
  /** NFL team names or abbreviations mentioned. */
  teams: string[];
  tags: string[];
  suggested_title: string;
  suggested_slug: string;
}

/** Strict JSON returned by the article writing call. */
export interface ArticleResult {
  title: string;
  slug: string;
  meta_description: string;
  tl_dr: string;
  body_md: string;
  /**
   * The writer's own verdict after research. False means the research revealed
   * the story does not belong on the site at all, which the curation-time gate
   * could not have known from the post text alone (the canonical case: a recruit
   * commitment whose post never names the sport, and research finds it is
   * basketball). False aborts the publish; see handleArticleWrite in ./worker.ts.
   */
  fantasy_impact: boolean;
  /** Why fantasy_impact is false. Empty string when it is true. */
  no_impact_reason: string;
}

/** Strict JSON returned by the revision rewrite (merge) call. */
export interface RevisionRewriteResult {
  title: string;
  meta_description: string;
  tl_dr: string;
  body_md: string;
  change_summary: string;
}

/** A candidate suggestion attached to a reference-match moderation row. */
export interface MatchCandidate {
  id: string;
  label: string;
}

/**
 * Why a name needs review. "not_in_post": it resolved, but the post does not
 * name that player or team, so the model may have guessed. "ambiguous": several
 * players have the name. "shared_name": the post has only part of his name, it
 * fits other players too, and nothing says which one is meant. "no_match": it
 * resolved to nobody. "lookup_failed": the database did not answer, so nothing
 * is known about the name.
 */
export type PendingReason = "not_in_post" | "ambiguous" | "shared_name" | "no_match" | "lookup_failed";

/** A reference (player/team) name that did not confidently auto-resolve. */
export interface PendingReferenceMatch {
  reason: PendingReason;
  kind: "player" | "team";
  rawName: string;
  candidates: MatchCandidate[];
}

/** Output of the reference matcher: confident auto-links + names needing review. */
export interface ReferenceMatchResult {
  categoryId: string | null;
  playerIds: string[];
  teamIds: string[];
  roleIds: string[];
  pending: PendingReferenceMatch[];
}

/**
 * deletion_check is retained so historical rows still type-check; the worker no
 * longer creates them. deletion_sweep replaced it: one job re-verifies every post
 * whose next tapered checkpoint has passed, batched 100 ids per request.
 */
export type QueueJobType =
  | "discord_post"
  | "discord_patch"
  | "article_write"
  | "deletion_check"
  | "deletion_sweep";

/**
 * Payload stored on a beacon_brief_queue row.
 *
 * Every job type except deletion_sweep references one ingestion. The sweep works
 * from stored table state rather than a payload, which is exactly what makes it
 * survive an outage: there is no per-article job to lose.
 */
export interface QueueJobPayload {
  ingestion_id: string;
  /** For article_write: 'create' (new) or 'rewrite' (critical revision merge). */
  mode?: "create" | "rewrite";
  /**
   * For discord_post and discord_patch: the Relay whose text the card carries.
   * When set, the worker renders the card from lib/relays/render.ts (headline,
   * facts, via line, no link, no mention) rather than from the ingestion.
   */
  relay_id?: string;
  /**
   * For discord_post only. A card is not sent for a post that has been public
   * for more than 24 hours, counted from public_since, or from when the job was
   * queued. any_age is the admin's "Send again" and skips that rule.
   */
  any_age?: true;
  public_since?: string;
  /**
   * For discord_post only: "brief" marks the Brief's edition post, which
   * carries article_id and no ingestion. Absent on every other job.
   */
  kind?: "brief";
  article_id?: string;
  /** For discord_patch: the ingestion whose Discord message is edited. */
  target_ingestion_id?: string;
  /**
   * For discord_patch only: re-render the target's card from its current
   * state, the story's own Relay plus every update folded into it (see
   * lib/relays/threads.ts). Set by the Relay writer when a follow-up joins an
   * existing card instead of getting its own.
   */
  card_refresh?: boolean;
  [key: string]: unknown;
}

/** The `relay` object the classify call now returns beside the legacy fields. */
export interface CategorizeResultWithRelay extends CategorizeResult {
  relay?: unknown;
}
