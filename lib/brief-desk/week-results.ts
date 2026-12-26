/**
 * Final scores for the edition's week, for the bundle's teams[].week_result.
 *
 * No table stores game scores, but every team-defense line Sleeper publishes
 * (player_stats rows for the DEF "player", raw object in metadata) carries
 * pts_allow, and the score follows from the two lines of one game:
 *
 *   a team's points = the opponent defense's pts_allow
 *                   + 6 for each defensive touchdown it scored (def_td)
 *                   + 2 for each safety it scored
 *
 * pts_allow alone is not the score: Sleeper leaves out the points a defense
 * gave up on its own offense's turnovers returned for a score, so Carolina's
 * 34 to 3 win in week 2 of 2026 shows Atlanta's defense allowing 28, and the
 * pick-six makes up the rest.
 *
 * A SPECIAL-TEAMS touchdown is different and is NOT added: Sleeper already
 * charges a punt or kick return score to the other side's pts_allow. Adding
 * def_st_td as well turned Minnesota's 23 to 16 win in Tampa in week 3 of 2026
 * (Myles Price's 86-yard punt return) into 29 to 16. With this rule all 96
 * team scores of weeks 1 to 3 of 2026 match ESPN's finals, including the week
 * 2 safety (Las Vegas) and the week 3 interception returns (Washington and
 * Denver).
 *
 * A game with only one line, or with a line that has neither pts_allow nor
 * the shutout flag, is left out rather than guessed, and the desk is told to confirm scores against a page it
 * fetches either way.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { statWeeks } from "@/lib/nfl-playoff-weeks";
import type { BundleWeekResult } from "./types";

export interface DefenseLine {
  team: string;
  opponent: string | null;
  game_date: string | null;
  stats: Record<string, unknown>;
}

function stat(stats: Record<string, unknown>, key: string): number {
  const n = Number(stats[key] ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Points a team scored beyond what the opponent's defense is charged with:
 * its own defensive touchdowns and safeties. Special-teams touchdowns are
 * already in the opponent's pts_allow (see the header).
 */
function returnPoints(stats: Record<string, unknown>): number {
  return 6 * stat(stats, "def_td") + 2 * stat(stats, "safe");
}

/**
 * The feed leaves pts_allow out of a shutout and sends pts_allow_0 instead.
 * With neither figure the line says nothing, whatever it says about games.
 */
function hasPointsAllowed(stats: Record<string, unknown>): boolean {
  return stats.pts_allow !== undefined || stat(stats, "pts_allow_0") > 0;
}

/** Every team's result that both defense lines support, keyed by abbreviation. */
export function deriveWeekResults(lines: DefenseLine[]): Map<string, BundleWeekResult> {
  const byTeam = new Map(lines.map((l) => [l.team.toUpperCase(), l]));
  const out = new Map<string, BundleWeekResult>();
  for (const line of lines) {
    const team = line.team.toUpperCase();
    const opponent = line.opponent?.toUpperCase() ?? null;
    if (!opponent) continue;
    const other = byTeam.get(opponent);
    if (!other || other.opponent?.toUpperCase() !== team) continue;
    if (!hasPointsAllowed(line.stats) || !hasPointsAllowed(other.stats)) continue;
    const pointsFor = stat(other.stats, "pts_allow") + returnPoints(line.stats);
    const pointsAgainst = stat(line.stats, "pts_allow") + returnPoints(other.stats);
    out.set(team, {
      opponent,
      points_for: pointsFor,
      points_against: pointsAgainst,
      outcome: pointsFor > pointsAgainst ? "W" : pointsFor < pointsAgainst ? "L" : "T",
      game_date: line.game_date,
    });
  }
  return out;
}

/** The week's defense lines from player_stats. Thirty-two rows at most. */
export async function loadWeekResults(
  admin: SupabaseClient<Database>,
  season: number,
  seasonType: string,
  week: number,
): Promise<Map<string, BundleWeekResult>> {
  const { data: defenses, error: defenseError } = await admin.from("players").select("id, team").eq("position", "DEF");
  if (defenseError) throw new Error(`brief desk week results: defenses read failed: ${defenseError.message}`);
  const teamById = new Map((defenses ?? []).filter((d) => d.team).map((d) => [d.id, d.team as string]));
  if (teamById.size === 0) return new Map();
  const { data: rows, error: rowsError } = await admin
    .from("player_stats")
    .select("player_id, opponent, metadata")
    .eq("season", season)
    .eq("season_type", seasonType)
    .in("week", statWeeks(seasonType, week))
    .in("player_id", [...teamById.keys()]);
  if (rowsError) throw new Error(`brief desk week results: stats read failed: ${rowsError.message}`);
  const lines: DefenseLine[] = [];
  for (const r of rows ?? []) {
    const team = teamById.get(r.player_id);
    const meta = (r.metadata ?? {}) as { stats?: Record<string, unknown>; date?: string };
    if (!team || !meta.stats) continue;
    lines.push({ team, opponent: r.opponent, game_date: typeof meta.date === "string" ? meta.date : null, stats: meta.stats });
  }
  return deriveWeekResults(lines);
}
