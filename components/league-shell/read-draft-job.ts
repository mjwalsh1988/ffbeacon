import { loadOnTheClockSettings } from "@/lib/on-the-clock/settings";
import { createAdminClient } from "@/lib/supabase/server";
import {
  draftJobState,
  hasUsableDraftId,
  type DraftJobLeague,
  type DraftJobState,
} from "./draft-job";

/**
 * The server read behind draftJobState (CK-T306).
 *
 * The only read is On The Clock's settings, one row by primary key, which
 * loadOnTheClockSettings holds in memory for 60 seconds per server instance.
 * It is asked for only when both cockpit switches are on and the league has a
 * draft, so with either switch off a league page costs what it always did.
 *
 * A failed read is "none": the menu loses the Draft link, never the page.
 */
export async function readDraftJobState(
  cockpit: { leagueJobs?: boolean; draftTab?: boolean },
  league: DraftJobLeague | null | undefined,
): Promise<DraftJobState> {
  if (cockpit.leagueJobs !== true || cockpit.draftTab !== true) return "none";
  if (!hasUsableDraftId(league)) return "none";
  try {
    const settings = await loadOnTheClockSettings(createAdminClient());
    return draftJobState(league, { draftTab: true, onTheClock: settings.feature.enabled });
  } catch {
    return "none";
  }
}
