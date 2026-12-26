/**
 * The 24 hour shared copy of the Brief article and edition list data.
 *
 * Every action that changes a public article, or which editions are listed,
 * calls clearBriefArticleCache, so a change shows at once. A new write path
 * must call it too.
 *
 * A read that failed, or found nothing, is returned to its caller and not
 * kept. The key carries the day: unstable_cache hands back an expired entry
 * while it rebuilds, and keeps it when the rebuild throws, so without the day
 * an article removed by a script could be served for good.
 */

import { revalidateTag, unstable_cache } from "next/cache";
import { CACHE_TAGS, CACHE_TTL } from "@/lib/cache-tags";

class Unkept extends Error {
  constructor(readonly value: unknown) {
    super("brief read not cached");
  }
}

/** Bump the version in `key` whenever the shape of the value changes. */
export async function cachedBriefRead<T>(
  key: string[],
  read: () => Promise<{ value: T; keep: boolean }>,
): Promise<T> {
  const day = String(Math.floor(Date.now() / (CACHE_TTL.daily * 1000)));
  const load = unstable_cache(
    async () => {
      const { value, keep } = await read();
      if (!keep) throw new Unkept(value);
      return value;
    },
    [...key, day],
    { revalidate: CACHE_TTL.daily, tags: [CACHE_TAGS.briefArticles] },
  );
  try {
    return await load();
  } catch (err) {
    if (err instanceof Unkept) return err.value as T;
    throw err;
  }
}

export function clearBriefArticleCache(): void {
  try {
    revalidateTag(CACHE_TAGS.briefArticles);
  } catch (err) {
    // Outside a Next request (a script) there is no cache to clear. The write
    // that just happened must not be reported as failed because of it.
    console.error("[brief] article cache not cleared", err);
  }
}
