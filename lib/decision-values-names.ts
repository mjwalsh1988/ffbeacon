/**
 * The two display names the grading notice needs, for a page that does not
 * already hold the source registry. Server only. Fails soft: the notice is one
 * explanatory sentence and must never take a page down.
 */
import { resolveSourceSlug } from "@/lib/preferences";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { describeSource, getAvailableSources } from "@/lib/source";
import { createClient } from "@/lib/supabase/server";

export type DecisionValuesNames = {
  decisionSourceName: string;
  /** Null when the reader's source is FF Beacon, or could not be read. */
  readerSourceName: string | null;
};

export async function loadDecisionValuesNames(urlSource?: string): Promise<DecisionValuesNames> {
  try {
    const supabase = await createClient();
    const [resolved, registry] = await Promise.all([
      resolveSourceSlug(supabase, urlSource),
      getAvailableSources(supabase),
    ]);
    return {
      decisionSourceName: describeSource(registry, FFBEACON_SOURCE_SLUG),
      readerSourceName:
        resolved.slug && resolved.slug !== FFBEACON_SOURCE_SLUG
          ? describeSource(registry, resolved.slug)
          : null,
    };
  } catch (err) {
    console.error("[decision values] could not name the reader's source", err);
    return { decisionSourceName: "FF Beacon", readerSourceName: null };
  }
}
