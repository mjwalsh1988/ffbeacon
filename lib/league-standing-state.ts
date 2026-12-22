/**
 * What a league row says about the reader's team when there is no Power Pulse
 * tag to show. A league with no tag is not the same as a league we never
 * synced: a finished season and a chopped team have nothing left to project.
 *
 * Pure: no React, no reads, no clock. All the words live here.
 */

export type LeagueStandingState =
  | { kind: "unavailable" }
  | { kind: "chopped"; week: number }
  | { kind: "not-synced" }
  | { kind: "no-team" }
  | { kind: "last-standing" }
  | { kind: "season-over" }
  | { kind: "waiting-draft" }
  | { kind: "no-projection" }
  /** In season with rosters stored and no projection run. Only shownStandingState
   * makes this one, because it takes the live league status. */
  | { kind: "not-calculated" };

export type StandingStateInput = {
  /** The standings read threw, so nothing is known about this league. */
  readFailed?: boolean;
  /** The week the reader's team was chopped, or null. Wins over a tag. */
  choppedOutWeek: number | null;
  /** A stored league row with a last_pulsed_at. */
  synced: boolean;
  /** The reader owns or co-owns a stored roster in it. */
  hasRoster: boolean;
  /** The stored Sleeper league status. */
  leagueStatus: string | null;
  /** A finished chopped league where the reader's is the one team left. */
  soleSurvivor: boolean;
};

/** First match wins. Callers use the answer only when there is no tag. */
export function resolveStandingState(input: StandingStateInput): LeagueStandingState {
  if (input.readFailed) return { kind: "unavailable" };
  if (input.choppedOutWeek !== null) return { kind: "chopped", week: input.choppedOutWeek };
  if (!input.synced) return { kind: "not-synced" };
  if (!input.hasRoster) return { kind: "no-team" };
  if (input.leagueStatus === "complete") {
    return { kind: input.soleSurvivor ? "last-standing" : "season-over" };
  }
  if (input.leagueStatus === "pre_draft" || input.leagueStatus === "drafting") {
    return { kind: "waiting-draft" };
  }
  return { kind: "no-projection" };
}

/**
 * The state a surface shows in place of a tag, or null when it shows the tag or
 * the "Not yet synced" card with its Sync button.
 *
 * `liveStatus` is the status on the Sleeper league the page just read. The
 * stored one is as old as the last sync, so a state that no longer fits the
 * live status is moved on.
 */
export function shownStandingState(
  summary: { status: unknown; state?: LeagueStandingState | null } | null | undefined,
  readFailed: boolean,
  liveStatus: string,
): LeagueStandingState | null {
  if (!summary) return readFailed ? { kind: "unavailable" } : null;
  const state = summary.status ? null : (summary.state ?? null);
  if (!state || state.kind === "not-synced") return null;
  if (state.kind === "waiting-draft" || state.kind === "no-projection") {
    if (liveStatus === "complete") return { kind: "season-over" };
    // A core sync stores the rosters without running Power Pulse, so a season
    // in play with nothing to show has most likely never been calculated.
    if (liveStatus === "in_season" || liveStatus === "post_season") {
      return { kind: "not-calculated" };
    }
    if (state.kind === "waiting-draft" && liveStatus !== "pre_draft" && liveStatus !== "drafting") {
      return { kind: "no-projection" };
    }
  }
  return state;
}

/** Whether a sync can change what this state says, so the Sync button stays. */
export function standingStateOffersSync(state: LeagueStandingState): boolean {
  return state.kind === "not-calculated" || state.kind === "no-team";
}

export function standingStateLabel(state: LeagueStandingState): string {
  switch (state.kind) {
    case "unavailable":
      return "Standing unavailable";
    case "chopped":
      return `Chopped in week ${state.week}`;
    case "not-synced":
      return "Not yet synced";
    case "no-team":
      return "No team in this league";
    case "last-standing":
      return "Last team standing";
    case "season-over":
      return "Season over";
    case "waiting-draft":
      return "Waiting on the draft";
    case "no-projection":
      return "No projection yet";
    case "not-calculated":
      return "Not calculated yet";
  }
}

export function standingStateReason(state: LeagueStandingState): string {
  switch (state.kind) {
    case "unavailable":
      return "We could not read your standing just now. Reload the page in a minute.";
    case "chopped":
      return `Your team was chopped in week ${state.week}, so there is nothing left to project.`;
    case "not-synced":
      return "We have never loaded this league, so there is nothing to compare your roster against yet.";
    case "no-team":
      return "Our copy of this league has no team of yours. Sync it if you joined after our last update.";
    case "last-standing":
      return "Every other team has been chopped.";
    case "season-over":
      return "The season is over, so there are no games left to project.";
    case "waiting-draft":
      return "Power Pulse projects this team once the draft is done.";
    case "no-projection":
      return "This league is synced, but there is nothing to project yet, usually because the schedule is not out.";
    case "not-calculated":
      return "We have this league's rosters but have not run its projection yet. Sync it to calculate.";
  }
}
