/**
 * The week a reader is shown, and the week the figures beside it are computed
 * for. The stored kickoff calendar decides (lib/nfl-week.ts), because Sleeper's
 * own week moves a day or two after Monday night. Sleeper's state is the
 * fallback for a season the calendar does not hold.
 *
 * Kept out of lib/nfl-week.ts so that module stays free of Sleeper. The syncs
 * that write league data stay on Sleeper's week and do not use this.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { resolveCurrentWeek } from "@/lib/league-matchups";
import { liveWeekFromKickoffs, loadLastKickoffByWeek } from "@/lib/nfl-week";
import { getNflState } from "@/lib/sleeper";

/** For a caller whose result cannot carry "the week is unknown". */
export class WeekUnknownError extends Error {
  constructor() {
    super("We could not work out the current week. Try again shortly.");
    this.name = "WeekUnknownError";
  }
}

/**
 * NULL WHEN BOTH FAILED. A failed request is not week 1; the caller says so in
 * words or shows what is stored.
 */
export async function resolveLiveWeek(
  supabase: SupabaseClient<Database>,
  season: number,
  playoffWeekStart: number,
): Promise<number | null> {
  const calendarWeek = liveWeekFromKickoffs(
    await loadLastKickoffByWeek(supabase, season),
    Date.now(),
  );
  if (calendarWeek !== null) return calendarWeek;
  const state = await getNflState();
  if (!state) return null;
  return resolveCurrentWeek(state, season, playoffWeekStart);
}
