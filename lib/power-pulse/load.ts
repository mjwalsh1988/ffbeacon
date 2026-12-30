/**
 * Data loading for the Power Pulse engine.
 *
 * Everything the engine needs for one league, fetched in as few round trips as
 * the shape allows. Kept separate from the math so the engine stays testable
 * against plain objects.
 *
 * Pagination note: Supabase silently truncates a select at 1000 rows. A twelve
 * team league can roster 350 players across 18 weeks of projections, which is
 * well past that, so every multi-row read here pages explicitly.
 */

import { IDP_POSITIONS, OFFENSE_POSITIONS, isDefender } from "@/lib/site";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import type { ScoringSettings } from "@/lib/league-scoring";
import { SLEEPER_SOURCE } from "@/lib/projections/source-constants";
import { chopsPerWeek, eliminatedWeek, isAliveRoster, isChoppedLeague } from "@/lib/chopped/league";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import {
  DEFAULT_PLAYOFF_TEAMS,
  DEFAULT_PLAYOFF_WEEK_START,
} from "./playoff-defaults";
import type { PulsePosition, ScheduleWeek } from "./types";
import type { SleeperBracketMatch } from "@/lib/sleeper";
import { GAME_LENGTH_MS } from "@/lib/league-schedule/win-chance";
import { parseBracket } from "./playoffs";

type ServiceClient = SupabaseClient<Database>;

const PAGE = 1000;

/**
 * Cap on simultaneous chunk reads for the concurrent loops below (and the
 * ones in lib/positional-war/load.ts, which imports this helper rather than
 * duplicating it). A cold Positional WAR compute alone fires 6 to 8 chunks
 * across a handful of these loops; running all of them at once would let one
 * request saturate the Supabase connection pool for every other request this
 * instance is serving. 5 is comfortably below that ceiling while still
 * cutting wall-clock time by roughly a factor of 5 versus the fully
 * sequential walk it replaces.
 */
export const DB_CHUNK_CONCURRENCY = 5;

/** The players read runs a little narrower than the projection reads: it is
 *  one of several reads a league page makes in the same wave. */
const PLAYER_CHUNK_CONCURRENCY = 4;

/**
 * Runs `fn` over `items` with at most `limit` calls in flight at once,
 * preserving result order (out[i] corresponds to items[i]) regardless of
 * which call finishes first. Used for independent chunk reads only: a walk
 * where one page's query depends on the previous page's cursor must stay a
 * plain sequential loop, never this.
 */
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  }
  const workerCount = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return out;
}

export type LeagueRow = {
  id: string;
  sleeperLeagueId: string;
  name: string;
  season: number;
  status: string | null;
  rosterPositions: string[];
  scoringSettings: ScoringSettings;
  playoffTeams: number;
  playoffWeekStart: number;
  /** False when Sleeper has no playoff start week, so the start above is a default. */
  hasPlayoffs?: boolean;
  /**
   * Sleeper's playoff_round_type, see PLAYOFF_ROUND_TYPE. It changes who
   * wins, not just how long it takes: a two-week round sums two draws, which
   * cuts the spread by about 30 percent and hands the better team a real edge
   * that a single week does not.
   */
  playoffRoundType: number;
  /**
   * Sleeper's league_average_match. When on, every team also plays the league
   * median each week and picks up a second win or loss for it, and Sleeper's
   * roster record COUNTS those. The simulation has to play the same game, or
   * a 5-1 record after three weeks is seeded onto a schedule that adds one
   * result a week and the projected record never adds up.
   */
  medianMatch: boolean;
  /**
   * A chopped (guillotine) league: the lowest score in the whole league is
   * eliminated every week and the last team alive wins.
   *
   * It changes which model runs rather than a parameter inside one, because
   * such a league has no bracket, no bye and no last place. Sleeper's
   * `disable_elimination` switch is checked too, but the rosters' recorded
   * eliminations outrank it: the 32 team leagues carry the switch and chop two
   * a week (see isChoppedLeague in lib/chopped/league.ts).
   */
  chopped: boolean;
  /**
   * Rosters chopped per week, read off the league's own eliminations
   * (chopsPerWeek). 1 for an ordinary league and when omitted.
   */
  choppedPerWeek?: number;
  /**
   * Sleeper's best_ball switch: the lineup sets itself from the roster's best
   * scorers, so nobody chose a bench. Optional so hand-built rows keep
   * compiling; loadLeague always fills it.
   */
  bestBall?: boolean;
  /**
   * Sleeper's playoff_seed_type: 0 a fixed bracket, 1 reseeded every round
   * (confirmed against stored brackets, see lib/power-pulse/simulate.ts).
   * Optional so hand-built rows keep compiling; loadLeague always fills it.
   */
  playoffSeedType?: number;
  /** Sleeper's playoff_type: 0 a toilet bowl losers bracket, 1 a consolation one. */
  playoffType?: number;
  /** Sleeper's settings.divisions. 0 when the league plays none. */
  divisions?: number;
  /** The stored winners bracket (leagues.metadata.brackets.winners). Null until captured. */
  winnersBracket?: SleeperBracketMatch[] | null;
  /** The stored losers bracket (leagues.metadata.brackets.losers). Null until captured. */
  losersBracket?: SleeperBracketMatch[] | null;
};

export type RosterRow = {
  id: string;
  sleeperRosterId: number;
  playerSleeperIds: string[];
  starterSleeperIds: string[];
  reserveSleeperIds: string[];
  taxiSleeperIds: string[];
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  teamName: string;
  /**
   * The Sleeper user who owns this roster, and their avatar id. `teamName`
   * alone used to be the whole identity here, which forced every caller that
   * shows a face or an @handle (the Schedule matchup page, the matchup share
   * card) to re-read `rosters` and `league_users` for two columns this query
   * had already joined. Both are one extra column on reads that happen anyway.
   */
  ownerUserId: string | null;
  ownerHandle: string | null;
  ownerAvatarId: string | null;
  /**
   * Sleeper's settings.division for this roster, read for division seeding.
   * Optional so hand-built rows keep compiling; loadRosters always fills it.
   */
  division?: number | null;
  /**
   * The week this roster was chopped, or null. Sleeper only fills it in a
   * chopped league. Optional for the same reason as `division`.
   */
  eliminatedWeek?: number | null;
};

export type PlayerRow = {
  playerId: string;
  sleeperId: string;
  /** players.slug, for a link to the profile. Optional so hand-built rows keep
   *  compiling; loadPlayers always fills it. */
  slug?: string;
  name: string;
  /** The primary position (players.position). */
  position: PulsePosition;
  team: string | null;
  injuryStatus: string | null;
  depthOrder: number | null;
  /**
   * Every position Sleeper lets him start at (players.eligible_positions,
   * migration 0297). Optional so hand-built rows keep compiling; loadPlayers
   * always fills it. Read by the optimizer only once the IDP switch is on.
   */
  eligible?: readonly string[];
};

/**
 * Every position a League Pulse page may NAME a player at: the six plus the
 * three defender positions. Passed to loadPlayers only by the loaders that
 * resolve names (Schedules, Lineups, the Manager Ledger), never by one that
 * builds a candidate list, so a defender stops rendering as "Unknown player"
 * without being seated or projected anywhere (plan IDP-122).
 */
export const NAMING_POSITIONS: readonly string[] = [...OFFENSE_POSITIONS, ...IDP_POSITIONS];

/**
 * The FF Beacon ids whose projections a page should load. A loader that named
 * defenders with NAMING_POSITIONS uses this so a defender carries a name and
 * no number while the IDP switch is off (or the league starts no defensive
 * slot), and a projection like everyone else once it is on and he can start
 * (`includeDefenders`, from lib/power-pulse/idp-reads.ts loadsDefenders).
 */
export function projectablePlayerIds(
  players: Map<string, PlayerRow>,
  includeDefenders = false,
): string[] {
  const ids = new Set<string>();
  for (const p of players.values()) {
    if (includeDefenders || !isDefender(p.position)) ids.add(p.playerId);
  }
  return [...ids];
}

export type ProjectionRow = {
  playerId: string;
  week: number;
  opponent: string | null;
  /** The team he was on when the row was stored. Absent on hand-built rows. */
  team?: string | null;
  statLine: Record<string, unknown> | null;
  ppr: number | null;
  halfPpr: number | null;
  std: number | null;
  /**
   * Why this row holds the number it holds. "projected" means Sleeper published
   * points with any injury already priced in; "out" means Sleeper scheduled the
   * player a game and published nothing, so the stored zero is a real answer.
   * Optional so a caller constructing rows by hand keeps the old, more
   * conservative behavior: an absent value is treated as "nobody priced this
   * in", and our own injury discount still applies.
   */
  availability?: string | null;
  /** Sleeper's designation captured on this row at sync time. Null when healthy. */
  injuryStatus?: string | null;
};

export type AccuracyRow = {
  playerId: string;
  shrunkMultiplier: number | null;
  beatRate: number | null;
  availabilityRate: number | null;
  ratioStdev: number | null;
  weeksPlayed: number;
};

export type DefenseRow = {
  team: string;
  season: number;
  position: PulsePosition;
  /** Raw audit-trail value. Never change what this means; read the adjusted or shrunk figure instead. */
  multiplier: number;
  /** Opponent-adjusted for the schedule the defense actually faced. Null until the defense-splits calc has re-run since migration 0237. */
  adjustedMultiplier: number | null;
  /** The adjusted multiplier, pulled toward 1.0 by the position's measured signal and by sample size. Null under the same condition as adjustedMultiplier. */
  shrunkMultiplier: number | null;
  gamesSampled: number;
};

function asStringArray(value: Json | null | undefined): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (v): v is string => typeof v === "string" && v.length > 0 && v !== "0",
  );
}

function intOrNull(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === "string") {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * A positive integer, or null.
 *
 * Sleeper writes `playoff_week_start: 0` and omits `playoff_teams` on leagues
 * whose bracket has not been configured, and zero is a value `intOrNull`
 * happily returns, so `?? default` never fired and the league inherited a
 * playoff week of 0. Everything downstream reads that as "the regular season
 * ended before week 1": no weeks get projected, the remaining slate comes back
 * empty, and the league is written off as having no games left rather than
 * scored. Anything at or below zero is an unset field, not a real week.
 */
function positiveIntOrNull(v: unknown): number | null {
  const n = intOrNull(v);
  return n !== null && n > 0 ? n : null;
}

/**
 * Exported so lib/positional-war/load.ts builds its ProjectionRow objects from
 * the exact same coercion this file's own reader uses. Two copies of "what
 * counts as a number here" reading the same table is one copy too many.
 */
export function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Load the league, including the playoff shape the simulation needs. */
export async function loadLeague(
  supabase: ServiceClient,
  leagueRowId: string,
): Promise<LeagueRow | null> {
  const { data, error } = await supabase
    .from("leagues")
    .select(
      "id, sleeper_league_id, name, season, status, roster_positions, scoring_settings, metadata",
    )
    .eq("id", leagueRowId)
    .maybeSingle();
  // A failed read is not a missing league: "league row not found" would be a
  // false answer, so it throws and the caller records an error.
  if (error) throw new Error(`power pulse league load failed: ${error.message}`);
  if (!data) return null;

  const meta = (data.metadata ?? {}) as {
    settings?: Record<string, unknown>;
    brackets?: { winners?: unknown; losers?: unknown };
  };
  const settings = meta.settings ?? {};
  const eliminated = await loadEliminatedWeeks(supabase, leagueRowId, settings);

  return {
    id: data.id,
    sleeperLeagueId: data.sleeper_league_id,
    name: data.name,
    season: Number(data.season),
    status: data.status,
    rosterPositions: asStringArray(data.roster_positions),
    scoringSettings: (data.scoring_settings ?? {}) as ScoringSettings,
    // Sleeper defaults, shared with the status tag and the visible cut line so
    // the three cannot drift. See lib/power-pulse/playoff-defaults.ts.
    playoffTeams: positiveIntOrNull(settings.playoff_teams) ?? DEFAULT_PLAYOFF_TEAMS,
    playoffWeekStart:
      positiveIntOrNull(settings.playoff_week_start) ?? DEFAULT_PLAYOFF_WEEK_START,
    hasPlayoffs: positiveIntOrNull(settings.playoff_week_start) !== null,
    // Zero is a real value here (one week per round) rather than an absent one,
    // so intOrNull, not positiveIntOrNull.
    playoffRoundType: intOrNull(settings.playoff_round_type) ?? 0,
    medianMatch: intOrNull(settings.league_average_match) === 1,
    chopped: isChoppedLeague(settings, eliminated),
    choppedPerWeek: chopsPerWeek(eliminated),
    bestBall: intOrNull(settings.best_ball) === 1,
    // Zero (a fixed bracket, a toilet bowl, no divisions) is the value
    // Sleeper writes on most leagues, and the default for the few that carry
    // no setting at all.
    playoffSeedType: intOrNull(settings.playoff_seed_type) ?? 0,
    playoffType: intOrNull(settings.playoff_type) ?? 0,
    divisions: positiveIntOrNull(settings.divisions) ?? 0,
    winnersBracket: parseBracket(meta.brackets?.winners),
    losersBracket: parseBracket(meta.brackets?.losers),
  };
}

/**
 * Each roster's elimination week (null while alive), for a chopped-type
 * league only. Every other league returns [] without a query, so this costs an
 * ordinary league nothing. The rule for reading the field is eliminatedWeek's.
 */
export async function loadEliminatedWeeks(
  supabase: ServiceClient,
  leagueRowId: string,
  settings: Record<string, unknown>,
): Promise<Array<number | null>> {
  if (Number(settings.type) !== 3) return [];
  const { data, error } = await supabase
    .from("rosters")
    .select("sleeper_roster_id, metadata")
    .eq("league_id", leagueRowId);
  // An empty answer here would read a chopped league as an ordinary one and
  // score it with a bracket.
  if (error) throw new Error(`power pulse elimination load failed: ${error.message}`);
  return (data ?? []).map((row) => {
    const meta = (row.metadata ?? {}) as { settings?: Record<string, unknown> };
    return eliminatedWeek(meta.settings ?? null);
  });
}

/**
 * Chopped leagues only: the rosters still in the league.
 *
 * Its own query rather than one more column on loadRosters, because
 * `metadata` is a fat jsonb blob that every ordinary league would pay to
 * fetch and nothing else in this model reads. lib/faab/league-chopped.ts
 * keeps a reader of the same shape for the same reason. The part that must
 * not be duplicated is the RULE, and that lives in `isAliveRoster`: Sleeper
 * writes 0 into `eliminated` on every roster at league creation, so a falsy
 * zero is a live team rather than one chopped in week zero, and reading it
 * the other way reports a whole league dead before a snap is played.
 */
export async function loadAliveRosterIds(
  supabase: ServiceClient,
  leagueRowId: string,
): Promise<number[]> {
  const { data, error } = await supabase
    .from("rosters")
    .select("sleeper_roster_id, metadata")
    .eq("league_id", leagueRowId);
  // Empty would mean "nobody is alive", which the caller reads as "we do not
  // know" and scores every chopped roster, the dead ones included.
  if (error) throw new Error(`power pulse alive rosters load failed: ${error.message}`);
  const out: number[] = [];
  for (const row of data ?? []) {
    const meta = (row.metadata ?? {}) as { settings?: Record<string, unknown> };
    if (isAliveRoster(meta.settings ?? null)) {
      out.push(Number(row.sleeper_roster_id));
    }
  }
  return out;
}

export async function loadRosters(
  supabase: ServiceClient,
  leagueRowId: string,
): Promise<RosterRow[]> {
  const [rostersRes, usersRes] = await Promise.all([
    supabase
      .from("rosters")
      .select(
        "id, sleeper_roster_id, owner_user_id, player_ids, starter_ids, reserve_ids, taxi_ids, wins, losses, ties, points_for, division:metadata->settings->division, eliminated:metadata->settings->eliminated",
      )
      .eq("league_id", leagueRowId)
      .order("sleeper_roster_id", { ascending: true }),
    supabase
      .from("league_users")
      .select("sleeper_user_id, display_name, team_name, avatar")
      .eq("league_id", leagueRowId),
  ]);
  // A failed rosters read is not a league with no rosters, and a failed users
  // read would rename every team "Team 3" in a cached row.
  if (rostersRes.error) throw new Error(`power pulse rosters load failed: ${rostersRes.error.message}`);
  if (usersRes.error) throw new Error(`power pulse league users load failed: ${usersRes.error.message}`);

  const usersById = new Map(
    (usersRes.data ?? []).map((u) => [u.sleeper_user_id, u]),
  );

  return (rostersRes.data ?? []).map((r) => {
    const user = r.owner_user_id ? usersById.get(r.owner_user_id) : null;
    return {
      id: r.id,
      sleeperRosterId: r.sleeper_roster_id,
      playerSleeperIds: asStringArray(r.player_ids),
      starterSleeperIds: asStringArray(r.starter_ids),
      reserveSleeperIds: asStringArray(r.reserve_ids),
      taxiSleeperIds: asStringArray(r.taxi_ids),
      wins: Number(r.wins ?? 0),
      losses: Number(r.losses ?? 0),
      ties: Number(r.ties ?? 0),
      pointsFor: Number(r.points_for ?? 0),
      teamName:
        user?.team_name || user?.display_name || `Team ${r.sleeper_roster_id}`,
      ownerUserId: r.owner_user_id ?? null,
      ownerHandle: user?.display_name ?? null,
      ownerAvatarId: user?.avatar ?? null,
      division: positiveIntOrNull((r as { division?: unknown }).division),
      eliminatedWeek: eliminatedWeek({
        eliminated: (r as { eliminated?: unknown }).eliminated,
      }),
    };
  });
}

/**
 * Resolve Sleeper ids to FF Beacon players, carrying the injury and depth chart
 * signals that live in players.metadata.sleeper.
 *
 * Matching mirrors lib/league-view-data.ts: external_ids.sleeper first, with a
 * slug-tail fallback for rows whose external id was stripped.
 */
export async function loadPlayers(
  supabase: ServiceClient,
  sleeperIds: string[],
  opts: {
    /**
     * Which primary positions to keep. Defaults to the six offensive ones. A
     * loader that builds candidates passes
     * lib/power-pulse/idp-reads.ts candidatePositions (the six, plus DL, LB
     * and DB once the IDP switch is on in a league that starts them);
     * NAMING_POSITIONS for a loader that only resolves names.
     */
    positions?: readonly string[];
  } = {},
): Promise<Map<string, PlayerRow>> {
  const out = new Map<string, PlayerRow>();
  if (sleeperIds.length === 0) return out;

  const valid = new Set<string>(opts.positions ?? OFFENSE_POSITIONS);

  // PostgREST `.or()` takes a comma-separated filter string, so an id carrying a
  // comma or a parenthesis would rewrite the filter rather than be matched by
  // it. Real Sleeper ids are numeric strings for players and team codes like
  // "BUF" for defenses, so anything outside that alphabet is dropped before it
  // reaches the query.
  const safeIds = sleeperIds.filter((id) => /^[A-Za-z0-9]{1,32}$/.test(id));
  if (safeIds.length === 0) return out;

  // Only the two Sleeper metadata keys this reads, not the whole metadata
  // object (about 1.5 kB a row, every source's raw payload). `->>` gives the
  // injury status as text; `->` keeps depth_chart_order as the JSON number
  // Sleeper sent, so intOrNull sees exactly what it saw before.
  const SELECT =
    "id, slug, first_name, last_name, full_name, position, eligible_positions, team, external_ids, " +
    "injury_status:metadata->sleeper->>injury_status, depth_chart_order:metadata->sleeper->depth_chart_order";

  /** One row as the two queries below return it. */
  type PlayerQueryRow = {
    id: string;
    slug: string;
    first_name: string | null;
    last_name: string | null;
    full_name: string | null;
    position: string | null;
    eligible_positions: string[] | null;
    team: string | null;
    external_ids: unknown;
    injury_status: unknown;
    depth_chart_order: unknown;
  };

  // THE INDEXED LOOKUP FIRST, IN CHUNKS, THEN ONE SLUG FALLBACK FOR WHATEVER IS
  // STILL MISSING.
  //
  // This used to be a single `.or()` per chunk pairing the equality with
  // `slug.like.*-{id}`. A leading-wildcard LIKE cannot use an index, and ONE
  // unindexable branch in an OR forces a sequential scan for the whole
  // predicate: measured on production, a 200-id chunk scanned all of `players`,
  // discarded 2,095,800 join-filter rows and took 398ms. The same 200 ids
  // through idx_players_external_sleeper take 11.8ms. Power Pulse, Positional
  // WAR and the Manager Ledger all make this read.
  //
  // The slug fallback is kept rather than deleted: the slug tail is a real
  // recovery path for a row whose external id was stripped, and removing it
  // would change behavior rather than just its cost. It now runs ONCE for the
  // union of everything the indexed passes missed, instead of once per chunk,
  // so a league needing it pays one scan and a league that does not pays none.
  // On the current corpus it never fires: all 10,480 player rows carry
  // external_ids->>'sleeper'.
  const CHUNK = 200;
  const rows: PlayerQueryRow[] = [];
  const resolved = new Set<string>();

  // Chunks run a few at a time. Results are gathered in chunk order, so the
  // first-row-wins rule below sees rows in the same order a sequential loop
  // would have produced.
  const chunksOf = (ids: string[]) => {
    const out: string[][] = [];
    for (let i = 0; i < ids.length; i += CHUNK) out.push(ids.slice(i, i + CHUNK));
    return out;
  };
  const readChunks = async (column: string, ids: string[]) =>
    (
      await mapWithConcurrency(chunksOf(ids), PLAYER_CHUNK_CONCURRENCY, async (chunk) => {
        const { data, error } = await supabase.from("players").select(SELECT).in(column, chunk);
        if (error) throw new Error(`power pulse player resolve failed: ${error.message}`);
        return (data ?? []) as unknown as PlayerQueryRow[];
      })
    ).flat();

  for (const p of await readChunks("external_ids->>sleeper", safeIds)) {
    rows.push(p);
    const ext = (p.external_ids as Record<string, unknown>) ?? {};
    if (typeof ext.sleeper === "string") resolved.add(ext.sleeper);
  }

  const missing = safeIds.filter((id) => !resolved.has(id));
  if (missing.length > 0) {
    rows.push(...(await readChunks("sleeper_slug_tail", missing)));
  }

  const wanted = new Set(safeIds);
  {
    for (const p of rows) {
      const ext = (p.external_ids as Record<string, unknown>) ?? {};
      const fromExternal = typeof ext.sleeper === "string" ? ext.sleeper : null;
      const tail = (p.slug as string).match(/-(\d+)$/)?.[1] ?? null;
      const sid = fromExternal ?? tail;
      if (!sid || !wanted.has(sid) || out.has(sid)) continue;

      const position = (p.position ?? "").toUpperCase();
      if (!valid.has(position)) continue;

      const meta = { injury_status: p.injury_status, depth_chart_order: p.depth_chart_order };
      out.set(sid, {
        playerId: p.id,
        sleeperId: sid,
        slug: p.slug,
        name:
          p.full_name ??
          (`${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() || p.slug),
        position: position as PulsePosition,
        team: p.team,
        injuryStatus:
          typeof meta.injury_status === "string" &&
          meta.injury_status.length > 0
            ? meta.injury_status
            : null,
        depthOrder: intOrNull(meta.depth_chart_order),
        eligible:
          Array.isArray(p.eligible_positions) && p.eligible_positions.length > 0
            ? p.eligible_positions
            : [position],
      });
    }
  }
  return out;
}

/**
 * Weekly projections for a player set from `fromWeek` forward, optionally
 * stopping at `toWeek`. Paged, because a full league easily exceeds the 1000-row
 * default cap.
 *
 * Paging is keyset on the primary key. An offset walk over an unsorted query is
 * not stable, because Postgres may return rows in a different order per
 * request, so rows get skipped and others repeated. Here a skipped row is a
 * player projected at zero for that week, which quietly drags down his team's
 * score, its projected wins, and the playoff odds that follow from them. The
 * count guard turns a short read into a failed run rather than a plausible
 * looking wrong answer.
 *
 * `toWeek` exists for the callers that want ONE week, not the rest of the
 * season. Filtering in JavaScript after the read looks equivalent and is not:
 * the rows still cross the wire, and sixty players times eighteen weeks clears
 * the PAGE cap, so a single-week question pays for a second keyset round trip
 * plus a count over rows nobody will look at. Measured against the live database
 * for one matchup: 306 rows and 261ms without the ceiling, 16 rows and 1.0ms
 * with it. The parameter is optional and omitting it changes nothing about the
 * query, so Power Pulse, FAAB and Trade Ideas keep the exact reads they had.
 */
/**
 * One chunk's worth of loadProjections: its own count guard, then its own
 * keyset walk. Kept as a standalone function so the outer chunk loop below
 * can run chunks concurrently while the walk inside a single chunk (each
 * page depends on the previous page's cursor) stays exactly as sequential as
 * it always was.
 *
 * `source` is optional and, when omitted, changes nothing about the query:
 * every caller written before lib/projections/read.ts existed keeps reading
 * every source's rows for the window, exactly as before. Once ffbeacon rows
 * exist alongside sleeper's, an unfiltered read would return one row per
 * source per player-week, so lib/projections/read.ts always passes one.
 */
async function loadProjectionsChunk(
  supabase: ServiceClient,
  chunk: string[],
  season: number,
  fromWeek: number,
  toWeek?: number,
  source: string = SLEEPER_SOURCE,
): Promise<ProjectionRow[]> {
  const out: ProjectionRow[] = [];

  let countQ = supabase
    .from("player_weekly_projections")
    .select("id", { count: "exact", head: true })
    .eq("season", season)
    .eq("season_type", "regular")
    .gte("week", fromWeek)
    .in("player_id", chunk);
  // The ceiling has to sit on the count as well as the select. The count is
  // what the completeness guard below compares against, so a count over
  // eighteen weeks and a select over one would fail every run.
  if (toWeek !== undefined) countQ = countQ.lte("week", toWeek);
  countQ = countQ.eq("source", source);
  const { count: expected, error: countErr } = await countQ;
  if (countErr) {
    throw new Error(`power pulse projection count failed: ${countErr.message}`);
  }

  let loaded = 0;
  let cursor: string | null = null;
  for (;;) {
    let q = supabase
      .from("player_weekly_projections")
      .select(
        "id, player_id, week, opponent, team, stat_line, projected_pts_ppr, projected_pts_half_ppr, projected_pts_std, availability, injury_status",
      )
      .eq("season", season)
      .eq("season_type", "regular")
      .gte("week", fromWeek)
      .in("player_id", chunk)
      .order("id", { ascending: true })
      .limit(PAGE);
    if (toWeek !== undefined) q = q.lte("week", toWeek);
    q = q.eq("source", source);
    if (cursor !== null) q = q.gt("id", cursor);
    const { data, error } = await q;
    if (error)
      throw new Error(`power pulse projection load failed: ${error.message}`);
    if (!data || data.length === 0) break;
    for (const row of data) {
      if (!row.player_id) continue;
      out.push({
        playerId: row.player_id,
        week: Number(row.week),
        opponent: row.opponent,
        team: row.team,
        statLine: (row.stat_line as Record<string, unknown> | null) ?? null,
        ppr: numOrNull(row.projected_pts_ppr),
        halfPpr: numOrNull(row.projected_pts_half_ppr),
        std: numOrNull(row.projected_pts_std),
        availability: row.availability,
        injuryStatus: row.injury_status,
      });
    }
    loaded += data.length;
    cursor = data[data.length - 1].id;
    if (data.length < PAGE) break;
  }

  if (expected != null && loaded < expected) {
    throw new Error(
      `power pulse projection load incomplete: read ${loaded} of ${expected} rows for ${chunk.length} players`,
    );
  }
  return out;
}

/**
 * `source` DEFAULTS TO SLEEPER, and that default is a safety net rather than a
 * convenience.
 *
 * It used to be genuinely optional, and an omitted argument applied no filter
 * at all. That was harmless for exactly as long as one source existed. The day
 * `player_weekly_projections` holds an ffbeacon row beside its sleeper one, an
 * unfiltered read returns TWO rows for the same player-week, and the
 * completeness guard inside loadProjectionsChunk cannot notice because its
 * count query was unfiltered too: both numbers double together and the read
 * looks complete. Downstream, a caller keying a Map by player id silently
 * takes whichever row came back last, and one that pushes to an array
 * double-counts the whole universe.
 *
 * Every caller in the codebase now passes a resolved source (see
 * resolveProjectionSourceForWindow in lib/projections/source.ts, and the guard
 * in lib/projections/source-guard.test.ts that keeps it that way). The default
 * exists so that a caller written tomorrow that forgets gets the old, correct,
 * single-source behavior instead of a silently doubled one. Matches
 * loadAccuracy below, which has always defaulted this way.
 */
export async function loadProjections(
  supabase: ServiceClient,
  playerIds: string[],
  season: number,
  fromWeek: number,
  toWeek?: number,
  source: string = SLEEPER_SOURCE,
): Promise<ProjectionRow[]> {
  if (playerIds.length === 0) return [];

  const CHUNK = 150;
  const chunks: string[][] = [];
  for (let i = 0; i < playerIds.length; i += CHUNK) {
    chunks.push(playerIds.slice(i, i + CHUNK));
  }

  // Chunks are independent player-id partitions of the same query shape, so
  // they run concurrently (capped) instead of one after another. Each chunk
  // keeps its own count-then-page walk unchanged, including its own guard,
  // so a short read in one chunk still fails the whole call exactly as
  // before; only the wall-clock ordering across chunks has changed.
  const perChunk = await mapWithConcurrency(
    chunks,
    DB_CHUNK_CONCURRENCY,
    (chunk) => loadProjectionsChunk(supabase, chunk, season, fromWeek, toWeek, source),
  );
  return perChunk.flat();
}

/**
 * Blended, recency-weighted reliability rows for one scoring base, scoped to
 * one projection source.
 *
 * Migration 0240 re-keyed `player_projection_accuracy`'s unique indexes to
 * include `source` for exactly this reason: a multiplier measured against
 * Sleeper's projection is only meaningful applied to Sleeper's projection, and
 * once a `source='ffbeacon'` blended row exists for a player (the first time a
 * played week gets graded), an unfiltered query can return BOTH rows with no
 * ORDER BY, and whichever came back last would silently win. `source` filters
 * that out at the query rather than leaving it to insertion order.
 *
 * Defaults to SLEEPER_SOURCE so every caller written before this parameter
 * existed keeps exactly the behavior it always had. lib/projections/read.ts
 * is the one caller that passes the source it actually resolved, because a
 * reader on the ffbeacon source needs reliability measured against ffbeacon,
 * not against Sleeper.
 */
export async function loadAccuracy(
  supabase: ServiceClient,
  playerIds: string[],
  /**
   * One scoring key, or several merged by player. Defenders are graded on
   * idp123 and nothing else, so an IDP league reads [its own base, "idp123"]
   * and every player still resolves to exactly one row (plan IDP-118). When a
   * player somehow holds rows under two of the keys, the EARLIER key wins.
   */
  scoring: string | readonly string[],
  source: string = SLEEPER_SOURCE,
): Promise<Map<string, AccuracyRow>> {
  const out = new Map<string, AccuracyRow>();
  if (playerIds.length === 0) return out;
  const keys = typeof scoring === "string" ? [scoring] : [...scoring];
  const priority = new Map(keys.map((k, i) => [k, i]));
  const chosen = new Map<string, number>();

  const CHUNK = 300;
  const chunks: string[][] = [];
  for (let i = 0; i < playerIds.length; i += CHUNK) {
    chunks.push(playerIds.slice(i, i + CHUNK));
  }

  // Independent id partitions of one query shape, so they run concurrently
  // (capped) rather than one after another, matching loadProjections above.
  // Positional WAR asks this for 1,083 players, four chunks deep, and paid
  // four serial round trips for what is one wave.
  const perChunk = await mapWithConcurrency(
    chunks,
    DB_CHUNK_CONCURRENCY,
    async (chunk) => {
      const { data, error } = await supabase
        .from("player_projection_accuracy")
        .select(
          "player_id, scoring, shrunk_multiplier, beat_rate, availability_rate, ratio_stdev, weeks_played",
        )
        .in("scoring", keys)
        .eq("source", source)
        .is("season", null)
        .in("player_id", chunk);
      if (error)
        throw new Error(`power pulse accuracy load failed: ${error.message}`);
      return data ?? [];
    },
  );

  for (const data of perChunk) {
    for (const row of data) {
      const rank = priority.get(row.scoring) ?? keys.length;
      const held = chosen.get(row.player_id);
      if (held !== undefined && held <= rank) continue;
      chosen.set(row.player_id, rank);
      out.set(row.player_id, {
        playerId: row.player_id,
        shrunkMultiplier: numOrNull(row.shrunk_multiplier),
        beatRate: numOrNull(row.beat_rate),
        availabilityRate: numOrNull(row.availability_rate),
        ratioStdev: numOrNull(row.ratio_stdev),
        weeksPlayed: Number(row.weeks_played ?? 0),
      });
    }
  }
  return out;
}

/**
 * Opponent-strength splits for whichever candidate seasons the caller passes
 * (see lib/projections/defense-seasons.ts). opponentMultiplier in ./project.ts
 * walks them most recent first and blends the first two that actually have a
 * usable row, weighting the more recent one more heavily.
 */
export async function loadDefenseSplits(
  supabase: ServiceClient,
  /**
   * One scoring key, or several merged. The map is keyed team|season|position
   * and the defender positions exist only under idp123, so [the league's base,
   * "idp123"] fills both halves without a collision (plan IDP-118).
   */
  scoring: string | readonly string[],
  seasons: number[],
): Promise<Map<string, DefenseRow>> {
  const out = new Map<string, DefenseRow>();
  if (seasons.length === 0) return out;
  const keys = typeof scoring === "string" ? [scoring] : [...scoring];

  // An IDP league over three seasons is already close to 1000 rows, so this
  // pages, ordered by the full primary key. A failed page throws, as before.
  const data = await fetchAllRows("power pulse defense splits", (from, to) =>
    supabase
      .from("nfl_defense_vs_position")
      .select(
        "team, season, position, multiplier, adjusted_multiplier, shrunk_multiplier, games_sampled",
      )
      .in("scoring", keys)
      .in("season", seasons)
      .order("team", { ascending: true })
      .order("season", { ascending: true })
      .order("position", { ascending: true })
      .order("scoring", { ascending: true })
      .range(from, to),
  );

  for (const row of data) {
    out.set(`${row.team}|${row.season}|${row.position}`, {
      team: row.team,
      season: Number(row.season),
      position: row.position as PulsePosition,
      multiplier: Number(row.multiplier),
      adjustedMultiplier: numOrNull(row.adjusted_multiplier),
      shrunkMultiplier: numOrNull(row.shrunk_multiplier),
      gamesSampled: Number(row.games_sampled ?? 0),
    });
  }
  return out;
}

export type DefenseRank = {
  /** 1 = allows the most fantasy points to the position, the easiest matchup. */
  rank: number;
  /** Defenses ranked for this position and season. */
  of: number;
};

/** One row of the pure ranking input: the figure rankDefenseRows sorts on. */
export type DefenseRankInput = {
  team: string;
  position: PulsePosition;
  /**
   * The same multiplier opponentMultiplier (./project.ts) would apply for this
   * team and position: shrunk when a shrunk figure exists, raw otherwise. That
   * function reads `row.shrunkMultiplier ?? row.multiplier` under the default
   * `settings.opponent.useAdjusted`, so ranking on that same figure means the
   * "{opponent} allows the {nth}-most points to {position plural}" reason
   * sentence describes the exact number already bent the player's own
   * projection. This deliberately does NOT read the table's own
   * `generosity_rank` column: that column ranks on
   * `adjusted_points_allowed_per_game`, a different (and un-shrunk) figure the
   * projection path never applies to a player's points, so a reason built from
   * it could point one way while the number on the card moved the other.
   */
  effectiveMultiplier: number;
};

/**
 * Pure ranking core, so the test exercises it with a fixture and no database.
 *
 * Rank 1 = the highest effectiveMultiplier for the position, i.e. the defense
 * allowing the MOST fantasy points relative to the position average, the
 * softest matchup. Ties are broken by team code so the order is stable and
 * deterministic rather than dependent on read order.
 */
export function rankDefenseRows(
  rows: DefenseRankInput[],
): Map<string, DefenseRank> {
  const out = new Map<string, DefenseRank>();
  const byPosition = new Map<PulsePosition, DefenseRankInput[]>();
  for (const row of rows) {
    const list = byPosition.get(row.position) ?? [];
    list.push(row);
    byPosition.set(row.position, list);
  }
  for (const [position, list] of byPosition) {
    const sorted = [...list].sort((a, b) => {
      if (b.effectiveMultiplier !== a.effectiveMultiplier) {
        return b.effectiveMultiplier - a.effectiveMultiplier;
      }
      return a.team.localeCompare(b.team);
    });
    sorted.forEach((row, i) => {
      out.set(`${row.team}|${position}`, { rank: i + 1, of: sorted.length });
    });
  }
  return out;
}

/**
 * Rank within one season and scoring base of every defense's strength against
 * every position, for the start/sit matchup reason sentence (section 2.6 of
 * the who-should-i-start plan). Keyed `${team}|${position}`, matching the
 * `${team}|${season}|${position}` convention loadDefenseSplits uses one
 * segment narrower, since this reader is already scoped to one season.
 *
 * A failed read degrades to an empty Map rather than throwing, matching
 * loadCompletedResults above: this feeds one optional reason sentence on a
 * start/sit card, not a required number, so a start/sit board must still
 * render without it.
 */
export async function loadDefenseRanks(
  supabase: ServiceClient,
  scoring: string,
  season: number,
): Promise<Map<string, DefenseRank>> {
  const { data, error } = await supabase
    .from("nfl_defense_vs_position")
    .select("team, position, multiplier, shrunk_multiplier")
    .eq("scoring", scoring)
    .eq("season", season);
  if (error || !data) return new Map();

  return rankDefenseRows(
    data.map((row) => ({
      team: row.team,
      position: row.position as PulsePosition,
      effectiveMultiplier: numOrNull(row.shrunk_multiplier) ?? Number(row.multiplier),
    })),
  );
}

/** The head-to-head slate, plus the set lineup Sleeper has on file per week. */
export async function loadSchedule(
  supabase: ServiceClient,
  leagueRowId: string,
  season: number,
): Promise<{
  weeks: ScheduleWeek[];
  setLineups: Map<string, string[]>;
}> {
  const { data, error } = await supabase
    .from("league_matchups")
    .select("week, sleeper_roster_id, matchup_id, is_final, starter_ids")
    .eq("league_id", leagueRowId)
    .eq("season", season)
    .order("week", { ascending: true });
  if (error)
    throw new Error(`power pulse schedule load failed: ${error.message}`);

  const byWeek = new Map<
    number,
    { matchups: Map<number, number[]>; isFinal: boolean }
  >();
  const setLineups = new Map<string, string[]>();

  for (const row of data ?? []) {
    const week = Number(row.week);
    const rosterId = Number(row.sleeper_roster_id);
    setLineups.set(`${week}|${rosterId}`, asStringArray(row.starter_ids));

    if (row.matchup_id === null || row.matchup_id === undefined) continue;
    const entry = byWeek.get(week) ?? {
      matchups: new Map<number, number[]>(),
      isFinal: false,
    };
    const list = entry.matchups.get(Number(row.matchup_id)) ?? [];
    list.push(rosterId);
    entry.matchups.set(Number(row.matchup_id), list);
    entry.isFinal = entry.isFinal || Boolean(row.is_final);
    byWeek.set(week, entry);
  }

  const weeks: ScheduleWeek[] = [];
  for (const [week, entry] of [...byWeek.entries()].sort(
    (a, b) => a[0] - b[0],
  )) {
    const opponents = new Map<number, number>();
    for (const pair of entry.matchups.values()) {
      if (pair.length !== 2) continue;
      opponents.set(pair[0], pair[1]);
      opponents.set(pair[1], pair[0]);
    }
    weeks.push({ week, opponents, isFinal: entry.isFinal });
  }
  return { weeks, setLineups };
}

/**
 * Actual weekly results for the current season, used by the form component.
 * Reads points straight off league_matchups so it reflects the league's own
 * scoring exactly, with no re-derivation. The sync stores a score Sleeper never
 * gave as 0, so the raw values in metadata decide: a row with neither points nor
 * a commissioner's override is left out.
 */
export async function loadCompletedResults(
  supabase: ServiceClient,
  leagueRowId: string,
  season: number,
): Promise<Map<number, { week: number; points: number }[]>> {
  const out = new Map<number, { week: number; points: number }[]>();
  const { data, error } = await supabase
    .from("league_matchups")
    .select(
      "week, sleeper_roster_id, points, is_final, raw_points:metadata->points, custom_points:metadata->custom_points",
    )
    .eq("league_id", leagueRowId)
    .eq("season", season)
    .eq("is_final", true)
    .order("week", { ascending: true });
  // Empty would switch the form component off for every team and cache that.
  if (error) throw new Error(`power pulse results load failed: ${error.message}`);
  for (const row of data ?? []) {
    if ((row.raw_points ?? null) === null && (row.custom_points ?? null) === null) continue;
    const rosterId = Number(row.sleeper_roster_id);
    const list = out.get(rosterId) ?? [];
    list.push({ week: Number(row.week), points: Number(row.points ?? 0) });
    out.set(rosterId, list);
  }
  return out;
}

/**
 * The live week, once its first game has kicked off: each roster's set
 * lineup (positional, placeholders kept, the way Sleeper stores it) and the
 * points its players have scored so far, plus the NFL teams whose game has
 * started and those whose game is over. No final whistle is stored, so a game
 * counts as over GAME_LENGTH_MS after kickoff, as it does on the Schedule page.
 *
 * Null when no game of the week has kicked off yet, so the engine projects
 * the week exactly as before. Kickoffs come from the stored game lines
 * (nfl_game_odds.kickoff_at), the same source the Lineups page locks players
 * by. Throws on a failed read: a live week read as "nothing played" would
 * project points that are already on the board.
 */
export async function loadLiveWeek(
  supabase: ServiceClient,
  leagueRowId: string,
  season: number,
  week: number,
  nowMs: number = Date.now(),
): Promise<LiveWeekData | null> {
  const { data: games, error: gamesErr } = await supabase
    .from("nfl_game_odds")
    .select("home_team, away_team, kickoff_at")
    .eq("season", season)
    .eq("season_type", "regular")
    .eq("week", week);
  if (gamesErr) throw new Error(`power pulse kickoff load failed: ${gamesErr.message}`);

  const kickoffByTeam = new Map<string, number>();
  for (const g of games ?? []) {
    const at = g.kickoff_at ? Date.parse(g.kickoff_at) : NaN;
    if (!Number.isFinite(at)) continue;
    for (const team of [g.home_team, g.away_team]) {
      const prior = kickoffByTeam.get(team);
      if (prior === undefined || at < prior) kickoffByTeam.set(team, at);
    }
  }
  const startedTeams = new Set<string>();
  const finishedTeams = new Set<string>();
  for (const [team, at] of kickoffByTeam) {
    if (at <= nowMs) startedTeams.add(team);
    if (at + GAME_LENGTH_MS <= nowMs) finishedTeams.add(team);
  }
  if (startedTeams.size === 0) return null;

  const { data, error } = await supabase
    .from("league_matchups")
    .select("sleeper_roster_id, starter_ids, player_points")
    .eq("league_id", leagueRowId)
    .eq("season", season)
    .eq("week", week);
  if (error) throw new Error(`power pulse live week load failed: ${error.message}`);

  const rosters = new Map<number, { starters: string[]; points: Map<string, number> }>();
  for (const row of data ?? []) {
    const starters = Array.isArray(row.starter_ids)
      ? (row.starter_ids as unknown[]).map((id) => (typeof id === "string" ? id : ""))
      : [];
    const points = new Map<string, number>();
    const raw = row.player_points;
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      for (const [sid, value] of Object.entries(raw as Record<string, unknown>)) {
        const n = Number(value);
        if (Number.isFinite(n)) points.set(sid, n);
      }
    }
    rosters.set(Number(row.sleeper_roster_id), { starters, points });
  }
  return { week, startedTeams, finishedTeams, rosters };
}

/** What loadLiveWeek returns; the engine's `live` input. */
export type LiveWeekData = {
  week: number;
  /** NFL teams whose game this week has kicked off. */
  startedTeams: Set<string>;
  /** The started teams whose game is over. The rest are still playing. */
  finishedTeams: Set<string>;
  /** Per Sleeper roster id: the set lineup and the points scored so far. */
  rosters: Map<number, { starters: string[]; points: Map<string, number> }>;
};

/**
 * When the projection sync last wrote the week a league is scored from, for
 * the cache version. A new sync changes the numbers every team is built on,
 * so a row computed before it is stale. Null past the last week.
 */
export async function loadProjectionStamp(
  supabase: ServiceClient,
  source: string,
  season: number,
  week: number,
): Promise<string | null> {
  if (week > 18) return null;
  const { data, error } = await supabase
    .from("player_weekly_projections")
    .select("updated_at")
    .eq("source", source)
    .eq("season_type", "regular")
    .eq("season", season)
    .eq("week", week)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`power pulse projection stamp load failed: ${error.message}`);
  if (!data?.updated_at) return null;
  const ms = Date.parse(data.updated_at);
  return Number.isFinite(ms) ? ms.toString(36) : null;
}
