import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { fetchAllRowsInChunks } from "@/lib/supabase/fetch-all";
import { getSleeperLeagues, type SleeperLeague } from "@/lib/sleeper";

/**
 * The leagues one Sleeper account is in for a season, and (when asked) how
 * each of them stands in our own tables.
 *
 * This is the part three tool actions had each written out: the FAAB league
 * list, the Who Should I Start league list and the trade calculator's import
 * list. It is the shared middle only. Each action still resolves its own
 * identity, makes its own rate-limit claim (or none), words its own failures,
 * shapes its own rows and sorts them its own way. Nothing here validates,
 * claims or sorts, because the three callers disagree on all of it and each
 * disagreement is something a reader can see.
 *
 * THE STORED JOIN IS AN OPTION
 *   Sleeper says WHICH leagues the account is in. Our tables say which of those
 *   we hold rosters for and which roster is theirs. The FAAB and Who Should I
 *   Start lists need that; the import list does not and never read it, so
 *   without `stored` this makes one Sleeper call and no database read. With
 *   `stored`, an empty Sleeper answer still makes no read: both callers answer
 *   "no leagues" before they would have opened a client.
 *
 * WHICH ROSTER WINS
 *   When one account both owns a roster and co-owns another in the same league,
 *   the LAST matching row in rosters.id order is the one reported. Both callers
 *   did this before the merge and their tests pin it. The one-league readers
 *   (lib/sleeper-leagues/sync-member-league.ts, lib/faab/multi-league.ts) take
 *   the first. That difference is as found and is not this module's to settle.
 *
 * A FAILED READ IS NOTHING SYNCED
 *   A failed stored read is logged with the caller's own line and reported as
 *   no stored rows at all, never as a partial list.
 */

export type StoredLeagueRow = {
  id: string;
  sleeper_league_id: string;
  /** Present only when the caller asked for the budget columns. */
  metadata?: unknown;
};

export type StoredRosterRow = {
  league_id: string;
  sleeper_roster_id: number;
  owner_user_id: string | null;
  co_owners: unknown;
  /** Present only when the caller asked for the budget columns. */
  waiver_budget?: number | null;
};

export type StoredJoinOptions = {
  /**
   * Also read leagues.metadata and rosters.waiver_budget, which the FAAB list
   * turns into a remaining budget. Off, neither column is selected.
   */
  withBudget: boolean;
  /** Label for the paged leagues read, as it appears in a thrown read error. */
  leaguesLabel: string;
  /** Label for the paged rosters read. */
  rostersLabel: string;
  /** The first argument of the console.error written when a read fails. */
  readFailedLog: string;
};

/** One league's standing in our tables. */
export type StoredLeagueView = {
  row: StoredLeagueRow;
  /** How many rosters we hold for it. Zero means it was never synced. */
  rosterCount: number;
  /** The account's roster in it, or null when none of the held rosters is theirs. */
  mine: StoredRosterRow | null;
};

export type MemberLeagues = {
  /** Sleeper's list, in Sleeper's order. */
  leagues: SleeperLeague[];
  /** Null when we hold no row for the league, or the join was not asked for. */
  storedFor: (sleeperLeagueId: string) => StoredLeagueView | null;
};

type PageResult<T> = { data: T[] | null; error: { message: string } | null };

export async function listMemberLeagues(params: {
  sleeperUserId: string;
  season: string;
  stored?: StoredJoinOptions;
}): Promise<MemberLeagues> {
  const { sleeperUserId, season, stored } = params;
  const leagues = await getSleeperLeagues(sleeperUserId, season);
  if (!stored || leagues.length === 0) {
    return { leagues, storedFor: () => null };
  }

  const admin = createAdminClient();
  const sleeperIds = leagues.map((l) => l.league_id);
  const leagueColumns = stored.withBudget
    ? "id, sleeper_league_id, metadata"
    : "id, sleeper_league_id";
  const rosterColumns = stored.withBudget
    ? "league_id, sleeper_roster_id, owner_user_id, co_owners, waiver_budget"
    : "league_id, sleeper_roster_id, owner_user_id, co_owners";

  // Chunked and paged: a reader with many leagues has more rosters than one
  // request returns.
  let leagueRows: StoredLeagueRow[] = [];
  let rosterRows: StoredRosterRow[] = [];
  try {
    leagueRows = await fetchAllRowsInChunks(
      stored.leaguesLabel,
      sleeperIds,
      (chunk, from, to) =>
        admin
          .from("leagues")
          .select(leagueColumns)
          .in("sleeper_league_id", chunk)
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<PageResult<StoredLeagueRow>>,
    );
    rosterRows = await fetchAllRowsInChunks(
      stored.rostersLabel,
      leagueRows.map((l) => l.id),
      (chunk, from, to) =>
        admin
          .from("rosters")
          .select(rosterColumns)
          .in("league_id", chunk)
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<PageResult<StoredRosterRow>>,
    );
  } catch (err) {
    console.error(stored.readFailedLog, err);
    leagueRows = [];
    rosterRows = [];
  }

  const rowBySleeperId = new Map(
    leagueRows.map((l) => [l.sleeper_league_id, l]),
  );

  const mineByLeagueRow = new Map<string, StoredRosterRow>();
  const rosterCountByLeagueRow = new Map<string, number>();
  for (const r of rosterRows) {
    rosterCountByLeagueRow.set(
      r.league_id,
      (rosterCountByLeagueRow.get(r.league_id) ?? 0) + 1,
    );
    const co = Array.isArray(r.co_owners) ? r.co_owners : [];
    const owns =
      r.owner_user_id === sleeperUserId ||
      co.some((c) => typeof c === "string" && c === sleeperUserId);
    // No break: a later matching row replaces an earlier one.
    if (owns) mineByLeagueRow.set(r.league_id, r);
  }

  return {
    leagues,
    storedFor(sleeperLeagueId) {
      const row = rowBySleeperId.get(sleeperLeagueId);
      if (!row) return null;
      return {
        row,
        rosterCount: rosterCountByLeagueRow.get(row.id) ?? 0,
        mine: mineByLeagueRow.get(row.id) ?? null,
      };
    },
  };
}
