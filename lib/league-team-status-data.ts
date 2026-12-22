/**
 * Read layer for the Contender / Loaded / Bubble / Rebuilder tag on the league
 * list, and for the figure that sits beside it.
 *
 * The list at /tools/league-pulse and on My Beacon shows every league a Sleeper
 * handle belongs to, which can be twenty rooms or more. Calculating Power Pulse
 * for all of them on a page load is not something we will ever do: the model
 * needs projections, a schedule, and a simulation per league. So this reads only
 * what is already in the cache and writes nothing. A league with no tag says why
 * (lib/league-standing-state.ts): "not yet synced" is only for a league we never
 * synced.
 *
 * Two numbers come back per league beyond the tag itself:
 *
 *   - The projected finish. Ordered by expected wins across the whole league,
 *     the same order the Projected final standings table on the Power Pulse page
 *     uses, because that is the number that answers "where do I end up". It is
 *     NOT pulse_rank: a strong roster with a hard schedule finishes below where
 *     its Power Pulse sits, and that gap is the point.
 *   - The roster's total trade value and its rank, for rebuilders, whose story
 *     is what they own rather than what they will win.
 *
 * Query shape. The value read stays filtered to the searched user's own rosters,
 * which matters: `league_power_rankings_cache` holds a row per (league, roster,
 * format, source), so one roster is the difference between a few dozen rows and
 * several thousand. The Power Pulse read cannot be, because a finish is a
 * position among the league's other teams, so it pulls every roster's row for
 * these leagues. That table holds exactly one row per (league, roster, season),
 * so the cost is teams-per-league, not formats times sources.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { isChoppedLeague, eliminatedWeek } from "@/lib/chopped/league";
import { choppedOutWeek } from "@/lib/chopped/team-state";
import {
  resolveStandingState,
  type LeagueStandingState,
} from "@/lib/league-standing-state";
import {
  classifyTeamStatus,
  type TeamStatus,
  type TeamStatusVariant,
} from "@/lib/league-team-status";
import {
  pickSourceForLeagueValues,
  resolveLeagueFormatForSource,
} from "@/lib/league-format-resolution";
import { fetchOwnedRosters } from "@/lib/owned-rosters";
import { compareProjectedFinish } from "@/lib/power-pulse/projected-order";
import type { SleeperLeague } from "@/lib/sleeper";
import {
  deriveLeagueFormat,
  isExactFormatMatch,
  toFormatCandidate,
} from "@/lib/sleeper-to-format";
import { getActiveFormats, getAvailableSources } from "@/lib/source";
import { fetchAllRowsInChunks } from "@/lib/supabase/fetch-all";

type AnySupabase =
  | SupabaseClient<Database>
  | Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export type LeagueTeamStatusSummary = {
  /** Sleeper league id, so callers can key straight off the Sleeper payload. */
  sleeperLeagueId: string;
  /** Null when we hold no Power Pulse row for this user's roster, and for a
   *  chopped team, which has nothing left to project. */
  status: TeamStatus | null;
  /** What to say instead of a tag. Null when a tag is shown, and for a league
   *  we never synced. */
  state: LeagueStandingState | null;
  /** Sleeper roster id of the searched user's team, when we know it. */
  sleeperRosterId: number | null;
  /**
   * Projected finish, 1 for the projected champion. Ordered by expected wins,
   * matching components/power-pulse/projected-standings.tsx. Null when this
   * league has no Power Pulse rows.
   */
  projectedSeed: number | null;
  /** How many teams that finish is out of, counting only teams we ranked. */
  rankedTeamCount: number | null;
  /** Trade-value rank within the league. Null when no cached row applies. */
  valueRank: number | null;
  /** Total roster trade value backing that rank. */
  totalValue: number | null;
  /**
   * True when the figure comes from the board the league's own pages show AND
   * that board matches the league on every axis we price (league type, scoring,
   * superflex, TE premium, best ball).
   *
   * The board is picked the way the league pages pick it: the reader's source,
   * the league's own board if that source carries it, else the closest board
   * that source carries. False means either that source has no board matching
   * the league exactly (so the league pages show a closest match too), or no
   * cached row exists yet for that board and we used another one.
   *
   * The number is shown either way. A rebuild's whole story is what the roster
   * is worth, so withholding it was the wrong call. Callers use this to say the
   * figure is our closest match rather than an exact one.
   */
  valueIsExact: boolean;
};

/**
 * The standings map. `readFailed` is set only when a read threw, so a caller
 * that needs to can tell a failed lookup from one that found nothing.
 */
export type TeamStatusMapResult = Map<string, LeagueTeamStatusSummary> & {
  readFailed?: true;
};

/**
 * Map of Sleeper league id to the searched user's standing in that league.
 * Leagues we have never pulsed are absent from the map (unless a stored roster
 * of the user's is already there), and the UI renders the pending state for
 * them. A synced league has an entry even with no roster of theirs in it.
 *
 * Never throws. A failed lookup (any page of any read) degrades to "nothing
 * synced" for every league, which is the same thing the reader sees before
 * their first visit to a league. It never returns a partial set. The empty map
 * from a failure carries `readFailed`.
 */
export async function loadSearchedTeamStatuses(
  supabase: AnySupabase,
  sleeperLeagueIds: string[],
  sleeperUserId: string,
  season: number,
  sourceSlug: string | null,
  /**
   * Sleeper league id to the wording its status tag uses, so a redraft room
   * reads Longshot where a dynasty one reads Rebuilder. Passed in rather than
   * read here: both callers already hold the Sleeper league objects this comes
   * from, and pulling every league's raw payload back out of our own table to
   * re-derive one boolean would be the same answer at twenty times the cost.
   * Anything missing from the map falls back to the dynasty wording.
   */
  variantByLeagueId: Readonly<Record<string, TeamStatusVariant>> = {},
): Promise<TeamStatusMapResult> {
  const out: TeamStatusMapResult = new Map();
  if (sleeperLeagueIds.length === 0 || !sleeperUserId) return out;

  try {
    const leagueRows = await fetchAllRowsInChunks("team status leagues", sleeperLeagueIds, (ids, from, to) =>
      (supabase as SupabaseClient<Database>)
        .from("leagues")
        // playoff_teams comes out of the raw Sleeper payload through a JSON path
        // rather than by selecting `metadata`, which would drag the whole league
        // object back for every row on a list that can be twenty-plus leagues
        // long. It draws the Contender and Bubble cut lines, so the tag on this
        // list and the tag inside the league have to read the same setting.
        //
        // The same path trick pulls the handful of fields deriveLeagueFormat
        // reads, so the format below is derived from the same object the league
        // pages derive from.
        // One string literal on purpose: the typed client parses the select
        // from its literal type, and a concatenation widens it to string.
        .select(
          "id, sleeper_league_id, total_rosters, playoff_teams:metadata->settings->>playoff_teams, settings_type:metadata->settings->>type, settings_best_ball:metadata->settings->>best_ball, scoring_rec:metadata->scoring_settings->>rec, scoring_bonus_rec_te:metadata->scoring_settings->>bonus_rec_te, scoring_rec_te:metadata->scoring_settings->>rec_te, roster_positions:metadata->roster_positions, status, last_pulsed_at, settings_disable_elimination:metadata->settings->>disable_elimination",
        )
        .in("sleeper_league_id", ids)
        .order("id", { ascending: true })
        .range(from, to),
    );
    if (leagueRows.length === 0) return out;

    const leagueById = new Map(leagueRows.map((l) => [l.id, l]));

    // The value board each league is read from is the one its own pages use:
    // the reader's source (or the first source that publishes rankings), then
    // that source's board for the league, or the closest board it carries.
    const [registry, allFormats] = await Promise.all([
      getAvailableSources(supabase as SupabaseClient<Database>),
      getActiveFormats(supabase as SupabaseClient<Database>),
    ]);
    const sourceRow = pickSourceForLeagueValues(registry, sourceSlug);
    const resolvedByLeagueId = new Map<
      string,
      { formatId: string | null; exactBoard: boolean }
    >();
    for (const l of leagueRows) {
      const derived = deriveLeagueFormat(leagueToDeriveInput(l));
      const resolved = sourceRow
        ? resolveLeagueFormatForSource(allFormats, derived, sourceRow)
        : null;
      resolvedByLeagueId.set(l.id, {
        formatId: resolved?.id ?? null,
        exactBoard: resolved ? isExactFormatMatch(derived, toFormatCandidate(resolved)) : false,
      });
    }

    // The searched user's roster in each league, owned or co-owned.
    const rosterRows = await fetchOwnedRosters<{ eliminated: string | null }>(supabase, {
      sleeperUserId,
      leagueRowIds: [...leagueById.keys()],
      columns: "eliminated:metadata->settings->>eliminated",
      label: "team status rosters",
    });

    const rosterIds = rosterRows.map((r) => r.id);

    // "Last team standing" needs every roster's elimination week, so it is read
    // only for the finished chopped leagues.
    const finishedChoppedIds = leagueRows
      .filter((l) => l.status === "complete" && isChoppedLeague({ type: l.settings_type }))
      .map((l) => l.id);

    const [pulseRows, valueRows, eliminationRows] = await Promise.all([
      // Every roster in these leagues, not just ours: a projected finish is a
      // position among the others. Paged, because a heavy Sleeper user across
      // twenty-plus leagues clears the 1000-row default in one query.
      fetchAllPulseRows(supabase, [...leagueById.keys()], season),
      // One row per (roster, format, source): hundreds for a heavy user.
      fetchAllRowsInChunks("team status value rows", rosterIds, (ids, from, to) =>
        (supabase as SupabaseClient<Database>)
          .from("league_power_rankings_cache")
          .select("roster_id, format_config_id, source, overall_rank, total_value")
          .in("roster_id", ids)
          .order("id", { ascending: true })
          .range(from, to),
      ),
      fetchAllRowsInChunks("team status elimination rows", finishedChoppedIds, (ids, from, to) =>
        (supabase as SupabaseClient<Database>)
          .from("rosters")
          .select("league_id, eliminated:metadata->settings->>eliminated")
          .in("league_id", ids)
          .order("id", { ascending: true })
          .range(from, to),
      ),
    ]);

    const eliminationsByLeague = new Map<string, Array<number | null>>();
    for (const row of eliminationRows) {
      const list = eliminationsByLeague.get(row.league_id) ?? [];
      list.push(eliminatedWeek({ eliminated: row.eliminated }));
      eliminationsByLeague.set(row.league_id, list);
    }

    // The reader's standing state in one league. `roster` is theirs, if any.
    const standingFor = (
      league: (typeof leagueRows)[number],
      roster: { eliminated: string | null } | null,
    ) => {
      const mine = roster ? eliminatedWeek({ eliminated: roster.eliminated }) : null;
      const all = eliminationsByLeague.get(league.id) ?? [];
      const chopped = isChoppedLeague(
        { type: league.settings_type, disable_elimination: league.settings_disable_elimination },
        [mine, ...all],
      );
      const outWeek = choppedOutWeek(chopped, mine);
      const state = resolveStandingState({
        choppedOutWeek: outWeek,
        synced: Boolean(league.last_pulsed_at),
        hasRoster: roster !== null,
        leagueStatus: league.status,
        soleSurvivor: chopped && mine === null && all.filter((w) => w === null).length === 1,
      });
      return { outWeek, state: state.kind === "not-synced" ? null : state };
    };

    // Group by league, then order by expected wins. Same comparator as the
    // Projected final standings table, so a reader who opens the league sees the
    // same number this row promised them.
    const pulseByLeague = new Map<string, PulseRow[]>();
    for (const row of pulseRows) {
      const list = pulseByLeague.get(row.league_id) ?? [];
      list.push(row);
      pulseByLeague.set(row.league_id, list);
    }
    const seedByRoster = new Map<string, { seed: number; of: number }>();
    const pulseRankByRoster = new Map<string, number | null>();
    for (const [, rows] of pulseByLeague) {
      const ordered = [...rows].sort((a, b) =>
        compareProjectedFinish(
          {
            projectedWins: a.projected_wins,
            expectedPointsPerWeek: a.expected_points_per_week,
            rosterId: a.roster_id,
          },
          {
            projectedWins: b.projected_wins,
            expectedPointsPerWeek: b.expected_points_per_week,
            rosterId: b.roster_id,
          },
        ),
      );
      ordered.forEach((row, i) => {
        seedByRoster.set(row.roster_id, { seed: i + 1, of: ordered.length });
        pulseRankByRoster.set(row.roster_id, row.pulse_rank);
      });
    }

    // Value rows for the roster, keyed so we can tell an exact
    // format-and-source match from a near miss. The near miss still backs the
    // tag; only the exact match is allowed to print a number.
    const valueRowsByRoster = new Map<
      string,
      Array<{
        format_config_id: string;
        source: string;
        overall_rank: number | null;
        total_value: number | null;
      }>
    >();
    for (const row of valueRows) {
      const list = valueRowsByRoster.get(row.roster_id) ?? [];
      list.push({
        format_config_id: row.format_config_id,
        source: row.source,
        overall_rank: row.overall_rank,
        total_value: row.total_value,
      });
      valueRowsByRoster.set(row.roster_id, list);
    }

    for (const roster of rosterRows) {
      const league = leagueById.get(roster.league_id);
      if (!league) continue;

      const pulseRank = pulseRankByRoster.get(roster.id) ?? null;
      const candidates = valueRowsByRoster.get(roster.id) ?? [];

      // Sorted before the search so the last-resort pick is stable. Without it
      // the "anything" branch returns whatever PostgREST happened to order
      // first, which can differ between two renders of the same row.
      const sorted = [...candidates].sort(
        (a, b) =>
          a.source.localeCompare(b.source) ||
          a.format_config_id.localeCompare(b.format_config_id),
      );

      const resolved = resolvedByLeagueId.get(league.id);
      const resolvedSlug = sourceRow?.slug ?? sourceSlug;

      // The row at the board and source the league's own pages use.
      const exact =
        resolved?.formatId != null
          ? (sorted.find(
              (c) => c.format_config_id === resolved.formatId && c.source === resolvedSlug,
            ) ?? null)
          : null;

      // ONE row backs both the tag and the printed figure. Order: that row,
      // then any row at the same source, then anything at all so a league with
      // no cached board for its source still gets a number. The stored
      // format_config_id on the league is not consulted, so a league list and
      // the league's own pages never pick different boards.
      const chosen =
        exact ??
        sorted.find((c) => c.source === resolvedSlug) ??
        sorted[0] ??
        null;

      const { outWeek, state } = standingFor(league, roster);
      // A chopped team has nothing to project, whatever an older cache row says.
      const seed = outWeek === null ? (seedByRoster.get(roster.id) ?? null) : null;
      const status =
        outWeek === null
          ? classifyTeamStatus({
              pulseRank,
              valueRank: chosen?.overall_rank ?? null,
              teamCount: Number(league.total_rosters ?? 0),
              // Raw. PostgREST hands a `->>` path back as text, and
              // classifyTeamStatus parses it, so no surface coerces it differently.
              playoffTeams: league.playoff_teams,
              variant: variantByLeagueId[league.sleeper_league_id] ?? "dynasty",
            })
          : null;

      out.set(league.sleeper_league_id, {
        sleeperLeagueId: league.sleeper_league_id,
        sleeperRosterId: roster.sleeper_roster_id,
        projectedSeed: seed?.seed ?? null,
        rankedTeamCount: seed?.of ?? null,
        valueRank: chosen?.overall_rank ?? null,
        totalValue: chosen?.total_value ?? null,
        valueIsExact: chosen !== null && chosen === exact && resolved?.exactBoard === true,
        status,
        state: status ? null : state,
      });
    }

    // A synced league with no roster of theirs still gets an entry: it has been
    // checked, and the row says what was found.
    for (const league of leagueRows) {
      if (!league.last_pulsed_at || out.has(league.sleeper_league_id)) continue;
      out.set(league.sleeper_league_id, {
        sleeperLeagueId: league.sleeper_league_id,
        sleeperRosterId: null,
        projectedSeed: null,
        rankedTeamCount: null,
        valueRank: null,
        totalValue: null,
        valueIsExact: false,
        status: null,
        state: standingFor(league, null).state,
      });
    }
  } catch (err) {
    console.error(
      "[league-team-status] summary lookup failed:",
      (err as Error).message,
    );
    // Nothing rather than a partial answer.
    out.clear();
    out.readFailed = true;
  }

  return out;
}

/**
 * The partial league object deriveLeagueFormat needs. Those are the only fields
 * that function reads (settings.type, settings.best_ball, scoring_settings.rec,
 * bonus_rec_te, rec_te and roster_positions), so the cast to SleeperLeague is
 * safe. Path selects come back as text, which its Number() calls accept.
 */
function leagueToDeriveInput(l: {
  settings_type: unknown;
  settings_best_ball: unknown;
  scoring_rec: unknown;
  scoring_bonus_rec_te: unknown;
  scoring_rec_te: unknown;
  roster_positions: unknown;
}): SleeperLeague {
  return {
    settings: { type: l.settings_type, best_ball: l.settings_best_ball },
    scoring_settings: {
      rec: l.scoring_rec,
      bonus_rec_te: l.scoring_bonus_rec_te,
      rec_te: l.scoring_rec_te,
    },
    roster_positions: Array.isArray(l.roster_positions) ? l.roster_positions : [],
  } as unknown as SleeperLeague;
}

type PulseRow = {
  league_id: string;
  roster_id: string;
  pulse_rank: number | null;
  projected_wins: number | null;
  expected_points_per_week: number | null;
};

/**
 * Every Power Pulse row for these leagues in this season, paged.
 *
 * Supabase caps an unpaged select at 1000 rows and says nothing when it
 * truncates. One row per (league, roster, season) means a user in ninety
 * twelve-team leagues would silently lose the tail, and a missing row does not
 * read as missing: it reads as a wrong finish, because the seeds below the cut
 * shift up. Hence the explicit range walk.
 */
async function fetchAllPulseRows(
  supabase: AnySupabase,
  leagueRowIds: string[],
  season: number,
): Promise<PulseRow[]> {
  // Throws on a failed page; the caller's catch reports nothing synced.
  return fetchAllRowsInChunks("team status pulse rows", leagueRowIds, (ids, from, to) =>
    (supabase as SupabaseClient<Database>)
      .from("league_power_pulse_cache")
      .select("league_id, roster_id, pulse_rank, projected_wins, expected_points_per_week")
      .eq("season", season)
      .in("league_id", ids)
      // A stable total order is what makes paging sound. Without it Postgres is
      // free to return rows in a different order per page, which drops some and
      // repeats others. id ends it because it is unique.
      .order("league_id", { ascending: true })
      .order("roster_id", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
}
