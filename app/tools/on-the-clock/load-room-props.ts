import { createClient, createAdminClient } from "@/lib/supabase/server";
import { loadOfferState, publicOffer } from "@/lib/commerce/offer";
import {
  resolveHandleGate,
  resolveSleeperViewer,
} from "@/lib/sleeper-handle/resolve";
import { withReadFailed } from "@/lib/sleeper-handle/types";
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
  // All in parallel. The gate answers "guest" for a signed-out reader
  // without ever consulting the URL, so on its own a shared `?username=` link
  // would do nothing for the readers most likely to be following one. The gate
  // and viewer reads are memoized per request, so that is one round trip, not
  // two.
  // The offer is for the screen after the draft: one memoized read, narrowed to
  // what the client may hold. Null when the store is closed or the placement is
  // switched off, and the screen renders nothing for it.
  // The source reads are for the command bar: the board always prices on FF
  // Beacon values, and a reader who chose another source is told so.
  let accountUnread = false;
  const [resolvedGate, urlViewer, offerState, sourceResolution, sourceRegistry] =
    await Promise.all([
      resolveHandleGate(supabase, username, {
        onReadFailed: () => void (accountUnread = true),
      }),
      resolveSleeperViewer(supabase, username),
      loadOfferState(admin),
      resolveSourceSlug(supabase, undefined),
      getAvailableSources(supabase),
    ]);
  const handleGate = withReadFailed(resolvedGate, accountUnread);
  const reviewOffer = publicOffer(offerState, "on-the-clock");
  const readerSourceName =
    sourceResolution.slug && sourceResolution.slug !== FFBEACON_SOURCE_SLUG
      ? describeSource(sourceRegistry, sourceResolution.slug)
      : null;
  const decisionSourceName = describeSource(sourceRegistry, FFBEACON_SOURCE_SLUG);

  return { handleGate, urlViewer, reviewOffer, readerSourceName, decisionSourceName };
}
