import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { fetchAllRowsInChunks } from "@/lib/supabase/fetch-all";
import type { SleeperLeague } from "@/lib/sleeper";
import { getMemberLeagueListOrNull } from "@/lib/sleeper-leagues/cached-league-list";
import { pickOwnRoster } from "@/lib/league-viewer";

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
 *   without `stored` this makes one league list read (at most one Sleeper
 *   call, see cached-league-list.ts) and no database read. With
 *   `stored`, an empty Sleeper answer still makes no read: both callers answer
 *   "no leagues" before they would have opened a client.
 *
 * WHICH ROSTER WINS
 *   pickOwnRoster (lib/league-viewer.ts): a roster the account owns before one
 *   it co-owns, the lowest roster id breaking a tie. The one-league readers use
 *   the same rule.
 *
 * A FAILED REQUEST IS NOT AN EMPTY LIST
 *   When Sleeper does not answer, `failed` is true and no read is made. Each
 *   caller words that itself, and never as "no leagues".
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
  /**
   * True when Sleeper did not answer. `leagues` is then [] only because there
   * is nothing to list, so do not tell the reader they have no leagues.
   */
  failed: boolean;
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
  const answer = await getMemberLeagueListOrNull(sleeperUserId, season);
  const failed = answer === null;
  const leagues = answer ?? [];
  if (!stored || leagues.length === 0) {
    return { leagues, failed, storedFor: () => null };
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

  const rostersByLeagueRow = new Map<string, StoredRosterRow[]>();
  for (const r of rosterRows) {
    const held = rostersByLeagueRow.get(r.league_id);
    if (held) held.push(r);
    else rostersByLeagueRow.set(r.league_id, [r]);
  }

  return {
    leagues,
    failed,
    storedFor(sleeperLeagueId) {
      const row = rowBySleeperId.get(sleeperLeagueId);
      if (!row) return null;
      const held = rostersByLeagueRow.get(row.id) ?? [];
      return {
        row,
        rosterCount: held.length,
        mine: pickOwnRoster(held, sleeperUserId),
      };
    },
  };
}
