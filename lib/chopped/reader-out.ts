import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { resolveLiveWeek } from "@/lib/live-week";
import { loadLeague, loadRosters } from "@/lib/power-pulse/load";
import { choppedOutWeek, isOutForWeek } from "./team-state";

/**
 * The team behind one roster when it is chopped out as of the live week, or
 * null when it is still in (or the league does not chop). With no week to
 * compare against, a recorded elimination is taken as out.
 */
export async function loadChoppedOutTeam(
  admin: SupabaseClient<Database>,
  leagueRowId: string,
  sleeperRosterId: number,
): Promise<{ week: number; teamName: string } | null> {
  const league = await loadLeague(admin, leagueRowId);
  if (!league?.chopped) return null;
  const roster = (await loadRosters(admin, leagueRowId)).find(
    (r) => r.sleeperRosterId === sleeperRosterId,
  );
  const outWeek = choppedOutWeek(league.chopped, roster?.eliminatedWeek);
  if (!roster || outWeek === null) return null;
  const liveWeek = await resolveLiveWeek(admin, league.season, league.playoffWeekStart);
  if (liveWeek !== null && !isOutForWeek(outWeek, liveWeek)) return null;
  return { week: outWeek, teamName: roster.teamName };
}
