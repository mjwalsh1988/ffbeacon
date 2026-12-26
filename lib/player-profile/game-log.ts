/**
 * Building the weekly game log, in one place.
 *
 * WHY THIS IS SHARED. The log renders on two tabs now: the Statistics tab,
 * where it sits under the accuracy charts with a season picker, and the
 * Overview tab, where it is the current season alone under the depth chart.
 * Those are different surfaces with different framing and the SAME rows, and
 * two copies of "which weeks exist and what is in them" would drift the first
 * time one of them was touched.
 *
 * WHAT IT DECIDES. Three kinds of week, and the distinction is the point:
 *
 *   PLAYED    a stat line exists. Real numbers, or "Did not play" when the
 *             line is for a game he missed.
 *   BYE       the team has no game that week. Rendered as a real, dimmed row
 *             saying BYE WEEK, not omitted. An absent row reads as missing
 *             data, and a reader cannot tell it from a week we failed to sync.
 *   NO LINE   a game with no stat line. Opponent plus dashes, and a marker
 *             when it is being played today.
 *
 * THE OPPONENT COMES FROM THE TEAM'S SCHEDULE, for every week the team has a
 * game, whether or not he plays. A BYE IS ONLY CLAIMED from weeks the odds
 * feed actually holds, so a week the feed has not reached yields no bye rather
 * than a confident wrong one.
 *
 * Pure. Every caller passes the data it already loaded.
 */

import {
  activePointsFromStatRow,
  pointsFromProjectedSet,
  type ProjectedPointsSet,
  type ScoringKey,
  type WeeklyStatRow,
} from "@/lib/player-profile";
import { byeWeeksFor, kickoffKey, type SeasonSchedule } from "@/lib/season-schedule";
import { isGameOver } from "@/lib/game-day";
import { storedTeams, teamForWeek, type TeamContext } from "@/lib/player-profile/team-weeks";
import type {
  PendingWeekRow,
  WeeklyGameRow,
} from "@/components/player-profile/stat-shaping";

/** One projected week, as the weekly projections loader returns it. */
export type ProjectionWeek = {
  week: number;
  opponent: string | null;
  team: string | null;
};

/** Turn a stored stat row into the shape the table renders. */
export function toGameRow(
  r: WeeklyStatRow,
  projMap: Map<string, ProjectedPointsSet>,
  scoringKey: ScoringKey,
  tePremiumBonus: number,
): WeeklyGameRow {
  const projected = projMap.get(`${r.season}-${r.week}`);
  return {
    season: r.season,
    week: r.week,
    opponent: r.opponent,
    team: r.team ?? null,
    snap_pct: r.snap_pct,
    gp: r.gp,
    pass_cmp: r.pass_cmp ?? 0,
    pass_att: r.pass_att ?? 0,
    pass_yd: r.pass_yd ?? 0,
    pass_td: r.pass_td ?? 0,
    pass_int: r.pass_int ?? 0,
    rush_att: r.rush_att ?? 0,
    rush_yd: r.rush_yd ?? 0,
    rush_td: r.rush_td ?? 0,
    rec: r.rec ?? 0,
    rec_tgt: r.rec_tgt ?? 0,
    rec_yd: r.rec_yd ?? 0,
    rec_td: r.rec_td ?? 0,
    pts_ppr: r.pts_ppr ?? 0,
    pts_active: activePointsFromStatRow(r, r.rec, scoringKey, tePremiumBonus),
    proj_active: pointsFromProjectedSet(projected, scoringKey, tePremiumBonus),
    proj_line: projected?.line ?? null,
  };
}

/**
 * The weeks whose game for his team is over.
 */
export function finishedGameWeeks(
  rows: readonly Pick<ProjectionWeek, "week" | "team">[],
  schedule: SeasonSchedule,
  nowMs: number,
): Set<number> {
  const weeks = new Set<number>();
  for (const r of rows) {
    const kickoff = schedule.kickoffs[kickoffKey(r.week, r.team) ?? ""];
    if (isGameOver(kickoff, nowMs)) weeks.add(r.week);
  }
  return weeks;
}

/** Who the team plays that week, or null when the schedule cannot say. */
export function scheduledOpponent(
  schedule: SeasonSchedule,
  week: number,
  team: string | null | undefined,
): string | null {
  return schedule.opponents?.[kickoffKey(week, team) ?? ""] ?? null;
}

/**
 * Every week of one season that is not already a played row.
 *
 * Each week the schedule holds, plus each projected week. The opponent is the
 * schedule's, for the team he was on that week, so a player who is ruled out
 * still shows who his team plays. A week is a bye only when that team has no
 * game in it. A free agent is given no game after his last stat row.
 */
export function buildPendingWeeks(params: {
  /** This season's stat rows. Those weeks are not repeated. */
  statRows: readonly { week: number; team?: string | null }[];
  /** His projection rows for the season. */
  projectionWeeks: readonly ProjectionWeek[];
  schedule: SeasonSchedule;
  /** His team today. Null for a free agent, and for a finished season. */
  currentTeam: string | null;
  /** It is the current season and he has no team today. */
  freeAgent?: boolean;
  nowMs?: number;
}): PendingWeekRow[] {
  const { statRows, projectionWeeks, schedule, currentTeam, freeAgent = false } = params;
  const nowMs = params.nowMs ?? Date.now();

  const played = new Set(statRows.map((r) => r.week));
  const projected = new Map(projectionWeeks.map((r) => [r.week, r]));
  const context: TeamContext = {
    currentTeam,
    hasBye: (team, week) => byeWeeksFor(schedule, team).has(week),
  };
  const stored = storedTeams(projectionWeeks, statRows, context);
  const lastStatWeek = Math.max(0, ...played);
  /** His old team's game is over, or with no game of its own, the whole week. */
  const isOver = (week: number, team: string | null) => {
    const own = schedule.kickoffs[kickoffKey(week, team) ?? ""];
    if (own) return isGameOver(own, nowMs);
    const all = Object.entries(schedule.kickoffs).filter(([key]) => key.startsWith(`${week}|`));
    return all.length > 0 && all.every(([, kickoff]) => isGameOver(kickoff, nowMs));
  };

  const rows: PendingWeekRow[] = [];
  for (const week of new Set([...schedule.weeksCovered, ...projected.keys()])) {
    if (played.has(week)) continue;
    const team = teamForWeek(week, stored, context);
    if (freeAgent && week > lastStatWeek && !isOver(week, team)) {
      // With no schedule a finished week cannot be told from one to come.
      const noTeam = !schedule.failed;
      rows.push({ week, opponent: null, team: null, kickoffAt: null, isBye: false, noTeam });
      continue;
    }
    // A projection row naming another team is stale and says nothing here.
    const row = projected.get(week);
    const projection = row?.team && row.team !== team ? undefined : row;
    const scheduled = scheduledOpponent(schedule, week, team);
    const isBye =
      !scheduled && !projection?.opponent && byeWeeksFor(schedule, team).has(week);
    rows.push({
      week,
      opponent: isBye ? null : (scheduled ?? projection?.opponent ?? null),
      team,
      kickoffAt: isBye ? null : (schedule.kickoffs[kickoffKey(week, team) ?? ""] ?? null),
      isBye,
    });
  }

  return rows.sort((a, b) => a.week - b.week);
}
