/**
 * Whether a league has the Draft job (cockpit spec, CK-T306, as changed by the
 * owner on 2026-12-22: the draft room link always shows).
 *
 *   "job"   Draft is a job of its own, beside This week and the others
 *   "none"  no link anywhere
 *
 * It is "job" for every league, all year, while both switches are on
 * (cockpit.draftTab and On The Clock's own feature switch). The Draft page
 * says in words what it has: a waiting draft, the results of a finished one,
 * or no draft on record.
 *
 * Pure: no React, no reads. The read is in ./read-draft-job.ts.
 */

export type DraftJobState = "job" | "none";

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

/** The same test lib/on-the-clock/league-card.ts uses to build the room's card. */
export function hasUsableDraftId(league: DraftJobLeague | null | undefined): boolean {
  return typeof league?.draft_id === "string" && league.draft_id.length > 0;
}

export function draftJobState(switches: DraftJobSwitches): DraftJobState {
  return switches.draftTab && switches.onTheClock ? "job" : "none";
}
