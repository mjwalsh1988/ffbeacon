import { REGULAR_SEASON_WEEKS } from "@/lib/nfl-week";

/**
 * Where a league is in its year, in the words the cockpit home puts on each
 * league row (CK-T133). Pure: it reads the Sleeper league object the league
 * lookup already returned and the live week the caller worked out, so it costs
 * no request and no read.
 *
 * - drafting: "Drafting now"
 * - pre_draft: "Draft not started"
 * - in_season or post_season, with a week: "Week {n}"
 * - complete: "Season complete"
 * - anything else, or a season in play with no usable week: null, and the row
 *   keeps the status tag it has always had.
 *
 * THE WEEK. `liveWeek` is the kickoff calendar's week (lib/nfl-week.ts), so
 * every league reads the same number. A league's own `settings.leg` moves up
 * to a day or two late, so it is the fallback only, for when the calendar
 * cannot answer. A league with no usable leg (a whole number of 1 or more) has
 * no week at all, and a week past the regular season is not named.
 */
export function leaguePhaseLabel(
  league: { status: string; settings?: Record<string, number> },
  liveWeek: number | null,
): string | null {
  switch (league.status) {
    case "drafting":
      return "Drafting now";
    case "pre_draft":
      return "Draft not started";
    case "complete":
      return "Season complete";
    case "in_season":
    case "post_season": {
      const week = seasonWeek(league.settings, liveWeek);
      return week === null || week > REGULAR_SEASON_WEEKS ? null : `Week ${week}`;
    }
    default:
      return null;
  }
}

/**
 * The week a season in play is on, or null when the league has none. It can run
 * past the regular season, which the label does not name.
 */
function seasonWeek(
  settings: Record<string, number> | undefined,
  liveWeek: number | null,
): number | null {
  const leg = settings?.leg;
  if (typeof leg !== "number" || !Number.isInteger(leg) || leg < 1) return null;
  return liveWeek ?? leg;
}

/**
 * Whether a league is in its playoffs, for the "Playoffs" flag beside the week
 * label. Sleeper status "post_season" is the playoffs. Sleeper also keeps a
 * league "in_season" through them, so an "in_season" league counts once its
 * week has reached `settings.playoff_week_start`. That includes a week past the
 * regular season, which the label does not name. A start of 0 or a missing start means playoffs
 * off or unknown, and a complete, drafting or pre-draft league is never
 * flagged.
 */
export function leagueInPlayoffs(
  league: { status: string; settings?: Record<string, number> },
  liveWeek: number | null,
): boolean {
  if (league.status === "post_season") return true;
  if (league.status !== "in_season") return false;
  const start = league.settings?.playoff_week_start;
  const week = seasonWeek(league.settings, liveWeek);
  return (
    typeof start === "number" &&
    Number.isInteger(start) &&
    start >= 1 &&
    week !== null &&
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
  liveWeek: number | null,
): Record<string, boolean> {
  const flags: Record<string, boolean> = {};
  for (const league of leagues) {
    if (leagueInPlayoffs(league, liveWeek)) flags[league.league_id] = true;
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
  liveWeek: number | null,
): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const league of leagues) {
    const label = leaguePhaseLabel(league, liveWeek);
    if (label) labels[league.league_id] = label;
  }
  return labels;
}
