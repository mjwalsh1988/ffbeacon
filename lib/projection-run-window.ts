/**
 * Which regular season weeks a projection job may still write.
 *
 * A played week's projections are the record that
 * lib/calculate-projection-accuracy.ts grades. A run that picks its own weeks
 * must never write or blank one, and a failed Sleeper request must never be
 * read as "start at week 1". Shared by lib/sync-weekly-projections.ts and
 * lib/build-beacon-projections.ts so the two jobs cannot disagree.
 *
 * "Played" comes from the stored kickoff calendar (lib/nfl-week.ts): a week is
 * over once the Eastern day of its last kickoff has ended. Sleeper's week moves
 * later than that, so in the regular season the later of the two answers wins.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { ODDS_SOURCE_SLUG } from "./nfl-game-environment";
import { isNflTeamCode } from "./nfl-teams";
import { REGULAR_SEASON_WEEKS, liveWeekFromKickoffs, readLastKickoffByWeek } from "./nfl-week";
import type { SleeperNflState } from "./sleeper";
import { withRetry } from "./supabase/retry";

/** The "every week is played" answer. */
const ALL_PLAYED = REGULAR_SEASON_WEEKS + 1;

const PAGE = 1000;

/**
 * The teams whose game of a regular season week has kicked off. Throws on a
 * failed read, which must not pass for "nobody has played". A code that is not
 * one of our teams is returned in unknownCodes: that team would go unprotected,
 * so the caller must leave the week alone. Only known codes reach `teams`,
 * which is what makes it safe inside a PostgREST filter string.
 */
export async function loadKickedOffTeams(
  supabase: SupabaseClient<Database>,
  season: number,
  week: number,
  nowMs: number,
): Promise<{ teams: Set<string>; unknownCodes: string[] }> {
  const { data, error } = await supabase
    .from("nfl_game_odds")
    .select("home_team, away_team, kickoff_at")
    .eq("season", season)
    .eq("season_type", "regular")
    .eq("source", ODDS_SOURCE_SLUG)
    .eq("week", week);
  if (error) throw new Error(`nfl_game_odds kickoff read failed: ${error.message}`);
  if (!data || data.length === 0) {
    console.warn(`no games stored for ${season} week ${week}, so no started game is protected`);
  }
  const teams = new Set<string>();
  const unknownCodes: string[] = [];
  for (const game of data ?? []) {
    const codes = [game.home_team, game.away_team];
    unknownCodes.push(...codes.filter((code) => !isNflTeamCode(code)));
    if (!game.kickoff_at) {
      console.warn(
        `no kickoff time for ${codes.join(" and ")} in ${season} week ${week}, so that game is not protected`,
      );
      continue;
    }
    if (!(Date.parse(game.kickoff_at) <= nowMs)) continue;
    for (const code of codes) {
      if (isNflTeamCode(code)) teams.add(code);
    }
  }
  return { teams, unknownCodes };
}

/** Every stored row of one source's week, with the team it was stored under. */
export async function loadStoredTeams(
  supabase: SupabaseClient<Database>,
  source: string,
  season: number,
  week: number,
): Promise<Array<{ sleeper_player_id: string; team: string | null }>> {
  const out: Array<{ sleeper_player_id: string; team: string | null }> = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("player_weekly_projections")
      .select("sleeper_player_id, team")
      .eq("source", source)
      .eq("season_type", "regular")
      .eq("season", season)
      .eq("week", week)
      .order("sleeper_player_id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`stored projection team read failed: ${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

/**
 * Whether we hold any completed regular season game for a season. Asked only
 * when the calendar cannot answer in the off-season, to tell a new season from
 * a finished one.
 */
async function hasPlayedGames(supabase: SupabaseClient<Database>, season: number): Promise<boolean> {
  const { data, error } = await supabase
    .from("player_stats")
    .select("id")
    .eq("season", season)
    .eq("season_type", "regular")
    .gt("gp", 0)
    .limit(1);
  if (error) throw new Error(`could not check for played games in ${season}: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/**
 * The first week of `season` that has not been played: 1 before the season,
 * 19 once it is over, null when nothing we hold can say.
 */
export async function firstUnplayedWeek(
  supabase: SupabaseClient<Database>,
  season: number,
  state: SleeperNflState | null,
): Promise<number | null> {
  const stateSeason = state ? Number(state.season) : Number.NaN;
  const sameSeason = stateSeason === season;
  if (sameSeason && state?.season_type === "post") return ALL_PLAYED;

  // A failed read throws: it must not pass for a season with no calendar.
  const kickoffs = await withRetry(() => readLastKickoffByWeek(supabase, season), {
    label: `kickoff calendar ${season}`,
  });
  let calendarWeek = liveWeekFromKickoffs(kickoffs, Date.now());
  // Past the last week a short calendar holds, it can only say "at least here",
  // which would place the week too early.
  if (calendarWeek !== null && calendarWeek < ALL_PLAYED && calendarWeek > Math.max(...kickoffs.keys())) {
    calendarWeek = null;
  }

  if (sameSeason && state?.season_type === "regular") {
    const sleeperWeek = Number.isInteger(state.week) && state.week >= 1 ? state.week : null;
    if (sleeperWeek === null) return calendarWeek;
    // A calendar we hold but cannot read the week from is a reason to stop. A
    // season with no calendar at all (the read succeeded, nothing stored) still
    // runs on Sleeper's week, so a missing odds sync does not halt projections.
    if (calendarWeek === null) return kickoffs.size > 0 ? null : sleeperWeek;
    return Math.max(sleeperWeek, calendarWeek);
  }
  if (calendarWeek !== null) return calendarWeek;
  // No calendar from here down.
  if (!state) return null;
  if (stateSeason < season) return 1;
  if (stateSeason > season) return ALL_PLAYED;
  if (!sameSeason) return null;
  if (state.season_type === "pre") return 1;
  return (await hasPlayedGames(supabase, season)) ? null : 1;
}

export type DefaultStartWeek = { skip: false; fromWeek: number } | { skip: true; reason: string };

/**
 * Where a run that was given no week starts. Throws when the
 * live week cannot be worked out, so the cron records a failure.
 */
export async function resolveDefaultStartWeek(
  supabase: SupabaseClient<Database>,
  season: number,
  state: SleeperNflState | null,
): Promise<DefaultStartWeek> {
  const week = await firstUnplayedWeek(supabase, season, state);
  if (week === null) {
    throw new Error(
      `cannot tell which weeks of ${season} have been played ` +
        `(${state ? "no usable kickoff calendar" : "no answer from Sleeper and no usable kickoff calendar"}), ` +
        `so nothing was written`,
    );
  }
  if (week > REGULAR_SEASON_WEEKS) {
    return { skip: true, reason: `the ${season} regular season is over, so no week was written` };
  }
  return { skip: false, fromWeek: week };
}
