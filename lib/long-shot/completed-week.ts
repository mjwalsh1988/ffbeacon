/**
 * The most recent COMPLETED regular-season week of a season (plan 7.2).
 *
 * A week counts as complete when its player_stats row count is at least 60
 * percent of the week before it, or, for week 1, at least 1,500 rows. A week
 * under that share is in progress (one Thursday game has landed) and the week
 * before it is used. Used by game_line, opponent_line and waiver_wire.
 *
 * The share alone passes with the Monday night game unplayed, and a prompt
 * that says "through week N" must not be built on part of week N. So from
 * Sunday until Tuesday 6:00 AM Eastern (after the nightly stats sync) the
 * latest week in the data is never counted.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { formatEasternWeekday } from "@/lib/datetime";

type Client = SupabaseClient<Database>;

export const COMPLETE_SHARE = 0.6;
export const WEEK_ONE_MIN_ROWS = 1500;

export interface CompletedWeekResult {
  week: number | null;
  latestWeek: number | null;
  latestCount: number;
  priorCount: number;
}

/** Pure: decide from the latest week and the two row counts. */
export function pickCompletedWeek(
  latestWeek: number | null,
  latestCount: number,
  priorCount: number,
): number | null {
  if (latestWeek === null || latestWeek < 1) return null;
  if (latestWeek === 1) return latestCount >= WEEK_ONE_MIN_ROWS ? 1 : null;
  if (latestCount >= COMPLETE_SHARE * priorCount) return latestWeek;
  return latestWeek - 1;
}

/**
 * A season's regular season is over once January 12 of the following year has
 * arrived: the last week 18 games are played before then.
 */
export function isRegularSeasonOver(season: number, now: Date): boolean {
  return now.getTime() >= Date.UTC(season + 1, 0, 12);
}

/** Pure: Sunday 00:00 to Tuesday 06:00 Eastern, when a week's games are still to be played or synced. */
export function weekStillBeingPlayed(now: Date): boolean {
  const day = formatEasternWeekday(now.toISOString());
  if (day === "Sunday" || day === "Monday") return true;
  const sixHoursAgo = new Date(now.getTime() - 6 * 60 * 60 * 1000).toISOString();
  return day === "Tuesday" && formatEasternWeekday(sixHoursAgo) === "Monday";
}

async function countWeek(admin: Client, season: number, week: number): Promise<number> {
  const { count, error } = await admin
    .from("player_stats")
    .select("id", { count: "exact", head: true })
    .eq("season", season)
    .eq("season_type", "regular")
    .eq("week", week);
  if (error) throw new Error(`completed-week count failed: ${error.message}`);
  return count ?? 0;
}

export async function findCompletedWeek(
  admin: Client,
  season: number,
  now: Date = new Date(),
): Promise<CompletedWeekResult> {
  const { data, error } = await admin
    .from("player_stats")
    .select("week")
    .eq("season", season)
    .eq("season_type", "regular")
    .order("week", { ascending: false })
    .limit(1);
  if (error) throw new Error(`completed-week latest failed: ${error.message}`);
  const latestWeek = data?.[0]?.week ?? null;
  if (latestWeek === null) return { week: null, latestWeek: null, latestCount: 0, priorCount: 0 };
  const [latestCount, priorCount] = await Promise.all([
    countWeek(admin, season, latestWeek),
    latestWeek > 1 ? countWeek(admin, season, latestWeek - 1) : Promise.resolve(0),
  ]);
  let week = pickCompletedWeek(latestWeek, latestCount, priorCount);
  if (week === latestWeek && !isRegularSeasonOver(season, now) && weekStillBeingPlayed(now)) {
    week = latestWeek > 1 ? latestWeek - 1 : null;
  }
  return { week, latestWeek, latestCount, priorCount };
}
