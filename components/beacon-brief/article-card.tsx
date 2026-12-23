import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { formatEasternDate } from "@/lib/datetime";
import type { FeedArticle } from "@/lib/beacon-brief-feed";

/** Turn an article_type slug ("roster-moves") into a display label
 * ("Roster Moves"). Used only when an article has no linked category. */
export function articleTypeLabel(type: string): string {
  return type
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Ruled row for one article in the Beacon Brief feed. The whole card is a
 * single link to the article; the category kicker is a decorative label (not a
 * nested link) so the card stays one tap target and keyboard stop.
 */
export function ArticleCard({ article }: { article: FeedArticle }) {
  const label = article.category?.name ?? articleTypeLabel(article.articleType);
  const dateIso = article.publishedAt ?? article.lastUpdated;

  return (
    <Link
      href={`/brief/${article.slug}`}
      className="ss-row-edge group flex h-full flex-col border-b border-line-soft py-4 hover:bg-wash"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="ss-kicker">
          {label}
        </span>
        {dateIso && (
          <span className="ss-label text-ink-muted">{formatEasternDate(dateIso)}</span>
        )}
      </div>

      <h3 className="mt-2 min-w-0 break-words text-[22px] font-bold leading-snug tracking-tight text-ink group-hover:underline sm:text-[24px]">
        {article.title}
      </h3>

      {article.tlDr && (
        <p className="mt-3 line-clamp-3 flex-1 text-[17px] leading-relaxed text-ink-muted">
          {article.tlDr}
        </p>
      )}

      <span className="mt-4 inline-flex items-center gap-2 text-[15px] font-bold text-ink">
        Read article
        <ArrowRight
          aria-hidden="true"
          className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
        />
      </span>
    </Link>
  );
}
