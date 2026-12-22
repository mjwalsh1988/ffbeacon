/**
 * Where a league's Draft page is linked from (cockpit spec, CK-T306).
 *
 *   "job"     Draft is a job of its own, beside This week and the others
 *   "recap"   the draft is behind the league: "Draft recap" is the last section
 *             of the League job
 *   "none"    no link anywhere
 *
 * "none" when either switch is off (cockpit.draftTab, On The Clock's own
 * feature switch) or the league has no usable draft_id. "job" while the league
 * is waiting to draft or drafting, and after that until a week is played.
 *
 * "NO WEEK HAS BEEN PLAYED" means Sleeper has scored no week:
 * settings.last_scored_leg is not a whole number of 1 or more, and the status
 * is neither post_season nor complete. settings.leg is not used. It is
 * Sleeper's CURRENT week, and it already reads 1 for a league that has not
 * drafted, and 2 or 3 for one that drafts late, so it says nothing about
 * whether this league has played. (defaultJobFor in ./jobs.ts asks the other
 * question, whether there is a week to set a lineup for, and does use leg.)
 *
 * Pure: no React, no reads. The read is in ./read-draft-job.ts.
 */

export type DraftJobState = "job" | "recap" | "none";

/** The section's name once the draft is behind the league. */
export const DRAFT_RECAP_LABEL = "Draft recap";

/** The stored Sleeper league facts the rule reads. */
export type DraftJobLeague = {
  status?: string | null;
  draft_id?: unknown;
  settings?: { last_scored_leg?: unknown } | null;
};

export type DraftJobSwitches = {
  /** layout.cockpit.draftTab. */
  draftTab: boolean;
  /** On The Clock's feature.enabled. */
  onTheClock: boolean;
};

function weekPlayed(league: DraftJobLeague): boolean {
  if (league.status === "post_season" || league.status === "complete") return true;
  const scored = league.settings?.last_scored_leg;
  return typeof scored === "number" && Number.isInteger(scored) && scored >= 1;
}

/** The same test lib/on-the-clock/league-card.ts uses to build the room's card. */
export function hasUsableDraftId(league: DraftJobLeague | null | undefined): boolean {
  return typeof league?.draft_id === "string" && league.draft_id.length > 0;
}

export function draftJobState(
  league: DraftJobLeague | null | undefined,
  switches: DraftJobSwitches,
): DraftJobState {
  if (!switches.draftTab || !switches.onTheClock) return "none";
  if (!league || !hasUsableDraftId(league)) return "none";
  if (league.status === "pre_draft" || league.status === "drafting") return "job";
  return weekPlayed(league) ? "recap" : "job";
}
