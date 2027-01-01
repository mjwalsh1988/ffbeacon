import { isChoppedLeague } from "@/lib/chopped/league";
import { resolveLiveWeek } from "@/lib/live-week";
import { loadLeague } from "@/lib/power-pulse/load";
import { hasPlayoffBracket, playoffsHaveBegun } from "@/lib/league-schedule/playoffs-begun";
import { createAdminClient } from "@/lib/supabase/server";

/** The stored league facts the "Playoff Brackets" entry is decided on. Only a
 *  league with a playoff start week has them. */
export type BracketLeague = {
  leagueRowId: string | null;
  season: number;
  status: string | null;
  playoffWeekStart: number;
  /** The stored Sleeper league settings. */
  settings: Record<string, unknown>;
};

/** Sleeper's settings.type for a chopped league. */
const CHOPPED_TYPE = 3;

/**
 * Whether the league's navigation carries "Playoff Brackets". Null when it
 * could not be worked out, which shows no entry.
 *
 * A finished league costs no read. Otherwise the week comes from the stored
 * kickoff calendar (lib/live-week.ts), and the rosters are read only for a
 * chopped-type league whose elimination switch is off.
 */
export async function readPlayoffBracket(
  league: BracketLeague | undefined,
): Promise<boolean | null> {
  if (!league) return false;
  const { status, playoffWeekStart, settings, leagueRowId, season } = league;
  if (!hasPlayoffBracket(true, isChoppedLeague(settings))) return false;
  try {
    if (Number(settings.type) === CHOPPED_TYPE) {
      if (leagueRowId === null) return null;
      const stored = await loadLeague(createAdminClient(), leagueRowId);
      if (!stored) return null;
      if (stored.chopped) return false;
    }
    if (playoffsHaveBegun({ status, currentWeek: null, playoffWeekStart })) return true;
    const currentWeek = await resolveLiveWeek(createAdminClient(), season, playoffWeekStart);
    if (currentWeek === null) return null;
    return playoffsHaveBegun({ status, currentWeek, playoffWeekStart });
  } catch {
    return null;
  }
}
