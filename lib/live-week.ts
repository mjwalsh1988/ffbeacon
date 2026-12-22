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

const CALENDAR_TTL_MS = 60_000;
const MAX_CALENDARS = 4;

type Calendar = { read: Promise<ReadonlyMap<number, string>>; expiresAt: number };

/**
 * The calendar by database and season, held in process because callers ask in
 * loops (one per league priced). One answer serves every client of a database,
 * session or admin: nfl_game_odds is public read (migration 0238).
 */
const calendars = new Map<string, Calendar>();

/** Test seam: forget every held calendar. */
export function resetLiveWeekCalendar(): void {
  calendars.clear();
}

/**
 * An empty answer is what a failed read looks like, so it is shared with the
 * callers already waiting on it and then dropped, never held.
 */
function heldKickoffs(
  supabase: SupabaseClient<Database>,
  season: number,
): Promise<ReadonlyMap<number, string>> {
  // A client that names no database (a stand-in) has nothing to share.
  const { supabaseUrl } = supabase as unknown as { supabaseUrl?: string };
  if (!supabaseUrl) return loadLastKickoffByWeek(supabase, season);
  const key = `${supabaseUrl} ${season}`;
  const held = calendars.get(key);
  if (held && Date.now() < held.expiresAt) return held.read;
  calendars.delete(key);
  if (calendars.size >= MAX_CALENDARS) calendars.delete(calendars.keys().next().value!);

  const read = loadLastKickoffByWeek(supabase, season);
  // The expiry also covers a read that never settles.
  const entry: Calendar = { read, expiresAt: Date.now() + CALENDAR_TTL_MS };
  calendars.set(key, entry);
  const drop = () => {
    if (calendars.get(key) === entry) calendars.delete(key);
  };
  read.then((kickoffs) => {
    if (kickoffs.size === 0) drop();
  }, drop);
  return read;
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
    await heldKickoffs(supabase, season),
    Date.now(),
  );
  if (calendarWeek !== null) return calendarWeek;
  const state = await getNflState();
  if (!state) return null;
  return resolveCurrentWeek(state, season, playoffWeekStart);
}
