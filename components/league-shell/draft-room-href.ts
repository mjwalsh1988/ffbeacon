import { leagueSectionHref } from "@/lib/league-links";
import { loadSiteLayout } from "@/lib/site-layout/settings";
import { hasUsableDraftId, type DraftJobLeague } from "./draft-job";
import { readDraftJobState } from "./read-draft-job";

/**
 * The address of a league's Draft page for the pre-draft notice (CK-T307), or
 * null when the league has no Draft job or no usable draft id. A failed read is null: the notice
 * loses its link, never the page.
 */
export async function readDraftRoomHref(
  sleeperLeagueId: string,
  league: DraftJobLeague | undefined,
  linkUsername: string | null,
): Promise<string | null> {
  if (!hasUsableDraftId(league)) return null;
  try {
    const { cockpit } = await loadSiteLayout();
    if ((await readDraftJobState(cockpit, league)) !== "job") return null;
    return leagueSectionHref(sleeperLeagueId, "draft", linkUsername);
  } catch {
    return null;
  }
}
