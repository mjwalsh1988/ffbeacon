import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  loadAccuracy,
  loadDefenseSplits,
  loadLeague,
  loadPlayers,
  loadProjections,
  loadRosters,
  loadSchedule,
  type AccuracyRow,
  type DefenseRow,
  type LeagueRow,
  type PlayerRow,
  type ProjectionRow,
  type RosterRow,
} from "@/lib/power-pulse/load";
import { loadWeekKickoffs } from "@/lib/power-pulse/live-window";
import { lastLeagueWeek, regularSeasonOver } from "@/lib/power-pulse/simulate";
import { loadPowerPulseSettings } from "@/lib/power-pulse/settings";
import { idpEnabledFrom } from "@/lib/power-pulse/default-settings";
import { idpReadsFor, scoringKeysArg, type IdpReads } from "@/lib/power-pulse/idp-reads";
import type { PowerPulseSettings } from "@/lib/power-pulse/default-settings";
import type { ScheduleWeek } from "@/lib/power-pulse/types";
import type { WeeklyDistribution } from "@/lib/power-pulse/what-if";
import { closestScoringBase } from "@/lib/league-scoring";
import { resolveCurrentWeek } from "@/lib/league-matchups";
import { getNflState } from "@/lib/sleeper";
import { powerPulseRowAgedOut, resolvePowerPulseCacheVersion } from "@/lib/league-power-pulse";
import { defenseSeasonsFor } from "@/lib/projections/defense-seasons";
import { resolveProjectionSourceForWindow } from "@/lib/projections/source";
import {
  loadTradeFinderLeague,
  type RosterIdentity,
  type TradeFinderLeague,
} from "@/lib/trade-finder-data";
import { PROJECTION_SOURCES } from "@/lib/projections/source-constants";

/**
 * Everything one trade evaluation needs, read once.
 *
 * THE EXPENSIVE DECISION IN THIS FILE, and the reason it is not simply a copy of
 * lib/faab/league-faab.ts's load:
 *
 *   To turn "your lineup gains 4.3 points a week" into "your playoff odds go
 *   from 41 to 58 percent", the season simulation needs a weekly scoring
 *   distribution for EVERY team in the league, not just the two trading. FAAB
 *   gets those by projecting every rostered player in the league and building
 *   every team's optimal lineup for every remaining week. In a twelve team
 *   dynasty league that is around 350 players, eighteen weeks, and 216 exact
 *   lineup fills, before the trade is even considered.
 *
 *   Power Pulse already computed exactly that and stored it.
 *   `league_power_pulse_cache.weekly` holds `{week, mean, sigma}` per roster,
 *   from the same optimal-lineup model, refreshed on the same page load. So the
 *   ten teams NOT in the trade are read rather than recomputed, and only the two
 *   teams whose rosters actually change get projected. That is roughly 60
 *   players instead of 350, and 4 lineup fills per week instead of 12.
 *
 *   The two involved teams use OUR freshly computed baseline on BOTH sides of
 *   the before/after comparison, never the cached one. Mixing a cached baseline
 *   with a recomputed post-trade lineup would attribute every difference between
 *   the two computations to the trade, which is how a deal that changes nothing
 *   ends up reporting a swing in playoff odds.
 *
 *   When the cache is missing or too thin, the odds are reported as unavailable
 *   rather than simulated against a league we half know. `gaps.simulation` is
 *   what says so, and the surface prints a sentence instead of a number.
 *
 * Values, ages, pick prices, team status, and the format and source context all
 * come from `loadTradeFinderLeague`, which is the same read the suggestion
 * engine uses. That is deliberate: a built trade and a suggested trade are then
 * priced identically by construction rather than by two code paths agreeing.
 */

type ServiceClient = SupabaseClient<Database>;
type AnyClient =
  | SupabaseClient<Database>
  | Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export type TradeImpactWorld = {
  finder: TradeFinderLeague;
  league: LeagueRow;
  rosters: RosterRow[];
  /** Keyed by Sleeper player id. */
  players: Map<string, PlayerRow>;
  /** Keyed by `${ffBeaconPlayerId}|${week}`. */
  projections: Map<string, ProjectionRow>;
  /** Keyed by FF Beacon player id. */
  accuracy: Map<string, AccuracyRow>;
  defense: Map<string, DefenseRow>;
  defenseSeasons: number[];
  settings: PowerPulseSettings;
  /**
   * What the IDP switch decided for this league (plan R-25, IDP-311): the slot
   * map every fill uses, and whether defenders are projected at all.
   */
  idpReads: IdpReads;
  schedule: ScheduleWeek[];
  /** Unplayed regular-season weeks, ascending. Empty means no season left. */
  remainingWeeks: number[];
  currentWeek: number;
  /**
   * Cached weekly distributions per Sleeper roster id, from Power Pulse. Missing
   * or short entries are what drives `gaps.simulation`.
   */
  cachedWeekly: Map<number, WeeklyDistribution>;
  /**
   * True when Power Pulse cache rows were left out of `cachedWeekly` because a
   * different projection source built them than the one the involved teams are
   * projected on. The simulation is then unavailable for that reason, not for
   * lack of games, and a surface explaining the gap can say so.
   */
  cachedWeeklySourceMismatch: boolean;
  /**
   * True when rows on the right source were left out because they are no
   * longer current: an older cache version, or past the freshness rule.
   */
  cachedWeeklyOutOfDate: boolean;
};

export type LoadTradeImpactResult =
  | { ok: true; world: TradeImpactWorld }
  | { ok: false; error: string };

type CachedWeeklyEntry = {
  week?: unknown;
  mean?: unknown;
  sigma?: unknown;
};

function finiteOrNull(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Which projection source built a Power Pulse cache row, read off its
 * `model_version`.
 *
 * lib/league-power-pulse.ts powerPulseCacheModelVersion writes that column as
 * `${modelVersion}:${projectionSource}`, then optionally `:${leagueFingerprint}`
 * and `@${projectionStamp}`, so the source is the segment after the model
 * version that names a projection source. A row written before the source was
 * folded in has none and returns null: nothing on it says which engine produced
 * it, so it is treated as unknown rather than assumed to be Sleeper.
 */
export function cachedWeeklySource(modelVersion: string | null | undefined): string | null {
  if (typeof modelVersion !== "string") return null;
  for (const segment of modelVersion.split(":").slice(1)) {
    const name = segment.split("@")[0];
    const source = PROJECTION_SOURCES.find((slug) => slug === name);
    if (source) return source;
  }
  return null;
}

/**
 * Read every roster's weekly scoring distribution out of the Power Pulse cache,
 * plus how many rows were declined because a different projection engine built
 * them.
 *
 * One query, no joins beyond the roster id. A roster whose row is absent simply
 * is not in the map, and the caller decides what an incomplete league means
 * rather than this function inventing a distribution for the gap.
 *
 * WHY THE SOURCE CHECK. A trade evaluation projects the two involved teams on
 * the projection source resolved NOW and reads everyone else from this cache.
 * The cache can lag a flip of that source by up to its 12-hour TTL (the next
 * league view rescores it; nothing else does). Mixing the two would simulate a
 * season in which two teams are scored by one engine and ten by another, and
 * the difference between the engines would be reported as the trade. So with
 * `expectedSource` given, a row built by any other source (or by an unknown
 * one) is left out, the league reads as not fully covered, and the simulation
 * is reported unavailable instead of computed against a mixed league.
 *
 * WHY THE FRESHNESS CHECK. With `current` given, a row is used only when Power
 * Pulse itself would still call it current: the full cache version matches and
 * the row has not aged out. A league last scored weeks ago must not print old
 * odds as today's. This read never starts a recompute.
 */
export async function readCachedWeekly(
  supabase: AnyClient,
  leagueRowId: string,
  season: number,
  expectedSource?: string,
  current?: {
    version: string;
    currentWeek: number;
    rostersChangedAt: string | null;
    /** loadWeekKickoffs for the current week. Null when it could not be read. */
    kickoffs: readonly number[] | null;
  },
): Promise<{
  weekly: Map<number, WeeklyDistribution>;
  mismatchedSource: number;
  outOfDate: number;
}> {
  const out = new Map<number, WeeklyDistribution>();
  let mismatchedSource = 0;
  let outOfDate = 0;

  const { data, error } = await supabase
    .from("league_power_pulse_cache")
    .select(
      "roster_id, weekly, model_version, generated_at, through_week, rosters!inner(sleeper_roster_id)",
    )
    .eq("league_id", leagueRowId)
    .eq("season", season);
  if (error || !data) return { weekly: out, mismatchedSource, outOfDate };

  for (const row of data) {
    if (
      expectedSource !== undefined &&
      cachedWeeklySource((row as { model_version?: string | null }).model_version) !== expectedSource
    ) {
      mismatchedSource += 1;
      continue;
    }
    if (
      current !== undefined &&
      (row.model_version !== current.version ||
        powerPulseRowAgedOut(
          row,
          current.currentWeek,
          current.rostersChangedAt,
          current.kickoffs,
        ))
    ) {
      outOfDate += 1;
      continue;
    }
    const joined = (row as { rosters?: { sleeper_roster_id?: unknown } }).rosters;
    const rosterId = finiteOrNull(joined?.sleeper_roster_id);
    if (rosterId === null) continue;

    const weekly = Array.isArray(row.weekly) ? (row.weekly as CachedWeeklyEntry[]) : [];
    const dist: WeeklyDistribution = new Map();
    for (const entry of weekly) {
      const week = finiteOrNull(entry?.week);
      const mean = finiteOrNull(entry?.mean);
      if (week === null || mean === null) continue;
      const sigma = finiteOrNull(entry?.sigma) ?? 0;
      dist.set(Math.trunc(week), { mean, sigma });
    }
    if (dist.size > 0) out.set(Math.trunc(rosterId), dist);
  }

  return { weekly: out, mismatchedSource, outOfDate };
}

/**
 * When the league sync last saw a roster change. The column is read through an
 * untyped view, as lib/league-pulse.ts does, and any failure reads as "no
 * change on record", which leaves the other freshness checks in charge.
 */
export async function readRostersChangedAt(
  supabase: ServiceClient,
  leagueRowId: string,
): Promise<string | null> {
  const { data, error } = await (supabase as unknown as SupabaseClient)
    .from("leagues")
    .select("rosters_changed_at")
    .eq("id", leagueRowId)
    .maybeSingle();
  if (error || !data) return null;
  const value = (data as { rosters_changed_at?: unknown }).rosters_changed_at;
  return typeof value === "string" ? value : null;
}

/**
 * The weekly distributions alone, for callers that do not report a mismatch.
 * Pass `expectedSource` whenever the caller projects anything itself, for the
 * reason on readCachedWeekly.
 */
export async function loadCachedWeekly(
  supabase: AnyClient,
  leagueRowId: string,
  season: number,
  expectedSource?: string,
): Promise<Map<number, WeeklyDistribution>> {
  return (await readCachedWeekly(supabase, leagueRowId, season, expectedSource)).weekly;
}

/**
 * The weeks a trade can still be priced on: the unplayed regular season weeks,
 * or, once that is over, the playoff weeks left in this league's own bracket for
 * a team that is still alive. None for a finished season.
 */
export function priceableWeeks(input: {
  seasonComplete?: boolean;
  seasonDone?: boolean;
  league: {
    chopped?: boolean;
    playoffWeekStart: number;
    playoffTeams?: number;
    playoffRoundType?: number;
    hasPlayoffs?: boolean;
  };
  schedule: ReadonlyArray<{ week: number; isFinal: boolean }>;
  currentWeek: number;
  teamCount: number;
}): number[] {
  const { league, schedule, currentWeek } = input;
  // A finished season has nothing left to play, whatever the stored weeks say.
  if (input.seasonComplete) return [];
  const noPlayoffs = league.hasPlayoffs === false;
  const regular = schedule
    .filter((w) => !w.isFinal && w.week >= currentWeek)
    .filter((w) => noPlayoffs || w.week < league.playoffWeekStart)
    .map((w) => w.week)
    .sort((a, b) => a - b);
  if (noPlayoffs) return regular;
  const regularOver = regularSeasonOver(league.playoffWeekStart, currentWeek, schedule);
  if (regular.length > 0 || input.seasonDone || league.chopped || !regularOver) return regular;
  const first = Math.max(currentWeek, league.playoffWeekStart);
  const last = lastLeagueWeek(league, input.teamCount);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i);
}

/**
 * Load the world for one league's trade evaluation.
 *
 * `involvedRosterIds` narrows the projection read to the teams whose rosters
 * change. Everything else comes from the cache, for the reason in the header.
 * Pass both sides' Sleeper roster ids.
 */
export async function loadTradeImpactWorld(
  supabase: AnyClient,
  admin: ServiceClient,
  params: {
    sleeperLeagueId: string;
    sourceSlug: string | null;
    identity: RosterIdentity;
    involvedRosterIds: number[];
    /**
     * A league the caller has ALREADY read.
     *
     * The Trade Ideas page loads it for the builder, the rail, and the identity
     * resolution before it knows whether the URL even carries a proposal. Left
     * to itself this function would read it a second time on every evaluated
     * request: same query, same answer, twice the work on the hot path. The
     * server action has nothing to hand over and passes nothing, which is the
     * behavior this parameter defaults to.
     */
    finder?: TradeFinderLeague | null;
  },
): Promise<LoadTradeImpactResult> {
  const finder =
    params.finder ??
    (await loadTradeFinderLeague(supabase, {
      sleeperLeagueId: params.sleeperLeagueId,
      sourceSlug: params.sourceSlug,
      identity: params.identity,
    }));
  if (!finder) {
    return {
      ok: false,
      error: "We cannot price trades in this league yet. See the Overview tab.",
    };
  }

  const league = await loadLeague(admin, finder.leagueRowId);
  if (!league) return { ok: false, error: "We do not have this league synced yet." };

  const [settings, nflState, rosters] = await Promise.all([
    loadPowerPulseSettings(admin),
    getNflState(),
    loadRosters(admin, finder.leagueRowId),
  ]);
  if (rosters.length < 2) {
    return { ok: false, error: "This league has fewer than two rosters stored." };
  }

  const currentWeek = resolveCurrentWeek(nflState, league.season, league.playoffWeekStart);
  // Unknown week: no projection against a guess (LPI-T02).
  if (currentWeek === null) {
    return { ok: false, error: "Sleeper did not tell us the current week. Try again shortly." };
  }

  // Only the teams whose rosters change get projected. See the header.
  const involved = new Set(params.involvedRosterIds);
  const involvedRosters = rosters.filter((r) => involved.has(r.sleeperRosterId));
  if (involvedRosters.length !== involved.size) {
    return { ok: false, error: "One of those teams is not in this league." };
  }

  const sleeperIds = Array.from(
    new Set(
      involvedRosters.flatMap((r) => [
        ...r.playerSleeperIds,
        ...r.starterSleeperIds,
        ...r.reserveSleeperIds,
        ...r.taxiSleeperIds,
      ]),
    ),
  );
  const scoringBase = closestScoringBase(league.scoringSettings);
  // The IDP switch, read once (plan R-25). Off, or a league with no defensive
  // slot: the offense list and one scoring key, the reads this always made.
  const idpReads = idpReadsFor(idpEnabledFrom(settings), league.rosterPositions, scoringBase);
  const players = await loadPlayers(admin, sleeperIds, {
    positions: idpReads.candidatePositions,
  });
  const playerIds = Array.from(new Set([...players.values()].map((p) => p.playerId)));

  const defenseSeasons = defenseSeasonsFor(league.season);

  // The projection source is resolved, never assumed. See
  // resolveProjectionSourceForWindow in lib/projections/source.ts: it makes no
  // query while the FF Beacon projection engine is disabled, and the day it is
  // enabled this surface moves onto our own numbers with every other one
  // instead of being the odd screen still quoting Sleeper's.
  const projectionSource = await resolveProjectionSourceForWindow({
    supabase: admin,
    season: league.season,
    fromWeek: currentWeek,
    settings: settings.beaconProjections,
  });

  const [cacheVersion, rostersChangedAt, kickoffs] = await Promise.all([
    resolvePowerPulseCacheVersion(admin, league, settings, currentWeek),
    readRostersChangedAt(admin, finder.leagueRowId),
    loadWeekKickoffs(admin, league.season, currentWeek),
  ]);

  const [projectionRows, accuracy, defense, schedule, cached] = await Promise.all([
    loadProjections(admin, playerIds, league.season, currentWeek, undefined, projectionSource),
    loadAccuracy(admin, playerIds, scoringKeysArg(idpReads), projectionSource),
    loadDefenseSplits(admin, scoringKeysArg(idpReads), defenseSeasons),
    loadSchedule(admin, finder.leagueRowId, league.season),
    // Only rows built on the SAME source the two involved teams are projected
    // on and still current. See readCachedWeekly.
    readCachedWeekly(admin, finder.leagueRowId, league.season, projectionSource, {
      version: cacheVersion,
      currentWeek,
      rostersChangedAt,
      kickoffs,
    }),
  ]);
  const cachedWeekly = cached.weekly;
  if (cached.mismatchedSource > 0) {
    console.warn(
      `[trade-impact] league ${finder.leagueRowId}: ${cached.mismatchedSource} Power Pulse cache row(s) were built on a projection source other than ${projectionSource}; the season simulation is withheld until the league rescores`,
    );
  }

  if (cached.outOfDate > 0) {
    console.warn(
      `[trade-impact] league ${finder.leagueRowId}: ${cached.outOfDate} Power Pulse cache row(s) are out of date; the season simulation is withheld until the league rescores`,
    );
  }

  // Keyed for O(1) lookup by the engine, which asks per player per week and
  // would otherwise scan a few thousand rows for each of them.
  const projections = new Map<string, ProjectionRow>();
  for (const row of projectionRows) {
    projections.set(`${row.playerId}|${row.week}`, row);
  }

  const remainingWeeks = priceableWeeks({
    seasonComplete: finder.seasonComplete,
    seasonDone: finder.seasonDone,
    league,
    schedule: schedule.weeks,
    currentWeek,
    teamCount: rosters.length,
  });

  return {
    ok: true,
    world: {
      finder,
      league,
      rosters,
      players,
      projections,
      accuracy,
      defense,
      defenseSeasons,
      settings,
      idpReads,
      schedule: schedule.weeks,
      remainingWeeks,
      currentWeek,
      cachedWeekly,
      cachedWeeklySourceMismatch: cached.mismatchedSource > 0,
      cachedWeeklyOutOfDate: cached.outOfDate > 0,
    },
  };
}
