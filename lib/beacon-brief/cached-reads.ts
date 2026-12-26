/** The Brief's public reads, through the shared copy in ./article-cache. */

import { createCachedReadClient } from "@/lib/supabase/server";
import { readArticle, type FullArticle } from "@/lib/beacon-brief-feed";
import { readPublishedBriefs, type LatestBrief } from "@/lib/relays/load";
import { cachedBriefRead } from "./article-cache";

/** One published article, or null. A missing article is never kept. */
export function loadCachedArticle(slug: string): Promise<FullArticle | null> {
  return cachedBriefRead(["brief-article-v1", slug], async () => {
    const { article, complete } = await readArticle(createCachedReadClient(), slug);
    return { value: article, keep: complete };
  });
}

/** Every published edition, newest first. A failed read is never kept. */
export function loadCachedPublishedBriefs(): Promise<{ briefs: LatestBrief[]; failed: boolean }> {
  return cachedBriefRead(["brief-editions-v1"], async () => {
    const value = await readPublishedBriefs(createCachedReadClient());
    return { value, keep: !value.failed };
  });
}
