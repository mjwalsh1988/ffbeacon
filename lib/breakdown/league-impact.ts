/**
 * "Which of these two actually helps MY team?"
 *
 * A generic comparison answers who is the better player. It cannot answer the
 * question a manager is really asking, because two players with near-identical
 * value can do completely different things to one specific roster. A third
 * running back who never cracks your lineup is worth nothing to you this year;
 * a boring tight end who displaces a replacement-level starter for nine weeks is
 * worth a lot. The gap between those two answers is the whole point of this file.
 *
 * The method is the one the FAAB calculator already uses, run twice:
 *   1. Project every roster in the league under the league's OWN scoring.
 *   2. Build the reader's optimal lineup for every remaining week as it stands.
 *   3. Add candidate A, rebuild, measure. Then the same for candidate B.
 *   4. Simulate the season three times (as-is, with A, with B) for playoff odds.
 *
 * READ ONLY, ALWAYS. This is a hypothetical about a roster that does not exist.
 * It never writes, never stamps the Power Pulse cache, and never syncs matchups.
 * A league with no stored schedule loses playoff odds and says so, rather than
 * reaching out to Sleeper from a comparison tool.
 *
 * SHARED WORK, TWO TO EIGHT CANDIDATES. Every candidate is measured against the
 * same projected league, so the expensive half (loading and projecting every
 * roster, and the "before" simulation) happens exactly once regardless of how
 * many players the reader put on the board. Only the lineup swap and the
 * candidate's own simulations are per-candidate, and those run independently of
 * each other: each one reads only the shared context built above and touches no
 * state another candidate's computation could see, so `Promise.all` runs the
 * whole batch as one wave instead of awaiting them one at a time. (Node is
 * single-threaded, so this is not multi-core parallelism; it is the same
 * "no candidate serializes behind another" property the group Beacon Breakdown
 * loader already relies on for its own N-sided reads.)
 */

import { isDefender } from "@/lib/site";
import { normalizeEspnTeam } from "@/lib/nfl-odds";
import { alignedStartingSlots } from "@/lib/league-schedule/slots";
import { expectedTotal, GAME_LENGTH_MS, sideState } from "@/lib/league-schedule/win-chance";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { closestScoringBase, describeLeagueScoring } from "@/lib/league-scoring";
import { resolveLiveWeek } from "@/lib/live-week";
import {
  loadAccuracy,
  loadDefenseSplits,
  loadLeague,
  loadPlayers,
  loadProjections,
  loadRosters,
  loadSchedule,
  type AccuracyRow,
  type PlayerRow,
  type ProjectionRow,
  type RosterRow,
} from "@/lib/power-pulse/load";
import { projectPlayerWeek, reliabilityMultiplier } from "@/lib/power-pulse/project";
import { loadPowerPulseSettings, type PowerPulseSettings } from "@/lib/power-pulse/settings";
import { leagueSimOptions, simulateSeason } from "@/lib/power-pulse/simulate";
import { buildSimTeams, whatIfRosters } from "@/lib/power-pulse/what-if";
import {
  buildOptimalLineup,
  lineupSigma,
  pulseEligibility,
  startingSlots,
  type LineupCandidate,
} from "@/lib/power-pulse/lineup";
import { idpEnabledFrom } from "@/lib/power-pulse/default-settings";
import { idpReadsFor, scoringKeysArg } from "@/lib/power-pulse/idp-reads";
import { computeLineupSwap, type CandidateWeek, type LockedWeek } from "@/lib/faab/marginal";
import { rosterIsFull } from "@/lib/faab/roster";
import { defenseSeasonsFor } from "@/lib/projections/defense-seasons";
import { resolveProjectionSourceForWindow } from "@/lib/projections/source";
import { MIN_START_SIT_PLAYERS, MAX_START_SIT_PLAYERS } from "@/lib/start-sit/types";
import type { LeagueImpact } from "./metrics";

type ServiceClient = SupabaseClient<Database>;

/**
 * Monte Carlo runs for the odds delta.
 *
 * Three simulations run per comparison rather than the usual two, so this is
 * deliberately lighter than the Power Pulse page's own count. The seed is fixed
 * (shared with Power Pulse) so the same comparison always returns the same odds
 * instead of drifting on every refresh.
 */
const SIMULATION_RUNS = 2000;

export type LeagueImpactInput = {
  leagueRowId: string;
  sleeperRosterId: number;
  /**
   * Sleeper ids of the players being compared, two to eight, in board order.
   * A pairwise comparison is simply the N-of-2 case: nothing below branches on
   * length, so the two-candidate call site keeps behaving exactly as it did
   * before this file supported more than two.
   */
  candidateSleeperIds: (string | null)[];
  /**
   * Kickoff, epoch ms, of every NFL team whose game in the live week has begun.
   *
   * A starter on one of them keeps his slot, and anyone else on one of them is
   * no longer an option that week: only the open slots are filled, from players
   * still to play. When no lineup from after the kickoff can be read, the week
   * is left out of the swap and simulated as it stands.
   */
  startedKickoffs?: Readonly<Record<string, number>>;
  /**
   * Every team's lineup, read after those kickoffs: starters aligned to the
   * league's starting slots, and points scored by Sleeper id. Null when it could
   * not be read.
   */
  liveLineups?: { rosterId: number; starters: (string | null)[]; points: Record<string, number> }[] | null;
};

export type LeagueImpactReport = {
  league: {
    sleeperLeagueId: string;
    name: string;
    season: number;
    teams: number;
    currentWeek: number;
    lastRegularWeek: number;
    scoringDescription: string;
    /** True when the league's own scoring settings drove the projections. */
    usedLeagueScoring: boolean;
  };
  team: {
    rosterId: number;
    name: string;
    record: string;
    /** Whose team it is on Sleeper, to tell the reader's own from a looked-up one. */
    ownerUserId: string | null;
  };
  /**
   * Impact per candidate, same length and order as
   * LeagueImpactInput.candidateSleeperIds. Null when we could not measure that
   * player here.
   */
  impacts: (LeagueImpact | null)[];
  /** Anything the reader needs told plainly rather than inferred. */
  notices: string[];
};

export type LeagueImpactOutcome =
  | { ok: true; report: LeagueImpactReport }
  | { ok: false; error: string };

type RosterWeeks = Map<number, LineupCandidate[]>;

function buildRosterWeeks({
  roster,
  players,
  accuracy,
  projections,
  weeks,
  currentWeek,
  scoringSettings,
  defense,
  defenseSeasons,
  pulseSettings,
  idpEnabled = false,
}: {
  roster: RosterRow;
  players: Map<string, PlayerRow>;
  accuracy: Map<string, AccuracyRow>;
  projections: Map<string, Map<number, ProjectionRow>>;
  weeks: number[];
  currentWeek: number;
  scoringSettings: Parameters<typeof projectPlayerWeek>[0]["scoringSettings"];
  defense: Parameters<typeof projectPlayerWeek>[0]["defense"];
  defenseSeasons: number[];
  pulseSettings: PowerPulseSettings;
  /** The IDP switch (plan R-25): candidates carry eligibility only when on. */
  idpEnabled?: boolean;
}): {
  byWeek: RosterWeeks;
  meta: Map<string, { name: string; position: string }>;
  usedLeagueScoring: boolean;
} {
  // IR and taxi players cannot start, so they are neither lineup candidates nor
  // drop candidates: cutting them frees nothing that matters here.
  const ineligible = new Set([...roster.reserveSleeperIds, ...roster.taxiSleeperIds]);
  const rosterPlayers = roster.playerSleeperIds
    .filter((sid) => !ineligible.has(sid))
    .map((sid) => players.get(sid))
    .filter((p): p is PlayerRow => Boolean(p));

  const meta = new Map<string, { name: string; position: string }>();
  const byWeek: RosterWeeks = new Map();
  for (const week of weeks) byWeek.set(week, []);
  let usedLeagueScoring = false;

  for (const player of rosterPlayers) {
    meta.set(player.playerId, { name: player.name, position: player.position });
    const acc = accuracy.get(player.playerId) ?? null;
    const reliability = reliabilityMultiplier(acc, pulseSettings);
    for (const week of weeks) {
      const projected = projectPlayerWeek({
        projection: projections.get(player.playerId)?.get(week),
        subject: player,
        accuracy: acc,
        reliability,
        scoringSettings,
        defense,
        defenseSeasons,
        week,
        currentWeek,
        settings: pulseSettings,
      });
      if (!projected) continue;
      usedLeagueScoring = usedLeagueScoring || projected.usedLeagueScoring;
      byWeek.get(week)?.push({
        playerId: player.playerId,
        position: player.position,
        ...(idpEnabled ? { eligible: pulseEligibility(player.position, player.eligible) } : {}),
        points: projected.points,
        sigma: projected.sigma,
      });
    }
  }

  return { byWeek, meta, usedLeagueScoring };
}

/** Optimal lineup total and spread for one week, for rosters we do not swap. */
function lineupTotals(
  slots: string[],
  candidates: LineupCandidate[],
  slotMap?: Parameters<typeof buildOptimalLineup>[2],
): { mean: number; sigma: number } {
  const lineup = buildOptimalLineup(slots, candidates, slotMap);
  return { mean: lineup.total, sigma: lineupSigma(lineup.slots) };
}

export async function calculateLeagueImpact(
  supabase: ServiceClient,
  input: LeagueImpactInput,
): Promise<LeagueImpactOutcome> {
  if (
    input.candidateSleeperIds.length < MIN_START_SIT_PLAYERS ||
    input.candidateSleeperIds.length > MAX_START_SIT_PLAYERS
  ) {
    return {
      ok: false,
      error: `We need ${MIN_START_SIT_PLAYERS} to ${MAX_START_SIT_PLAYERS} players to compare against your roster.`,
    };
  }

  const league = await loadLeague(supabase, input.leagueRowId);
  if (!league) return { ok: false, error: "We do not have this league synced yet." };

  const rosters = await loadRosters(supabase, input.leagueRowId);
  if (rosters.length === 0) {
    return { ok: false, error: "We hold no rosters for this league yet." };
  }

  const mine = rosters.find((r) => r.sleeperRosterId === input.sleeperRosterId);
  if (!mine) return { ok: false, error: "We could not find your team in this league." };

  const resolvedWeek = await resolveLiveWeek(supabase, league.season, league.playoffWeekStart);
  // Unknown week: no projection against a guess (LPI-T02).
  if (resolvedWeek === null) {
    return { ok: false, error: "Sleeper did not tell us the current week. Try again shortly." };
  }
  const currentWeek: number = resolvedWeek;
  const lastRegularWeek = Math.max(currentWeek, league.playoffWeekStart - 1);

  const weeks: number[] = [];
  for (let w = currentWeek; w <= lastRegularWeek; w += 1) weeks.push(w);
  if (weeks.length === 0) {
    return { ok: false, error: "This league's regular season is already over." };
  }

  const candidateIds = input.candidateSleeperIds.filter(
    (id): id is string => typeof id === "string" && id.length > 0,
  );
  if (candidateIds.length === 0) {
    return { ok: false, error: "Neither player has a Sleeper id we can match." };
  }

  const rosteredSleeperIds = new Set(rosters.flatMap((r) => r.playerSleeperIds));
  const allSleeperIds = Array.from(
    new Set([
      ...rosteredSleeperIds,
      ...candidateIds,
      // A player added and started since the last sync is on no stored roster.
      ...(input.liveLineups ?? []).flatMap((l) => l.starters.filter((id): id is string => id !== null)),
    ]),
  );
  const scoringBase = closestScoringBase(league.scoringSettings);
  // The IDP switch, read once (plan R-25; the settings read is memoised).
  const idpReads = idpReadsFor(
    idpEnabledFrom(await loadPowerPulseSettings(supabase)),
    league.rosterPositions,
    scoringBase,
  );
  const players = await loadPlayers(supabase, allSleeperIds, {
    positions: idpReads.candidatePositions,
  });

  const defenseSeasons = defenseSeasonsFor(league.season);
  const playerIds = Array.from(new Set([...players.values()].map((p) => p.playerId)));

  const pulseSettings = await loadPowerPulseSettings(supabase);

  // The projection source is resolved, never assumed. See
  // resolveProjectionSourceForWindow in lib/projections/source.ts: it makes no
  // query while the FF Beacon projection engine is disabled, and the day it is
  // enabled this surface moves onto our own numbers with every other one
  // instead of being the odd screen still quoting Sleeper's.
  const projectionSource = await resolveProjectionSourceForWindow({
    supabase,
    season: league.season,
    fromWeek: currentWeek,
    settings: pulseSettings.beaconProjections,
  });

  const [projectionRows, accuracy, defense, schedule] = await Promise.all([
    loadProjections(supabase, playerIds, league.season, currentWeek, undefined, projectionSource),
    loadAccuracy(supabase, playerIds, scoringKeysArg(idpReads), projectionSource),
    loadDefenseSplits(supabase, scoringKeysArg(idpReads), defenseSeasons),
    loadSchedule(supabase, input.leagueRowId, league.season),
  ]);

  const projections = new Map<string, Map<number, ProjectionRow>>();
  for (const row of projectionRows) {
    const byWeek = projections.get(row.playerId) ?? new Map<number, ProjectionRow>();
    byWeek.set(row.week, row);
    projections.set(row.playerId, byWeek);
  }

  const slots = startingSlots(league.rosterPositions, idpReads.slotMap);
  if (slots.length === 0) {
    return { ok: false, error: "We could not read this league's starting lineup shape." };
  }

  const projectArgs = {
    players,
    accuracy,
    projections,
    weeks,
    currentWeek,
    scoringSettings: league.scoringSettings,
    defense,
    defenseSeasons,
    pulseSettings,
  };

  // ---- every roster, projected once ---------------------------------------
  const rosterWeeksById = new Map<number, RosterWeeks>();
  const rosterMetaById = new Map<number, Map<string, { name: string; position: string }>>();
  let usedLeagueScoring = false;
  for (const roster of rosters) {
    const built = buildRosterWeeks({ roster, ...projectArgs, idpEnabled: idpReads.idpEnabled });
    rosterWeeksById.set(roster.sleeperRosterId, built.byWeek);
    rosterMetaById.set(roster.sleeperRosterId, built.meta);
    usedLeagueScoring = usedLeagueScoring || built.usedLeagueScoring;
  }

  // ---- the live week, once its games have begun -----------------------------
  const kickoffs = input.startedKickoffs ?? {};
  const kickoffOf = (sleeperId: string | null): number | undefined => {
    const player = sleeperId ? players.get(sleeperId) : undefined;
    const team = player && (projections.get(player.playerId)?.get(currentWeek)?.team ?? player.team);
    return team ? kickoffs[normalizeEspnTeam(team)] : undefined;
  };
  const hasStarted = (sleeperId: string | null) => kickoffOf(sleeperId) !== undefined;
  // Best ball has no set lineup: everyone on the roster can still count.
  const bestBall = league.bestBall === true;
  const weekBegan = weeks.includes(currentWeek) && Object.keys(kickoffs).length > 0;
  const nowMs = Date.now();
  const liveLineups = weekBegan && !bestBall ? (input.liveLineups ?? []) : [];
  const lockedByRoster = new Map<number, LockedWeek>();
  const alignedSlots = alignedStartingSlots(league.rosterPositions, idpReads.slotMap);
  for (const roster of rosters) {
    const row = liveLineups.find((l) => l.rosterId === roster.sleeperRosterId);
    const byWeek = rosterWeeksById.get(roster.sleeperRosterId);
    if (!row || !byWeek) continue;
    const list = byWeek.get(currentWeek) ?? [];
    const openSlots: string[] = [];
    const held: Parameters<typeof sideState>[0] = [];
    const heldIds = new Set<string>();
    alignedSlots.forEach((slot, i) => {
      if (!slot.projectable) return;
      const id = row.starters[i] ?? null;
      const kickoff = kickoffOf(id);
      // A starter we hold no record of has a kickoff we cannot know, so his spot
      // is not offered to anyone.
      if (id === null || (kickoff === undefined && players.has(id))) {
        openSlots.push(slot.token);
        return;
      }
      const player = players.get(id);
      const own = player && list.find((c) => c.playerId === player.playerId);
      if (own) heldIds.add(own.playerId);
      const actual = row.points[id] ?? null;
      held.push({
        projected: own?.points ?? null,
        sigma: own?.sigma ?? null,
        actual,
        started: true,
        // With no score stored, his projection stands in for it.
        finished: actual !== null && kickoff !== undefined && nowMs >= kickoff + GAME_LENGTH_MS,
      });
    });
    const side = sideState(held);
    const started = new Set(
      roster.playerSleeperIds.filter(hasStarted).map((id) => players.get(id)?.playerId),
    );
    lockedByRoster.set(roster.sleeperRosterId, {
      openSlots,
      mean: expectedTotal(side) ?? 0,
      sigma: side.remainingSigma,
      benched: list.filter((c) => started.has(c.playerId) && !heldIds.has(c.playerId)),
    });
    byWeek.set(currentWeek, list.filter((c) => !started.has(c.playerId)));
  }

  // ---- the league as it stands, for the "before" odds ----------------------
  const weeklyBefore = new Map<number, Map<number, { mean: number; sigma: number }>>();
  for (const roster of rosters) {
    const byWeek = rosterWeeksById.get(roster.sleeperRosterId) ?? new Map();
    const weekMap = new Map<number, { mean: number; sigma: number }>();
    for (const week of weeks) {
      const locked = week === currentWeek ? lockedByRoster.get(roster.sleeperRosterId) : undefined;
      const open = lineupTotals(locked?.openSlots ?? slots, byWeek.get(week) ?? [], idpReads.slotMap);
      weekMap.set(
        week,
        locked ? { mean: open.mean + locked.mean, sigma: Math.hypot(open.sigma, locked.sigma) } : open,
      );
    }
    weeklyBefore.set(roster.sleeperRosterId, weekMap);
  }

  const upcoming = schedule.weeks.filter(
    (w) => !w.isFinal && w.week >= currentWeek && w.week < league.playoffWeekStart,
  );
  const simOptions = leagueSimOptions(league, {
    runs: SIMULATION_RUNS,
    seed: pulseSettings.simulation.seed,
  });

  // A team with no players is no team, as on the Power Pulse page.
  const simulatedRosters = whatIfRosters(rosters, [mine.sleeperRosterId]);

  let oddsBefore: { playoff: number; title: number; wins: number } | null = null;
  if (upcoming.length > 0) {
    const before = simulateSeason(buildSimTeams(simulatedRosters, weeklyBefore), upcoming, simOptions);
    const b = before.get(mine.sleeperRosterId);
    if (b) oddsBefore = { playoff: b.playoffOdds, title: b.titleOdds, wins: b.expectedWins };
  }

  // Starting and bench slots are the roster limit; reserve and taxi players take
  // none of them (lib/faab/roster.ts). At the limit, adding anyone means a cut.
  const rosterFull = rosterIsFull(mine, league.rosterPositions);
  const myWeeks: RosterWeeks = rosterWeeksById.get(mine.sleeperRosterId) ?? new Map();
  const myMeta: Map<string, { name: string; position: string }> =
    rosterMetaById.get(mine.sleeperRosterId) ?? new Map();
  const notices: string[] = [];
  const myLock = lockedByRoster.get(mine.sleeperRosterId);
  const cannotStart = new Set([...mine.reserveSleeperIds, ...mine.taxiSleeperIds]);
  const lineupUnread =
    weekBegan &&
    !bestBall &&
    !myLock &&
    [...input.candidateSleeperIds, ...mine.playerSleeperIds.filter((id) => !cannotStart.has(id))].some(hasStarted);
  const known = input.candidateSleeperIds.filter((id) => id !== null && players.has(id));
  const allStarted = weekBegan && known.length > 0 && known.every(hasStarted);
  // Nobody compared can change a week they have all started, so it is no part
  // of their averages either.
  const liveWeekLocked = lineupUnread || allStarted;
  const swapWeeks = liveWeekLocked ? weeks.filter((w) => w !== currentWeek) : weeks;
  // The lineup as it stands, for a week the swap leaves out.
  const withLockedWeek = (swapped: Map<number, { mean: number; sigma: number }>) => {
    const standing = weeklyBefore.get(mine.sleeperRosterId)?.get(currentWeek);
    return liveWeekLocked && standing ? new Map(swapped).set(currentWeek, standing) : swapped;
  };

  // Async only so every candidate's call can be kicked off in the same
  // `Promise.all` wave below rather than awaited one at a time; the body itself
  // does no I/O; it only reads the shared, read-only context built above.
  async function impactFor(sleeperId: string | null): Promise<LeagueImpact | null> {
    if (!sleeperId) return null;
    const candidate = players.get(sleeperId);
    if (!candidate) return null;
    // A defender has a lineup impact only once the IDP switch is on in a league
    // that starts one (plan IDP-313). Otherwise this is still the refusal
    // IDP-127 put where a cast used to be.
    if (isDefender(candidate.position) && !idpReads.loadsDefenders) return null;

    const alreadyMine = mine!.playerSleeperIds.includes(sleeperId);
    const holder = rosters.find((r) => r.playerSleeperIds.includes(sleeperId));

    const acc = accuracy.get(candidate.playerId) ?? null;
    const rel = reliabilityMultiplier(acc, pulseSettings);
    const candidateByWeek = new Map<number, CandidateWeek>();
    const gameStarted = weekBegan && hasStarted(sleeperId);
    for (const week of swapWeeks) {
      if (gameStarted && week === currentWeek) continue;
      const projected = projectPlayerWeek({
        projection: projections.get(candidate.playerId)?.get(week),
        subject: candidate,
        accuracy: acc,
        reliability: rel,
        scoringSettings: league!.scoringSettings,
        defense,
        defenseSeasons,
        week,
        currentWeek,
        settings: pulseSettings,
      });
      if (!projected) continue;
      candidateByWeek.set(week, {
        points: projected.points,
        sigma: projected.sigma,
        opponent: projected.opponent,
        opponentMultiplier: projected.opponentMultiplier,
      });
    }
    // His game this week is under way or over: that is a real answer of nothing
    // more to add, not a missing projection.
    const playedThisWeek = gameStarted && swapWeeks.includes(currentWeek);
    if (candidateByWeek.size === 0 && !playedThisWeek) return null;

    // A player already on the roster is measured as "what would I lose without
    // him", so the reader gets a comparable number instead of a flat zero. His
    // own rows are stripped from the baseline and he is added back, which is
    // exactly the same swap run from the other direction.
    const baselineWeeks: RosterWeeks = alreadyMine
      ? new Map(
          [...myWeeks.entries()].map(([week, list]) => [
            week,
            // A game already begun counts the same with or without him.
            gameStarted && week === currentWeek
              ? list
              : list.filter((c) => c.playerId !== candidate.playerId),
          ]),
        )
      : myWeeks;

    const swap = computeLineupSwap({
      slots,
      weeks: swapWeeks,
      ...(myLock ? { lockedWeeks: new Map([[currentWeek, myLock]]) } : {}),
      rosterByWeek: baselineWeeks,
      candidateByWeek,
      candidatePlayerId: candidate.playerId,
      candidatePosition: candidate.position,
      slotMap: idpReads.slotMap,
      ...(idpReads.idpEnabled
        ? { candidateEligible: pulseEligibility(candidate.position, candidate.eligible) }
        : {}),
      rosterMeta: myMeta,
      // Adding someone you already roster costs no roster spot.
      // Nobody is cut for a player with nothing left to add.
      mustDrop: rosterFull && !alreadyMine && candidateByWeek.size > 0,
    });

    let playoffAfter: number | null = null;
    let titleAfter: number | null = null;
    let winsAfter: number | null = null;
    // The odds a delta is measured FROM must be the same scenario the lineup
    // gain was measured from. For a free agent that is the league as it stands,
    // already simulated once above. For a player the reader ALREADY rosters, the
    // swap measured against a baseline with him removed, so comparing its result
    // to the full-roster odds would report a gain of roughly zero next to a
    // clearly positive points-per-week: two numbers describing two different
    // questions. That case gets its own before-simulation.
    let candidateOddsBefore = oddsBefore;
    if (upcoming.length > 0) {
      if (alreadyMine) {
        const weeklyStripped = new Map(weeklyBefore);
        weeklyStripped.set(mine!.sleeperRosterId, withLockedWeek(swap.weeklyBefore));
        const stripped = simulateSeason(
          buildSimTeams(simulatedRosters, weeklyStripped),
          upcoming,
          simOptions,
        );
        const s = stripped.get(mine!.sleeperRosterId);
        candidateOddsBefore = s
          ? { playoff: s.playoffOdds, title: s.titleOdds, wins: s.expectedWins }
          : null;
      }

      // Shallow copy on purpose: only this roster's week map is replaced, every
      // other roster keeps pointing at the shared, unmutated inner map, so one
      // candidate's simulation cannot contaminate the other's.
      const weeklyAfter = new Map(weeklyBefore);
      weeklyAfter.set(mine!.sleeperRosterId, withLockedWeek(swap.weeklyAfter));
      const after = simulateSeason(buildSimTeams(simulatedRosters, weeklyAfter), upcoming, simOptions);
      const r = after.get(mine!.sleeperRosterId);
      if (r) {
        playoffAfter = r.playoffOdds;
        titleAfter = r.titleOdds;
        winsAfter = r.expectedWins;
      }
    }

    return {
      netPointsPerWeek: swap.netPointsPerWeek,
      pointsPerStartedWeek: swap.pointsPerStartedWeek,
      weeksStarting: swap.weeksStarting,
      weeksConsidered: swap.weeksConsidered - (playedThisWeek ? 1 : 0),
      isBenchOnly: swap.isBenchOnly,
      dropName: swap.dropCost?.name ?? null,
      dropCostPerWeek: swap.dropCost?.pointsPerWeek ?? null,
      playoffOddsBefore: candidateOddsBefore?.playoff ?? null,
      playoffOddsAfter: playoffAfter,
      titleOddsBefore: candidateOddsBefore?.title ?? null,
      titleOddsAfter: titleAfter,
      expectedWinsAdded:
        candidateOddsBefore != null && winsAfter != null
          ? winsAfter - candidateOddsBefore.wins
          : null,
      onYourRoster: alreadyMine,
      rosteredBy:
        holder && holder.sleeperRosterId !== mine!.sleeperRosterId ? holder.teamName : null,
      weeks: swap.weeks.map((w) => ({
        week: w.week,
        startsForYou: w.startsForYou,
        pointsAdded: w.pointsAdded,
        ...(gameStarted && w.week === currentWeek ? { gameStarted: true as const } : {}),
      })),
    };
  }

  // One wave, not one call per candidate awaited in turn: each impactFor call
  // reads only the shared context above and touches nothing another candidate's
  // call could see, so there is nothing to serialize on.
  const impacts: (LeagueImpact | null)[] = await Promise.all(
    input.candidateSleeperIds.map((sleeperId) => impactFor(sleeperId)),
  );

  if (liveWeekLocked) {
    const why = allStarted
      ? `Everyone compared here has already started a Week ${currentWeek} game.`
      : `Week ${currentWeek} games have started and we could not read this team's current lineup.`;
    notices.push(
      swapWeeks.length > 0
        ? `${why} The lineup numbers below count from Week ${swapWeeks[0]}.`
        : `${why} It is the last week we can measure, so there are no lineup numbers.`,
    );
  } else if (weekBegan) {
    const names = known.filter(hasStarted).map((id) => players.get(id!)!.name);
    if (names.length > 0) {
      notices.push(
        `The Week ${currentWeek} game has already started for ${names.join(", ")}, so nothing is added that week.`,
      );
    }
    const taken = myLock ? slots.length - myLock.openSlots.length : 0;
    if (taken > 0) {
      notices.push(
        `${taken} of this team's Week ${currentWeek} starting spots ${taken === 1 ? "is" : "are"} taken by ${taken === 1 ? "a player" : "players"} whose game has started. Only the other spots can change.`,
      );
    }
  }
  const span = liveWeekLocked ? `after Week ${currentWeek}` : "from here on";
  if (oddsBefore === null) {
    notices.push(
      "We hold no remaining schedule for this league, so the lineup numbers are here but the playoff odds are not.",
    );
  }
  if (!usedLeagueScoring) {
    notices.push(
      "This league's scoring settings were not complete enough to score against directly, so we used the closest standard scoring instead.",
    );
  }
  const measuredCount = impacts.filter((impact) => impact !== null).length;
  if (measuredCount > 0 && measuredCount < impacts.length) {
    const missingCount = impacts.length - measuredCount;
    notices.push(
      impacts.length === 2
        ? `We could only measure one of these two against this roster. The other has no weekly projections on file ${span}.`
        : `We could only measure ${measuredCount} of these ${impacts.length} against this roster. ${
            missingCount === 1 ? "The other has" : "The rest have"
          } no weekly projections on file ${span}.`,
    );
  }
  if (rosterFull) {
    notices.push(
      "This roster is full, so each number below is after cutting whoever costs it least.",
    );
  }

  const record = `${mine.wins}-${mine.losses}${mine.ties > 0 ? `-${mine.ties}` : ""}`;

  return {
    ok: true,
    report: {
      league: {
        sleeperLeagueId: league.sleeperLeagueId,
        name: league.name,
        season: league.season,
        teams: rosters.length,
        currentWeek,
        lastRegularWeek,
        scoringDescription: describeLeagueScoring(league.scoringSettings),
        usedLeagueScoring,
      },
      team: {
        rosterId: mine.sleeperRosterId,
        name: mine.teamName,
        record,
        ownerUserId: mine.ownerUserId,
      },
      impacts,
      notices,
    },
  };
}
