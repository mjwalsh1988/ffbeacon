"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  approveModeration,
  dismissMatch,
  rejectModeration,
  resolveMatch,
  retryModerationTask,
  searchPlayers,
  skipModerationTask,
  type PlayerOption,
} from "@/app/admin/beacon-brief/actions";
import { formatEastern } from "@/lib/datetime";
import { answerOr, LOST } from "@/lib/lost-connection";
import { endSentence } from "@/lib/end-sentence";

/** The ingested source post a moderation item refers to, shown for context. */
export interface IngestedPost {
  authorHandle: string | null;
  text: string;
  externalUrl: string | null;
  media: { type: string; url: string }[];
  quoted: { authorHandle: string | null; text: string } | null;
  retweeted: { authorHandle: string | null; text: string } | null;
}

/** The Relay written from an item's post. */
export interface LinkedRelay {
  headline: string;
  slug: string;
  status: string;
}

export interface DeletionItem {
  type: "deletion";
  id: string;
  created_at: string;
  articleTitle: string | null;
  articleSlug: string | null;
  detail: string;
  relay?: LinkedRelay | null;
  /** The Relay read failed, so whether there is one is not known. */
  relayUnread?: boolean;
  post: IngestedPost | null;
}

export interface MatchItem {
  type: "player_match" | "team_match";
  id: string;
  created_at: string;
  rawName: string;
  /** Why it needs review (PendingReason); null on rows from before it was recorded. */
  reason: string | null;
  candidates: { id: string; label: string }[];
  articleTitle: string | null;
  articleSlug: string | null;
  articleReady: boolean;
  /** The status of the post's Relay; null when it has none, "unknown" when that could not be read. */
  relayStatus: string | null;
  relay?: LinkedRelay | null;
  post: IngestedPost | null;
}

export interface FailedTaskItem {
  type: "failed_task";
  id: string;
  created_at: string;
  jobType: string;
  error: string | null;
  attempts: number | null;
  articleTitle: string | null;
  articleSlug: string | null;
  post: IngestedPost | null;
}

/**
 * A Brief edition waiting for review (brief_review), or a published edition
 * whose cited Relay was retracted (brief_correction). Neither is decided
 * here: the Brief desk review page owns approve, reject and edit, so this row
 * is a signpost with a link and no buttons. Before it existed these rows fell
 * through to the deletion row, which offered to retract a source post that
 * had nothing to do with the edition.
 */
export interface BriefReviewItem {
  type: "brief_review" | "brief_correction";
  id: string;
  created_at: string;
  articleTitle: string | null;
  /** The brief_editions row, for the review link; null when the edition row is gone. */
  editionId: string | null;
  post: IngestedPost | null;
}

export type ModerationItem = DeletionItem | MatchItem | FailedTaskItem | BriefReviewItem;

export interface TeamOption {
  id: string;
  abbreviation: string;
  name: string;
}

type Status = { msg: string; error: boolean; warning?: boolean } | null;
type RunFn = (
  fn: () => Promise<{ ok: boolean; error?: string; warning?: string }>,
  okMsg: string,
) => void;

/** The heading and hidden summary that tell one row's buttons from another's. */
function rowDescribedBy(itemId: string): string {
  return `mod-${itemId}-title mod-${itemId}-summary`;
}

const btnClass =
  "ss-btn ss-btn-outline ss-btn-sm";
const inputClass =
  "ss-field w-full";

/**
 * The ingested source post this item is about, so the reviewer has the full
 * context (text, quoted/retweeted content, attachments, link) needed to decide
 * which player/team to link or whether to approve a deletion.
 */
export function PostContext({
  post,
  label = "Post being moderated",
}: {
  post: IngestedPost | null;
  label?: string;
}) {
  if (!post) return null;
  const context = post.retweeted ?? post.quoted;
  // Skip the quoted/retweeted block when its text is the same as the main text
  // (a retweet promotes the original text into the body), to avoid showing it twice.
  const showContext =
    context !== null && context.text.trim() !== post.text.trim();
  const contextLabel = post.retweeted ? "Retweeted post" : "Quoted post";

  return (
    <figure className="mb-3">
      <figcaption className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-subtle">
        <span className="font-semibold text-ink-muted">{label}</span>
        {post.authorHandle ? (
          <span className="font-mono">@{post.authorHandle}</span>
        ) : null}
        {post.externalUrl ? (
          <a
            href={post.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-accent underline"
            aria-label="View the original post on X (opens in a new tab)"
          >
            View on X
          </a>
        ) : null}
      </figcaption>
      {post.text ? (
        <p className="whitespace-pre-wrap text-sm text-ink">{post.text}</p>
      ) : (
        <p className="text-sm text-ink-subtle">(this post has no text)</p>
      )}
      {showContext && context ? (
        <div className="mt-2 border-l-2 border-line pl-3">
          <p className="text-xs text-ink-subtle">
            {contextLabel}
            {context.authorHandle ? ` from @${context.authorHandle}` : ""}
          </p>
          <p className="whitespace-pre-wrap text-sm text-ink-muted">
            {context.text}
          </p>
        </div>
      ) : null}
      {post.media.length > 0 ? (
        <p className="mt-2 text-xs text-ink-subtle">
          {post.media.length}{" "}
          {post.media.length === 1 ? "attachment" : "attachments"} (
          {post.media.map((m) => m.type).join(", ")}). Open the post to view.
        </p>
      ) : null}
    </figure>
  );
}

/**
 * The Relay's headline, linked to its public page while it is published and to
 * the Relays manager otherwise.
 */
function RelayReference({ relay }: { relay: LinkedRelay }) {
  const published = relay.status === "published";
  return (
    <>
      Relay{published ? "" : ` (${relay.status})`}:{" "}
      <Link
        href={published ? `/brief/relay/${relay.slug}` : "/admin/brief-desk/relays"}
        className="inline-flex min-h-[44px] items-center break-words font-semibold text-accent underline [overflow-wrap:anywhere]"
      >
        {relay.headline}
      </Link>
    </>
  );
}

function DeletionRow({
  item,
  pending,
  run,
}: {
  item: DeletionItem;
  pending: boolean;
  run: RunFn;
}) {
  // Article wording only for an item that has an article. Approving also
  // retracts the post's Relay and marks its Discord message, so each case
  // names what it touches (approveDeletion, lib/beacon-brief/deletion.ts).
  const hasArticle = item.articleTitle !== null;
  const relay = item.relay ?? null;
  const unread = !relay && item.relayUnread === true;
  const gone = hasArticle
    ? "The source post for this article appears to have been deleted."
    : relay
      ? "The source post for this Relay appears to have been deleted."
      : unread
        ? "The source post appears to have been deleted."
        : "The source post appears to have been deleted, and no Relay or article is linked to it.";
  let explanation: string;
  let effect: string;
  let keep: string;
  if (hasArticle && relay) {
    explanation = "Approve to unpublish the article, retract the Relay and mark its Discord message, if it has one, as retracted, or reject to keep the article and the Relay.";
    effect = "unpublishes the article, retracts the Relay and marks its Discord message, if it has one, as retracted.";
    keep = "article and Relay";
  } else if (hasArticle && unread) {
    explanation = "The Relay for it could not be read. Approve to unpublish the article, retract the Relay if there is one and mark the Discord message, if there is one, as retracted, or reject to leave everything as it is.";
    effect = "unpublishes the article, retracts the Relay if there is one and marks the Discord message, if there is one, as retracted.";
    keep = "as is";
  } else if (hasArticle) {
    explanation = "Approve to unpublish the article and mark its Discord message, if it has one, as retracted, or reject to keep the article as is.";
    effect = "unpublishes the article and marks its Discord message, if it has one, as retracted.";
    keep = "article";
  } else if (relay) {
    explanation = "Approve to retract the Relay and mark its Discord message, if it has one, as retracted, or reject to keep the Relay as is.";
    effect = "retracts the Relay and marks its Discord message, if it has one, as retracted.";
    keep = "Relay";
  } else if (unread) {
    explanation = "The Relay for it could not be read. Approve to retract the Relay if there is one, mark the Discord message, if there is one, as retracted and mark the post as deleted, or reject to leave everything as it is.";
    effect = "retracts the Relay if there is one, marks the Discord message, if there is one, as retracted and marks the post as deleted.";
    keep = "as is";
  } else {
    explanation = "Approve to mark the post as deleted and mark its Discord message, if it has one, as retracted, or reject to leave it as it is.";
    effect = "marks the post as deleted and marks its Discord message, if it has one, as retracted.";
    keep = "post";
  }
  const confirmText = `Approve deletion? This ${effect}`;
  return (
    <>
      <p id={`mod-${item.id}-title`} className="font-medium text-ink">
        {hasArticle ? item.articleTitle : relay ? <RelayReference relay={relay} /> : "Deleted source post"}
      </p>
      {hasArticle && relay ? (
        <p className="mt-1 text-sm text-ink">
          <RelayReference relay={relay} />
        </p>
      ) : null}
      {item.articleSlug && (
        <p className="mt-1 text-xs text-ink-subtle">
          <span className="font-mono">{item.articleSlug}</span>{" "}
          <Link
            href="/admin/beacon-brief/articles"
            className="ml-2 font-semibold text-accent underline"
          >
            Open in Articles to review
          </Link>
        </p>
      )}
      <p className="mt-1 text-sm text-ink-muted">
        {gone} {explanation}
      </p>
      <p className="mt-1 text-xs text-ink-subtle">
        Detected {formatEastern(item.created_at)}
        {item.detail ? ` | ${item.detail}` : ""}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          aria-describedby={rowDescribedBy(item.id)}
          disabled={pending}
          className={`${btnClass} hover:border-signal-danger`}
          onClick={() => {
            if (confirm(confirmText)) {
              run(() => approveModeration(item.id), "Deletion approved.");
            }
          }}
        >
          Approve deletion
        </button>
        <button
          type="button"
          aria-describedby={rowDescribedBy(item.id)}
          disabled={pending}
          className={btnClass}
          onClick={() =>
            run(() => rejectModeration(item.id), keep === "as is" ? "Kept as is." : `Kept the ${keep}.`)
          }
        >
          Reject (keep {keep})
        </button>
      </div>
    </>
  );
}

/** What the owner is told before the buttons that link somebody. */
function matchReasonText(reason: string | null, kind: "player" | "team"): string {
  if (reason === "not_in_post") {
    return `The post does not name this ${kind}. The AI may have guessed. Read the post before you link anyone.`;
  }
  if (reason === "shared_name") {
    return "The post gives only part of a name that other players share, and nothing in it says which one is meant. Read the post before you link anyone.";
  }
  if (reason === "lookup_failed") {
    return `The database did not answer, so this name was not checked. The ${kind} may well exist. Read the post, then choose the correct ${kind} below, or dismiss it.`;
  }
  if (reason === "ambiguous") {
    return `More than one ${kind} has this name, so nobody was linked. Choose the correct ${kind} below, or dismiss it.`;
  }
  return `This ${kind} name could not be confidently matched, so it was not auto-linked. Choose the correct ${kind} below to link it, or dismiss it.`;
}

function MatchResolver({
  item,
  teams,
  pending,
  run,
}: {
  item: MatchItem;
  teams: TeamOption[];
  pending: boolean;
  run: RunFn;
}) {
  const isPlayer = item.type === "player_match";
  const kindLabel = isPlayer ? "player" : "team";
  const describedBy = `${rowDescribedBy(item.id)} mod-${item.id}-reason`;

  const isHidden = item.relayStatus === "hidden";
  /** What is still to do after a choice, said with it. */
  const nextStep = isHidden ? " The Relay is still hidden. Publish it from the Relays page." : "";

  // Player search state (only used for player_match).
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlayerOption[]>([]);
  const [searched, setSearched] = useState(false);
  const [searching, startSearch] = useTransition();
  const [searchLost, setSearchLost] = useState(false);

  // Team picker state (only used for team_match).
  const [teamId, setTeamId] = useState("");

  const doSearch = () =>
    startSearch(async () => {
      setSearchLost(false);
      // Null is no answer, which is not the same as no players found.
      const r = await answerOr(() => searchPlayers(query), null);
      setResults(r ?? []);
      setSearched(r !== null);
      setSearchLost(r === null);
    });

  const resultsId = `match-results-${item.id}`;

  return (
    <>
      <p id={`mod-${item.id}-title`} className="font-medium text-ink">
        Unmatched {kindLabel}:{" "}
        <span className="text-accent">{item.rawName}</span>
      </p>
      <p
        id={`mod-${item.id}-reason`}
        className={`mt-1 text-sm ${item.reason === "not_in_post" || item.reason === "shared_name" ? "text-signal-warning" : "text-ink-muted"}`}
      >
        {matchReasonText(item.reason, kindLabel)}
      </p>
      {item.articleTitle && (
        <p className="mt-1 text-xs text-ink-subtle">
          Article: {item.articleTitle}
          {item.articleSlug ? (
            <>
              {" "}
              <span className="font-mono">{item.articleSlug}</span>
            </>
          ) : null}{" "}
          <Link
            href="/admin/beacon-brief/articles"
            className="ml-1 font-semibold text-accent underline"
          >
            Open in Articles
          </Link>
        </p>
      )}
      {item.relay ? (
        <p className="mt-1 text-sm text-ink">
          <RelayReference relay={item.relay} />
        </p>
      ) : null}
      {isHidden && (
        <p className="mt-1 text-sm text-ink-muted">
          The Relay for this post is hidden. Linking a {kindLabel} does not publish it.{" "}
          <Link
            href="/admin/brief-desk/relays"
            className="inline-flex min-h-[44px] items-center font-semibold text-accent underline"
          >
            Open the Relays review
          </Link>
        </p>
      )}
      {!item.articleReady && item.relayStatus === null && (
        <p className="mt-1 text-xs text-signal-warning">
          The Relay for this post is still being written. You can link a {kindLabel} once it exists
          (usually within a minute).
        </p>
      )}
      {!item.articleReady && item.relayStatus === "unknown" && (
        <p className="mt-1 text-xs text-signal-warning">
          The Relay for this post could not be read. Reload the page to see whether it is published.
        </p>
      )}
      <p className="mt-1 text-xs text-ink-subtle">
        Flagged {formatEastern(item.created_at)}
      </p>

      {item.candidates.length > 0 && (
        <fieldset className="mt-3">
          <legend className="mb-1 text-sm font-medium text-ink">
            Suggested matches
          </legend>
          <ul className="flex flex-wrap gap-2">
            {item.candidates.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  aria-describedby={describedBy}
                  disabled={pending}
                  className={btnClass}
                  onClick={() =>
                    run(() => resolveMatch(item.id, c.id), `Linked ${c.label}.${nextStep}`)
                  }
                >
                  Link {c.label}
                </button>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      {isPlayer ? (
        <div className="mt-3">
          <div className="flex flex-wrap gap-2">
            <input
              className={`${inputClass} sm:w-64`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search for a different player"
              aria-label={`Search for a different player to match "${item.rawName}"`}
            />
            <button
              type="button"
              aria-describedby={describedBy}
              disabled={searching}
              className={btnClass}
              onClick={doSearch}
            >
              Search
            </button>
          </div>
          <div aria-live="polite" aria-busy={searching} id={resultsId}>
            {searchLost && (
              <p className="mt-2 text-xs text-signal-danger">
                The search did not go through. Try again.
              </p>
            )}
            {searched && results.length === 0 && (
              <p className="mt-2 text-xs text-ink-subtle">No players found.</p>
            )}
            {results.length > 0 && (
              <p className="sr-only">{results.length} players found.</p>
            )}
          </div>
          {results.length > 0 && (
            <ul className="mt-2 space-y-1">
              {results.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-describedby={describedBy}
                    disabled={pending}
                    className={btnClass}
                    onClick={() =>
                      run(
                        () => resolveMatch(item.id, p.id),
                        `${endSentence(`Linked ${p.full_name}`)}${nextStep}`,
                      )
                    }
                  >
                    Link {p.full_name}
                    {p.position
                      ? ` (${p.position}${p.team ? ` - ${p.team}` : ""})`
                      : ""}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-ink">
              Choose the correct team
            </span>
            <select
              className={`${inputClass} sm:w-64`}
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
            >
              <option value="">Select a team</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.abbreviation})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            aria-describedby={describedBy}
            disabled={pending || !teamId}
            className={btnClass}
            onClick={() =>
              run(() => resolveMatch(item.id, teamId), `Linked the team.${nextStep}`)
            }
          >
            Link selected team
          </button>
        </div>
      )}

      <div className="mt-3">
        <button
          type="button"
          aria-describedby={describedBy}
          disabled={pending}
          className={btnClass}
          onClick={() =>
            run(() => dismissMatch(item.id), `Dismissed (no link).${nextStep}`)
          }
        >
          Dismiss (no link)
        </button>
      </div>
    </>
  );
}

const JOB_TYPE_LABELS: Record<string, string> = {
  discord_post: "Post to Discord",
  discord_patch: "Update the Discord post",
  article_write: "Write the article",
  deletion_sweep: "Re-check whether source posts were deleted",
  deletion_check: "Check whether the source post was deleted",
  categorize: "Sort the post",
  discord_unknown: "Check the Discord channel",
  discord_old: "Discord card not sent",
  relay_write: "Write the Relay",
  relay_correction: "Check a Relay against an edited post",
};

function jobTypeLabel(jobType: string): string {
  return JOB_TYPE_LABELS[jobType] ?? jobType;
}

function BriefReviewRow({ item }: { item: BriefReviewItem }) {
  const isReview = item.type === "brief_review";
  const href = item.editionId ? `/admin/brief-desk/editions/${item.editionId}` : "/admin/brief-desk/editions";
  return (
    <div>
      <p className="font-medium text-ink">
        {isReview ? "Brief edition waiting for your review" : "Brief edition needs a correction"}
      </p>
      {item.articleTitle && <p className="mt-1 text-sm text-ink">{item.articleTitle}</p>}
      <p className="mt-1 text-xs text-ink-subtle">
        {isReview
          ? "The draft is in the Brief desk queue. Read it there, edit what needs editing, then approve or reject it on that page. Nothing about it is decided here."
          : "A Relay this published edition cites was retracted. Open the edition and decide the correction; the system never edits a published Brief on its own."}
      </p>
      <div className="mt-3">
        <a href={href} className={`${btnClass} inline-flex items-center`}>
          Open the edition
          <span className="sr-only">
            {" "}
            in the Brief desk{item.articleTitle ? `: ${item.articleTitle}` : ""}
          </span>
        </a>
      </div>
    </div>
  );
}

function FailedTaskRow({
  item,
  pending,
  run,
}: {
  item: FailedTaskItem;
  pending: boolean;
  run: RunFn;
}) {
  // A Relay that failed grounding never reaches this list: it is reviewed on
  // the Relays page, and the Moderation page filters those rows out.
  const isSetAsidePost = item.jobType === "categorize";
  const isUnknownSend = item.jobType === "discord_unknown";
  const isUnwritten = item.jobType === "relay_write";
  const isOldCard = item.jobType === "discord_old";
  // Nothing to retry: the owner corrects the Relay, then closes the item.
  const isCorrection = item.jobType === "relay_correction";
  return (
    <>
      <p id={`mod-${item.id}-title`} className="font-medium text-ink">
        {isCorrection || isOldCard ? "" : "Failed task: "}
        {jobTypeLabel(item.jobType)}
      </p>
      {item.articleTitle && (
        <p className="mt-1 text-xs text-ink-subtle">
          {isUnknownSend ? "Edition" : "Article"}: {item.articleTitle}
          {item.articleSlug ? (
            <>
              {" "}
              <span className="font-mono">{item.articleSlug}</span>
            </>
          ) : null}{" "}
          {isUnknownSend ? null : (
            <Link
              href="/admin/beacon-brief/articles"
              className="ml-1 font-semibold text-accent underline"
            >
              Open in Articles
            </Link>
          )}
        </p>
      )}
      {isUnknownSend ? (
        <p className="mt-1 text-sm text-ink-muted">
          Discord did not confirm the send, so it is not known whether this
          message reached the channel. Look at the channel first. Send again posts it
          again, including any mention. Skip leaves it as it is and removes it
          from this list.
        </p>
      ) : isOldCard ? (
        <p className="mt-1 text-sm text-ink-muted">
          Send again posts the card to Discord now. Skip leaves it unsent and
          removes it from this list.
        </p>
      ) : isSetAsidePost ? (
        <p className="mt-1 text-sm text-ink-muted">
          This post could not be sorted, so it was set aside and has not been
          published. Retry puts it back in line for the next run. Skip leaves
          it unpublished and removes it from this list.
        </p>
      ) : isUnwritten ? (
        <p className="mt-1 text-sm text-ink-muted">
          This post was saved but its Relay was not written, so it is not on the
          site. Retry writes it from the saved post. Skip leaves it unpublished
          and removes it from this list.
        </p>
      ) : isCorrection ? (
        <p className="mt-1 text-sm text-ink-muted">
          The reporter edited this post and its Relay was not updated to match.
          Compare the edited post with the Relay, correct the Relay if needed,
          then mark this item as checked.{" "}
          <Link
            href="/admin/brief-desk/relays"
            className="inline-flex min-h-[44px] items-center font-semibold text-accent underline"
          >
            Open the Relays manager
          </Link>
        </p>
      ) : (
        <p className="mt-1 text-sm text-ink-muted">
          This task failed on every retry attempt
          {item.attempts !== null ? ` (${item.attempts} attempts)` : ""}.
          Retry sends only this task back to the queue; it does not repeat any
          part of the pipeline that already succeeded (for example, a Discord
          post that already went out will not be posted again). Skip leaves it
          failed and removes it from this list.
        </p>
      )}
      {item.error && (
        <p className="mt-1 whitespace-pre-wrap text-xs text-signal-danger">
          {item.error}
        </p>
      )}
      <p className="mt-1 text-xs text-ink-subtle">
        {isCorrection || isOldCard ? "Flagged" : "Failed"} {formatEastern(item.created_at)}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {isCorrection ? null : (
          <button
            type="button"
            aria-describedby={rowDescribedBy(item.id)}
            disabled={pending}
            className={btnClass}
            onClick={() =>
              run(
                () => retryModerationTask(item.id),
                isUnknownSend || isOldCard
                  ? "Message queued to send again."
                  : isSetAsidePost
                    ? "Post put back in line."
                    : isUnwritten
                      ? "Relay written."
                      : "Task re-queued.",
              )
            }
          >
            {isUnknownSend || isOldCard ? "Send again" : "Retry"}
          </button>
        )}
        <button
          type="button"
          aria-describedby={rowDescribedBy(item.id)}
          disabled={pending}
          className={isCorrection ? btnClass : `${btnClass} hover:border-signal-danger`}
          onClick={() =>
            run(() => skipModerationTask(item.id), isCorrection ? "Marked as checked." : "Task skipped.")
          }
        >
          {isCorrection ? "Mark as checked" : "Skip / Ignore"}
        </button>
      </div>
    </>
  );
}

export function ModerationManager({
  items,
  teams,
}: {
  items: ModerationItem[];
  teams: TeamOption[];
}) {
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<Status>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const warningRef = useRef<HTMLParagraphElement>(null);

  // A success removes the row that held focus, so focus moves to the result.
  useEffect(() => {
    if (status?.warning) warningRef.current?.focus();
    else if (status && !status.error) statusRef.current?.focus();
  }, [status]);

  const run: RunFn = (fn, okMsg) =>
    startTransition(async () => {
      setStatus(null);
      const res = await answerOr(fn, LOST);
      setStatus(
        res.ok
          ? res.warning
            ? { msg: `${okMsg} ${res.warning}`, error: true, warning: true }
            : { msg: okMsg, error: false }
          : { msg: `Failed: ${res.error}`, error: true },
      );
    });

  return (
    <div className="space-y-4">
      <p
        ref={statusRef}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className="min-h-[1.25rem] text-sm text-ink-muted"
      >
        {status && !status.error ? status.msg : ""}
      </p>
      <p
        ref={warningRef}
        tabIndex={-1}
        role="alert"
        aria-live="assertive"
        className={`text-sm ${status?.warning ? "text-signal-warning" : "text-signal-danger"}`}
      >
        {status && status.error ? status.msg : ""}
      </p>
      {items.length === 0 ? (
        <p className="text-sm text-ink-muted">
          Nothing needs your attention right now.
        </p>
      ) : null}
      <ul className="space-y-3">
        {items.map((m) => (
          <li
            key={m.id}
            className="border-t border-line-soft pt-4"
          >
            <PostContext post={m.post} />
            <span id={`mod-${m.id}-summary`} hidden>
              {m.post
                ? `Post by ${m.post.authorHandle ?? "unknown account"}: ${m.post.text.slice(0, 80)}. `
                : ""}
              {formatEastern(m.created_at)}
            </span>
            {m.type === "deletion" ? (
              <DeletionRow item={m} pending={pending} run={run} />
            ) : m.type === "failed_task" ? (
              <FailedTaskRow item={m} pending={pending} run={run} />
            ) : m.type === "player_match" || m.type === "team_match" ? (
              <MatchResolver
                item={m}
                teams={teams}
                pending={pending}
                run={run}
              />
            ) : (
              // The ternary chain above has excluded every other member of the
              // union; the compiler does not follow the two-literal discriminant
              // through a nested ternary, so the last branch names it.
              <BriefReviewRow item={m as BriefReviewItem} />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
