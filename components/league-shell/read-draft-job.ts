import { readOnTheClockSettings } from "@/lib/on-the-clock/settings";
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
 * readOnTheClockSettings holds in memory for 60 seconds per server instance.
 * It is asked for only when both cockpit switches are on, so with either switch
 * off a league page costs what it always did.
 *
 * The answer does not depend on the league. A failed read keeps the link: the
 * Draft page says for itself what it could not load.
 */
export async function readDraftJobState(
  cockpit: { leagueJobs?: boolean; draftTab?: boolean },
  // Callers pass the stored league facts; the rule no longer reads them.
  _league?: DraftJobLeague | null,
): Promise<DraftJobState> {
  void _league;
  if (cockpit.leagueJobs !== true || cockpit.draftTab !== true) return "none";
  try {
    const read = await readOnTheClockSettings(createAdminClient());
    if (!read.ok) return "job";
    return draftJobState({ draftTab: true, onTheClock: read.settings.feature.enabled });
  } catch {
    return "job";
  }
}

/**
 * The leagues of a list that are waiting to draft or drafting and have the Draft
 * job (spec D4). The settings are read once for the whole list, and not at all
 * with a cockpit switch off or with no such league.
 */
export async function readDraftJobLeagueIds(
  cockpit: { leagueJobs?: boolean; draftTab?: boolean },
  leagues: readonly (DraftJobLeague & { league_id: string })[],
): Promise<string[]> {
  const waiting = leagues.filter(
    (league) =>
      (league.status === "pre_draft" || league.status === "drafting") &&
      hasUsableDraftId(league),
  );
  if (waiting.length === 0) return [];
  if ((await readDraftJobState(cockpit)) !== "job") return [];
  return waiting.map((league) => league.league_id);
}
