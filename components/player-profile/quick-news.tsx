/**
 * Quick news feature at the top of the overview: the single latest published
 * Relay that mentions this player, shown as a headline linking to its
 * permalink, with the facts as a one-line summary. Falls back to a friendly
 * empty state. Server component.
 */

import Link from "next/link";
import { Newspaper } from "lucide-react";
import { formatEastern } from "@/lib/datetime";
import type { LatestArticle } from "@/lib/player-profile";
import { LoadFailed } from "@/components/player-profile/load-failed";
import { endSentence } from "@/lib/end-sentence";

/** Alias of the loader's row shape so the two cannot drift apart. */
export type QuickNewsArticle = LatestArticle;

export function QuickNews({
  article,
  playerName,
  loadFailed = false,
}: {
  article: QuickNewsArticle | null;
  playerName: string;
  /** The headline could not be read, which is not "no headlines". */
  loadFailed?: boolean;
}) {
  return (
    <section aria-labelledby="quick-news-title">
      <div className="flex items-start gap-4">
        <Newspaper aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-ink" />
        <div className="min-w-0">
          <p
            id="quick-news-title"
            className="ss-kicker"
          >
            Latest headline
          </p>
          {loadFailed ? (
            <div className="mt-1">
              <LoadFailed what="The latest headline" />
            </div>
          ) : article ? (
            <>
              <h2 className="mt-1 text-lg font-semibold leading-snug tracking-tight text-ink break-words">
                {article.href ? (
                  <Link
                    href={article.href}
                    className="underline underline-offset-2"
                  >
                    {article.title}
                  </Link>
                ) : (
                  article.title
                )}
              </h2>
              {article.tl_dr && (
                <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{article.tl_dr}</p>
              )}
              {article.published_at && (
                <p className="mt-2 text-xs text-ink-subtle">{formatEastern(article.published_at)}</p>
              )}
            </>
          ) : (
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">
              {endSentence(`No recent headlines for ${playerName}`)} New coverage from The Beacon Brief
              will appear here.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
