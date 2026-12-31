import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { VALID_PREFERENCE_SLUG } from "@/lib/preferences";
import {
  getActiveFormats,
  getAvailableSourcesStrict,
  pickDefaultSource,
  readSourceSlug,
} from "@/lib/source";
import { DEFAULT_FORMAT_SLUG } from "@/lib/site";

/**
 * The format and value source a share picture is drawn in: what the address
 * names, else the site defaults. Never the visitor's saved preference or
 * cookie, because the picture is stored and handed to everyone.
 *
 * Both slugs are always set, so a loader given them never falls through to the
 * reader's own settings. Throws when the source list cannot be read, so a
 * caller answers "unavailable" and stores nothing.
 */
export async function sharePictureSettings(
  db: SupabaseClient<Database>,
  url: URL,
): Promise<{ formatSlug: string; sourceSlug: string }> {
  const format = url.searchParams.get("format");
  const formats = await getActiveFormats(db);
  const knownFormat =
    format !== null &&
    VALID_PREFERENCE_SLUG.test(format) &&
    (formats.length === 0 || formats.some((f) => f.slug === format));

  const sourceSlug =
    readSourceSlug(url.searchParams.get("source") ?? undefined) ??
    pickDefaultSource(await getAvailableSourcesStrict(db));
  if (!sourceSlug) throw new Error("no default value source");

  return { formatSlug: knownFormat ? format : DEFAULT_FORMAT_SLUG, sourceSlug };
}
