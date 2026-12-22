import { defaultSectionFor } from "@/components/league-shell/jobs";
import { leagueSectionHref } from "@/lib/league-links";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";
import { matchViewerRoster, type ViewerCandidate } from "@/lib/league-viewer";

/**
 * The Sleeper user id behind a saved handle that has none stored: the owner of
 * the roster the handle matches in this league, through `matchViewerRoster`,
 * the one rule every league page uses. Null when the handle owns no team here.
 */
export function ownerIdForHandle(
  candidates: readonly ViewerCandidate[],
  username: string,
): string | null {
  const rosterId = matchViewerRoster(candidates, username, null, null);
  if (rosterId == null) return null;
  return candidates.find((c) => c.sleeperRosterId === rosterId)?.ownerSleeperUserId ?? null;
}

/**
 * Who the draft room treats as the reader.
 *
 * A reader with a saved handle is that account everywhere in the room, even on
 * a `?username=` link to someone else: their team, the link to it, and the
 * handle the room uses for links and reports. Without a saved handle the URL's
 * handle is carried as on every sibling page.
 */
export function draftReaderIdentity({
  sleeperLeagueId,
  ownViewer,
  linkUsername,
  requestedUsername,
}: {
  sleeperLeagueId: string;
  /** The reader's own saved handle, resolved with no URL value. */
  ownViewer: SleeperViewer | null;
  /** The handle the page's own links carry (`viewerLinkUsername`). */
  linkUsername: string | null;
  /** The raw `?username=` value. */
  requestedUsername: string | undefined;
}) {
  return {
    initialUserId: ownViewer?.sleeperUserId ?? null,
    myTeamHref: leagueSectionHref(
      sleeperLeagueId,
      defaultSectionFor("team"),
      ownViewer ? null : linkUsername,
    ),
    roomUsername: ownViewer ? ownViewer.username : requestedUsername,
  };
}
