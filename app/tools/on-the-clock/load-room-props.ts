import { createClient, createAdminClient } from "@/lib/supabase/server";
import { loadOfferState, publicOffer } from "@/lib/commerce/offer";
import {
  resolveHandleGate,
  resolveSleeperViewer,
} from "@/lib/sleeper-handle/resolve";
import { resolveSourceSlug } from "@/lib/preferences";
import { describeSource, getAvailableSources } from "@/lib/source";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";

/**
 * The reader's side of what OnTheClockClient needs, for both pages that render
 * it: /tools/on-the-clock and a league's Draft page. The admin settings are
 * loaded by each page, because each gates on the feature switch first.
 */
export async function loadRoomProps(
  admin: ReturnType<typeof createAdminClient>,
  supabase: Awaited<ReturnType<typeof createClient>>,
  username: string | string[] | undefined,
) {
  // Both, in parallel. The gate answers "guest" for a signed-out reader
  // without ever consulting the URL, so on its own a shared `?username=` link
  // would do nothing for the readers most likely to be following one. Both
  // reads are memoized per request, so this is one round trip, not two.
  // The offer is for the screen after the draft: one memoized read, narrowed to
  // what the client may hold. Null when the store is closed or the placement is
  // switched off, and the screen renders nothing for it.
  const [handleGate, urlViewer, offerState] = await Promise.all([
    resolveHandleGate(supabase, username),
    resolveSleeperViewer(supabase, username),
    loadOfferState(admin),
  ]);
  const reviewOffer = publicOffer(offerState, "on-the-clock");

  // The board always prices on FF Beacon values. A reader who chose another
  // source in the header is told so in the room's command bar.
  const [sourceResolution, sourceRegistry] = await Promise.all([
    resolveSourceSlug(supabase, undefined),
    getAvailableSources(supabase),
  ]);
  const readerSourceName =
    sourceResolution.slug && sourceResolution.slug !== FFBEACON_SOURCE_SLUG
      ? describeSource(sourceRegistry, sourceResolution.slug)
      : null;
  const decisionSourceName = describeSource(sourceRegistry, FFBEACON_SOURCE_SLUG);

  return { handleGate, urlViewer, reviewOffer, readerSourceName, decisionSourceName };
}
