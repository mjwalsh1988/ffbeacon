import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * The league a signed-in member was last working in (cockpit spec, D7).
 *
 * `user_preferences.current_sleeper_league_id` is a HINT. It is written by one
 * server action (app/actions/current-league.ts) after an ownership check, but a
 * league can be deleted, left or re-synced after that, so nothing here treats
 * the value as proof of anything. This reader only answers "which stored league
 * does the hint name"; a caller that needs the member's roster in that league
 * derives it again from the stored rosters.
 *
 * No Sleeper request is ever made here. Two small reads at most: the reader's
 * own preferences row, then the stored league by its Sleeper id.
 *
 * Who the reader is comes from row level security, not from an id passed in:
 * `user_preferences_select_own` returns the signed-in reader's own row and
 * nothing for anyone else, so a signed-out reader gets no row and no second
 * auth round trip is spent finding that out.
 */

type Client = SupabaseClient<Database>;

/** Digits only, the shape the column's CHECK enforces (migration 0388). */
export const SLEEPER_LEAGUE_ID_PATTERN = /^[0-9]{1,32}$/;

export function isSleeperLeagueId(value: unknown): value is string {
  return typeof value === "string" && SLEEPER_LEAGUE_ID_PATTERN.test(value);
}

export type CurrentLeague = {
  sleeperLeagueId: string;
  /** leagues.id, for callers that go on to read the league's stored rosters. */
  leagueRowId: string;
  name: string;
  /** Sleeper's status as of the last sync, not live. */
  status: string | null;
  season: number | null;
};

/**
 * The stored hint alone, or null. Memoized per request on the client instance
 * (lib/supabase/server.ts hands every caller in a request the same one).
 */
export const loadCurrentLeagueId = cache(async (supabase: Client): Promise<string | null> => {
  try {
    const { data, error } = await supabase
      .from("user_preferences")
      .select("current_sleeper_league_id")
      .maybeSingle();
    if (error) return null;
    const value = data?.current_sleeper_league_id;
    return isSleeperLeagueId(value) ? value : null;
  } catch {
    return null;
  }
});

/**
 * The member's current league, or null when the reader is signed out, has no
 * current league, the stored value is not a digit string, or we hold no row for
 * that league. Never throws.
 */
export const loadCurrentLeague = cache(async (supabase: Client): Promise<CurrentLeague | null> => {
  const sleeperLeagueId = await loadCurrentLeagueId(supabase);
  if (!sleeperLeagueId) return null;
  try {
    const { data, error } = await supabase
      .from("leagues")
      .select("id, name, status, season")
      .eq("sleeper_league_id", sleeperLeagueId)
      .maybeSingle();
    if (error || !data) return null;
    return {
      sleeperLeagueId,
      leagueRowId: data.id,
      name: data.name,
      status: data.status ?? null,
      season: data.season ?? null,
    };
  } catch {
    return null;
  }
});
