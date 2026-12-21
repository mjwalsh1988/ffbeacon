/**
 * Where a league is in its year, in the words the cockpit home puts on each
 * league row (CK-T133). Pure: it reads only the Sleeper league object the
 * league lookup already returned, so it costs no request and no read.
 *
 * - drafting: "Drafting now"
 * - pre_draft: "Draft not started"
 * - in_season or post_season, with a week: "Week {n}"
 * - complete: "Season complete"
 * - anything else, or a season in play with no usable week: null, and the row
 *   keeps the status tag it has always had.
 *
 * The week is Sleeper's own `settings.leg`. It is used only as a whole number
 * of 1 or more, so a row never reads "Week 0" or a fraction.
 */
export function leaguePhaseLabel(league: {
  status: string;
  settings?: Record<string, number>;
}): string | null {
  switch (league.status) {
    case "drafting":
      return "Drafting now";
    case "pre_draft":
      return "Draft not started";
    case "complete":
      return "Season complete";
    case "in_season":
    case "post_season": {
      const week = league.settings?.leg;
      return typeof week === "number" && Number.isInteger(week) && week >= 1
        ? `Week ${week}`
        : null;
    }
    default:
      return null;
  }
}

/**
 * Whether a league is in its playoffs, for the "Playoffs" flag beside the week
 * label. Sleeper status "post_season" is the playoffs. Sleeper also keeps a
 * league "in_season" through them, so an "in_season" league counts once its
 * week (`settings.leg`) has reached `settings.playoff_week_start`. A start of 0
 * or a missing start means playoffs off or unknown, and a complete, drafting or
 * pre-draft league is never flagged. Reads only the league object.
 */
export function leagueInPlayoffs(league: {
  status: string;
  settings?: Record<string, number>;
}): boolean {
  if (league.status === "post_season") return true;
  if (league.status !== "in_season") return false;
  const start = league.settings?.playoff_week_start;
  const week = league.settings?.leg;
  return (
    typeof start === "number" &&
    Number.isInteger(start) &&
    start >= 1 &&
    typeof week === "number" &&
    Number.isInteger(week) &&
    week >= start
  );
}

/** The leagues in their playoffs, keyed by Sleeper league id. */
export function leaguePlayoffFlags(
  leagues: ReadonlyArray<{
    league_id: string;
    status: string;
    settings?: Record<string, number>;
  }>,
): Record<string, boolean> {
  const flags: Record<string, boolean> = {};
  for (const league of leagues) {
    if (leagueInPlayoffs(league)) flags[league.league_id] = true;
  }
  return flags;
}

/**
 * The phase label for each league, keyed by Sleeper league id: the shape the
 * league table's `phaseLabels` prop takes. A league with no label is left out,
 * so its row keeps today's status tag.
 */
export function leaguePhaseLabels(
  leagues: ReadonlyArray<{
    league_id: string;
    status: string;
    settings?: Record<string, number>;
  }>,
): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const league of leagues) {
    const label = leaguePhaseLabel(league);
    if (label) labels[league.league_id] = label;
  }
  return labels;
}
