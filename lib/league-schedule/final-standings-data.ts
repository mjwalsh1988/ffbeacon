import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { loadLeague, loadRosters, type RosterRow } from "@/lib/power-pulse/load";
import { resolveScheduleWeek } from "./data";
import { buildFinalStandings, type FinalStandings } from "./final-standings";
import { playoffsHaveBegun } from "./playoffs-begun";

/**
 * The finishing places of one league, worked out on demand and cached nowhere.
 *
 * Call it AFTER pulseLeagueDerived, which captures the brackets. A failed read
 * throws. `started` is for a page that already knows the week in play, and
 * `loaded` for one that already reads the rosters.
 */
export async function loadFinalStandingsData(
  admin: SupabaseClient<Database>,
  leagueRowId: string,
  started?: boolean,
  loaded?: Promise<RosterRow[]>,
): Promise<FinalStandings> {
  const [league, rosters] = await Promise.all([
    loadLeague(admin, leagueRowId),
    loaded ?? loadRosters(admin, leagueRowId),
  ]);
  if (!league) return { state: "hidden", notes: [], rows: [] };

  const winners = league.winnersBracket ?? null;
  const losers = league.losersBracket ?? null;
  const hasPlayoffs = league.hasPlayoffs !== false;
  let begun =
    started ??
    playoffsHaveBegun({
      status: league.status,
      currentWeek: null,
      playoffWeekStart: league.playoffWeekStart,
    });
  if (started === undefined && !begun && hasPlayoffs && !league.chopped) {
    const week = await resolveScheduleWeek(league.season, league.playoffWeekStart);
    // With no NFL week to read, a stored result is the proof the playoffs began.
    begun = playoffsHaveBegun({
      status: league.status,
      currentWeek: week,
      playoffWeekStart: league.playoffWeekStart,
      hasPlayoffResult:
        week === null && [...(winners ?? []), ...(losers ?? [])].some((g) => g.w !== null),
    });
  }

  return buildFinalStandings({
    teams: rosters.map((r) => ({
      id: r.sleeperRosterId,
      name: r.teamName,
      handle: r.ownerHandle,
      avatar: r.ownerAvatarId,
      record: { wins: r.wins, losses: r.losses, ties: r.ties },
      pointsFor: r.pointsFor,
    })),
    winnersBracket: winners,
    losersBracket: losers,
    playoffType: league.playoffType ?? 0,
    hasPlayoffs,
    chopped: league.chopped,
    status: league.status,
    started: begun,
  });
}
