import "server-only";
import { unstable_cache } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import { getSleeperMatchups } from "@/lib/sleeper";
import { matchupScore } from "@/lib/matchup-score";
import { GAME_LENGTH_MS } from "./win-chance";

/**
 * Every team's lineup for a week that has kicked off, as Sleeper has it now.
 *
 * WHY NOT ALWAYS THE STORED ROWS. A starter cannot be moved once his game
 * begins, so any copy taken after kickoff names the right starters. A copy from
 * before it may not: the manager could have changed the lineup in between, and
 * the optimizer would hold the wrong player in the slot. So stored rows are used
 * only when they were synced after the latest kickoff, and recently enough for
 * the points in them to be current. Otherwise Sleeper is asked, through the
 * shared client and its call budget.
 *
 * Reads only. League Pulse still owns every write to league_matchups.
 *
 * Null means no copy from after the kickoff could be had, which is a failure
 * and not an empty lineup.
 */
export type LiveLineupRow = {
  sleeper_roster_id: number;
  matchup_id: number | null;
  points: number | null;
  is_final: boolean;
  /** Positional against the league's starting slots, "0" for an empty one. */
  starter_ids: Json;
  starter_points: Json;
  player_ids: Json;
  player_points: Json;
  metadata: Json;
};

/** How old a stored copy may be while games are being played. */
const LIVE_COPY_MS = 5 * 60 * 1000;
/** One Sleeper answer is shared for a minute, by the minute in its key. */
const FETCH_SHARE_MS = 60 * 1000;

export async function loadLiveLineups(
  admin: SupabaseClient<Database>,
  params: {
    leagueRowId: string;
    sleeperLeagueId: string;
    season: number;
    week: number;
    /** The latest kickoff that has passed, epoch ms. */
    latestKickoffMs: number;
    nowMs: number;
  },
): Promise<LiveLineupRow[] | null> {
  const { leagueRowId, sleeperLeagueId, season, week, latestKickoffMs, nowMs } = params;
  const { data, error } = await admin
    .from("league_matchups")
    .select(
      "sleeper_roster_id, matchup_id, points, is_final, starter_ids, starter_points, player_ids, player_points, metadata, synced_at",
    )
    .eq("league_id", leagueRowId)
    .eq("season", season)
    .eq("week", week);
  if (error) console.error("[live-lineups] stored lineups read failed", error);

  const stored = (data ?? []) as Array<LiveLineupRow & { synced_at: string }>;
  const syncedAt = stored.length > 0 ? Math.min(...stored.map((r) => Date.parse(r.synced_at))) : NaN;
  const afterKickoff = syncedAt > latestKickoffMs;
  const current =
    stored.length > 0 &&
    (stored.every((r) => r.is_final) ||
      (afterKickoff && (nowMs - syncedAt < LIVE_COPY_MS || syncedAt >= latestKickoffMs + GAME_LENGTH_MS)));
  if (current) return stored;

  try {
    // An expired entry is still served once while it refreshes, so the time limit
    // alone would hand out an old lineup. The minute and the kickoff are in the
    // key instead, so a copy from an earlier minute or kickoff is never found.
    return await unstable_cache(
      async () => {
        const rows = await getSleeperMatchups(sleeperLeagueId, week);
        if (!rows || rows.length === 0) throw new Error("Sleeper returned no lineups");
        return rows.map(
          (m): LiveLineupRow => ({
            sleeper_roster_id: Number(m.roster_id),
            matchup_id: m.matchup_id ?? null,
            points: matchupScore(m),
            is_final: false,
            starter_ids: (m.starters ?? []) as Json,
            starter_points: (m.starters_points ?? []) as Json,
            player_ids: (m.players ?? []) as Json,
            player_points: (m.players_points ?? {}) as Json,
            metadata: m as unknown as Json,
          }),
        );
      },
      [
        "live-lineups",
        sleeperLeagueId,
        String(week),
        String(latestKickoffMs),
        String(Math.floor(nowMs / FETCH_SHARE_MS)),
      ],
      { revalidate: FETCH_SHARE_MS / 1000 },
    )();
  } catch (err) {
    console.error("[live-lineups] Sleeper read failed", err);
    return afterKickoff ? stored : null;
  }
}
