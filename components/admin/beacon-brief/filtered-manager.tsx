"use client";

import { useState, useTransition } from "react";
import {
  deleteFilteredPost,
  forcePushFiltered,
} from "@/app/admin/beacon-brief/actions";
import { formatEastern } from "@/lib/datetime";
import { answerOr, LOST } from "@/lib/lost-connection";
import { PostContext, type IngestedPost } from "./moderation-manager";

/** One post held in the Filtered review queue. */
export interface FilteredItem {
  id: string;
  created_at: string;
  reason:
    | "keyword"
    | "ai_non_football"
    | "ai_low_relevance"
    | "volume_cap"
    | "ai_look_back";
  /** Blocklist terms that matched (keyword reason only). */
  matchedTerms: string[];
  /** The AI's suggested headline, when it was classified (non-football reason). */
  suggestedTitle: string | null;
  /** Relevance score 0 to 3 (ai_low_relevance reason only). */
  relevanceTier: number | null;
  /** The classifier's one-clause justification for the tier. */
  relevanceReason: string | null;
  /**
   * Set on the volume_cap reason: which player hit the daily article cap, how many
   * articles they already had, and what the cap is. The post is otherwise fine, so
   * this is the one reason where forcing it through is a routine decision.
   */
  volumeCap: { playerName: string; count: number; cap: number } | null;
  /**
   * True when the article stage rejected the post after research rather than the
   * curation gate rejecting it from the post text. Worth distinguishing in the UI:
   * a post that got this far already reached Discord and had its card pulled.
   */
  rejectedAtArticleStage: boolean;
  post: IngestedPost | null;
}

type Status = { msg: string; error: boolean } | null;

const btnClass =
  "ss-btn ss-btn-outline ss-btn-sm";

function reasonLabel(reason: FilteredItem["reason"]): string {
  if (reason === "keyword") return "Blocked keyword";
  if (reason === "ai_low_relevance") return "No fantasy relevance";
  if (reason === "volume_cap") return "Daily article cap";
  if (reason === "ai_look_back") return "Look back at earlier news";
  return "AI flagged as non-football";
}

/** Plain-language gloss for each relevance tier, shown next to the number. */
function tierLabel(tier: number): string {
  if (tier >= 3) return "a current player's football situation";
  if (tier === 2) return "how a team deploys its players";
  if (tier === 1) return "football news that changes no fantasy decision";
  return "not about football";
}

export function FilteredManager({ items }: { items: FilteredItem[] }) {
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<Status>(null);

  const run = (
    fn: () => Promise<{ ok: boolean; error?: string; warning?: string }>,
    okMsg: string,
  ) =>
    startTransition(async () => {
      setStatus(null);
      const res = await answerOr(fn, LOST);
      setStatus(
        res.ok
          ? { msg: res.warning ?? okMsg, error: Boolean(res.warning) }
          : { msg: `Failed: ${res.error}`, error: true },
      );
    });

  // The status regions stay when the last post leaves the list, so its result
  // is still announced.
  return (
    <div className="space-y-4">
      <p
        role="status"
        aria-live="polite"
        className="min-h-[1.25rem] text-sm text-ink-muted"
      >
        {status && !status.error ? status.msg : ""}
      </p>
      <p
        role="alert"
        aria-live="assertive"
        className="text-sm text-signal-danger"
      >
        {status && status.error ? status.msg : ""}
      </p>
      {items.length === 0 ? (
        <p className="text-sm text-ink-muted">
          Nothing has been filtered out. Posts caught by the keyword blocklist,
          flagged as non-football, scored below the fantasy relevance threshold,
          or read as a look back at earlier news will appear here for review.
        </p>
      ) : null}
      <ul className="space-y-3">
        {items.map((item) => {
          const headline =
            item.suggestedTitle ?? item.post?.text?.slice(0, 60) ?? "this post";
          return (
            <li
              key={item.id}
              className="border-t border-line-soft pt-4"
            >
              <PostContext post={item.post} label="Filtered post" />
              <p className="font-medium text-ink">
                Filtered:{" "}
                <span className="text-accent">
                  {reasonLabel(item.reason)}
                </span>
              </p>
              {item.reason === "keyword" && item.matchedTerms.length > 0 ? (
                <p className="mt-1 text-sm text-ink-muted">
                  Matched{" "}
                  {item.matchedTerms.length === 1 ? "keyword" : "keywords"}:{" "}
                  <span className="font-semibold text-ink">
                    {item.matchedTerms.join(", ")}
                  </span>
                </p>
              ) : null}
              {item.reason === "volume_cap" && item.volumeCap ? (
                <p className="mt-1 text-sm text-ink-muted">
                  {item.volumeCap.playerName} already had{" "}
                  <span className="font-semibold text-ink">
                    {item.volumeCap.count}
                  </span>{" "}
                  {item.volumeCap.count === 1 ? "article" : "articles"} in 24
                  hours, at a cap of {item.volumeCap.cap}. Nothing is wrong with
                  this post and its Discord card was posted as normal. Publish it
                  if the story warrants another article.
                </p>
              ) : null}
              {item.reason === "ai_non_football" && item.suggestedTitle ? (
                <p className="mt-1 text-sm text-ink-muted">
                  The classifier read this as not about football. Its suggested
                  headline was: {item.suggestedTitle}
                </p>
              ) : null}
              {item.reason === "ai_look_back" ? (
                <p className="mt-1 text-sm text-ink-muted">
                  The classifier read this as revisiting something already
                  reported (a look back, a recap, a reminder or an anniversary),
                  not as new news. Force it through if it is news after all.
                </p>
              ) : null}
              {item.reason === "ai_low_relevance" ? (
                <>
                  {item.relevanceTier !== null ? (
                    <p className="mt-1 text-sm text-ink-muted">
                      Relevance score{" "}
                      <span className="font-semibold text-ink">
                        {item.relevanceTier} of 3
                      </span>
                      : {tierLabel(item.relevanceTier)}.
                    </p>
                  ) : null}
                  {item.relevanceReason ? (
                    <p className="mt-1 text-sm text-ink-muted">
                      Classifier said: {item.relevanceReason}
                    </p>
                  ) : null}
                  {item.rejectedAtArticleStage ? (
                    <p className="mt-1 text-sm text-ink-muted">
                      Caught at the writing stage, after research. Its Discord
                      card was removed.
                    </p>
                  ) : null}
                </>
              ) : null}
              <p className="mt-1 text-sm text-ink-muted">
                This post was held back from Discord and was not turned into an
                article. Force it through to publish it anyway (this bypasses
                every filter), or delete it to remove it from the system.
              </p>
              <p className="mt-1 text-xs text-ink-subtle">
                Filtered {formatEastern(item.created_at)}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  className={btnClass}
                  onClick={() =>
                    run(
                      () => forcePushFiltered(item.id),
                      "Force-pushed back into the pipeline.",
                    )
                  }
                  aria-label={`Force "${headline}" through the pipeline, bypassing every filter`}
                >
                  Force through pipeline
                </button>
                <button
                  type="button"
                  disabled={pending}
                  className={`${btnClass} hover:border-signal-danger`}
                  onClick={() => {
                    if (
                      confirm(
                        "Delete this post entirely? This permanently removes it from the system and cannot be undone.",
                      )
                    ) {
                      run(
                        () => deleteFilteredPost(item.id),
                        "Deleted from the system.",
                      );
                    }
                  }}
                  aria-label={`Permanently delete "${headline}" from the system`}
                >
                  Delete permanently
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
