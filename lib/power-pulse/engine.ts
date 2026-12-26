/**
 * The Power Pulse calculation.
 *
 * Pure: everything arrives as plain data from lib/power-pulse/load.ts, so the
 * whole model is testable without a database.
 *
 * The pipeline, per team:
 *   1. Project every rostered player for every remaining week, in the league's
 *      own scoring, adjusted for opponent, reliability, availability, injury.
 *   2. Build the optimal starting lineup for each of those weeks.
 *   3. Turn the weekly lineup totals into a mean and a spread.
 *   4. Simulate the rest of the season to get wins, playoff odds, title odds.
 *   5. Score four components within the league and blend them into 1 to 99.
 *
 * Draft picks appear nowhere. Power Pulse answers who wins games, and a 2028
 * first cannot start for you in week 4.
 */

import { DEFAULT_RESERVE_HOLD_WEEKS, type PowerPulseSettings } from "./default-settings";
import { projectPlayerWeek, reliabilityMultiplier } from "./project";
import {
  buildOptimalLineup,
  lineupSigma,
  pulseEligibility,
  scoreSetLineup,
  startingSlots,
} from "./lineup";
import type { LineupCandidate } from "./lineup";
import {
  clamp,
  mean,
  rankDescending,
  round,
  stdev,
  winProbability,
  zScores,
  zToDisplay,
} from "./math";
import { leagueSimOptions, playoffWeekCount, simulateSeason, type SimTeam } from "./simulate";
import { hasPlayers } from "./what-if";
import { playoffStates, type TeamPlayoffState } from "./playoffs";
import { resolveFinalWeek } from "../chopped/league";
import { simulateSurvival, type SurvivalTeam } from "../chopped/survival";
import { sideState, type StarterState } from "../league-schedule/win-chance";
import type {
  AccuracyRow,
  DefenseRow,
  LeagueRow,
  LiveWeekData,
  PlayerRow,
  ProjectionRow,
  RosterRow,
} from "./load";
import {
  NON_STARTING_SLOTS,
  PULSE_POSITIONS,
  slotEligibility,
  type PulsePosition,
  type ScheduleWeek,
  type SimulationResult,
} from "./types";
import { IDP_POSITIONS, isDefender } from "@/lib/site";

export type PowerPulseInput = {
  league: LeagueRow;
  rosters: RosterRow[];
  /** Keyed by Sleeper player id. */
  players: Map<string, PlayerRow>;
  projections: ProjectionRow[];
  /** Keyed by FF Beacon player id. */
  accuracy: Map<string, AccuracyRow>;
  /** Keyed by `${team}|${season}|${position}`. */
  defense: Map<string, DefenseRow>;
  /** Seasons present in `defense`, most recent first. */
  defenseSeasons: number[];
  schedule: ScheduleWeek[];
  /** Keyed by `${week}|${sleeperRosterId}`. */
  setLineups: Map<string, string[]>;
  /** Completed weekly point totals, keyed by Sleeper roster id. */
  results: Map<number, { week: number; points: number }[]>;
  /**
   * Measured lineup efficiency per Sleeper roster id, from the Manager Ledger.
   *
   * Read ONLY when `settings.lineupRealism.enabled` is true, and absent
   * entirely when it is false, so a league with no ledger behaves exactly as it
   * did before this existed. See `lineupRealismFactor` for what it does and for
   * why it is off by default.
   */
  lineupEfficiency?: Map<number, { efficiency: number; weeksGraded: number }>;
  /**
   * Chopped (guillotine) leagues only: the rosters still in the league.
   *
   * An eliminated roster is not a team having a bad season, it is a team that
   * is gone. Sleeper empties its squad, so scoring it would rank a zero
   * against the living and drag every z-score with it, and leaving it in the
   * survival simulation would hand the field a corpse to finish above.
   * Absent or empty means we do not know, and every roster is then treated as
   * alive, which is the answer this model gave before it could tell.
   */
  aliveRosterIds?: number[] | null;
  /** First unplayed week. 1 during the preseason. */
  currentWeek: number;
  settings: PowerPulseSettings;
  /**
   * The IDP switch (plan R-25), read once by the server loader from
   * `settings.idp.enabled` and passed here as a plain boolean. Absent or
   * false: the OFF slot map, exactly the model that ran before defenders
   * existed. True: DL, LB, DB and IDP_FLEX slots are filled.
   */
  idpEnabled?: boolean;
  /**
   * The live week, once its first game has kicked off (loadLiveWeek). Points a
   * locked starter has already scored count as scored, a starter whose game is
   * still going keeps the rest of his projection, and the players whose game is
   * still to come are projected into the slots they can still fill.
   * Absent or null: the week is projected whole, as before kickoff.
   */
  live?: LiveWeekData | null;
};

/** Last fantasy week any league plays. */
const LAST_FANTASY_WEEK = 18;

/**
 * How much of a team's optimal lineup to actually project them to score.
 *
 * Returns 1 when the correction is off, when the team has no measurement, or
 * when it has too few graded weeks to be evidence, so the default path through
 * this function changes nothing at all.
 *
 * Pure and exported for the tests. The floor matters more than it looks: a
 * manager who has started 76% of their points is not going to keep doing that
 * for fourteen more weeks, and a projection that assumes they will is a worse
 * prediction than the perfect-lineup assumption this replaces.
 */
export function lineupRealismFactor(
  settings: PowerPulseSettings,
  measured: { efficiency: number; weeksGraded: number } | undefined,
): number {
  const config = settings.lineupRealism;
  if (!config?.enabled) return 1;
  if (!measured) return 1;
  if (measured.weeksGraded < config.minWeeks) return 1;
  if (!Number.isFinite(measured.efficiency) || measured.efficiency <= 0) return 1;

  const blended = 1 - config.blend * (1 - Math.min(1, measured.efficiency));
  return Math.min(1, Math.max(config.floor, blended));
}

export type PowerPulseDriver = {
  label: string;
  detail: string;
  tone: "good" | "bad" | "neutral";
};

export type PowerPulseTeamResult = {
  rosterRowId: string;
  sleeperRosterId: number;
  teamName: string;
  powerPulse: number;
  pulseRank: number | null;
  scorePoints: number;
  scorePointsRank: number | null;
  /** Null in a chopped league: no opponent, so no schedule to be strong or weak. */
  scoreSchedule: number | null;
  scoreScheduleRank: number | null;
  scoreDepth: number;
  scoreDepthRank: number | null;
  scoreForm: number | null;
  scoreFormRank: number | null;
  expectedPointsPerWeek: number;
  expectedPointsStdev: number;
  /**
   * Every figure from here down to `sosRank` answers a question a chopped
   * league does not ask, so all of them are null there. A guillotine league
   * has no bracket to reach, no bye to earn, no title game and no last place:
   * the lowest score in the whole league goes out each week and the last team
   * alive wins. Sleeper still publishes a head to head pairing for one, and
   * that pairing decides nothing, which is exactly why a win total computed
   * off it is worse than no win total at all.
   */
  expectedWins: number | null;
  projectedWins: number | null;
  projectedLosses: number | null;
  projectedTies: number | null;
  playoffOdds: number | null;
  byeOdds: number | null;
  titleOdds: number | null;
  lastPlaceOdds: number | null;
  sosPoints: number | null;
  sosRank: number | null;
  lineupEfficiency: number | null;
  lineupEfficiencyRank: number | null;
  lineupPointsLost: number | null;
  reliabilityScore: number;
  reliabilityRank: number | null;
  /**
   * True when this row was scored as a chopped league. It is what tells a
   * surface that the nulls above mean "this league does not have one" rather
   * than "we have not worked it out yet", and the two must never read alike.
   */
  chopped: boolean;
  /** Chopped only: chance of being the lowest score in the league this week. */
  chopOddsThisWeek: number | null;
  /** Chopped only: chance of being the last team standing. */
  surviveAllOdds: number | null;
  /** Chopped only: weeks this roster lasts from here, averaged over the runs. */
  expectedWeeksAlive: number | null;
  weekly: Array<{
    week: number;
    opponentRosterId: number | null;
    opponentName: string | null;
    mean: number;
    sigma: number;
    winProb: number | null;
  }>;
  drivers: PowerPulseDriver[];
  components: {
    positionPoints: Record<string, number>;
    positionRanks: Record<string, number | null>;
    starters: Array<{
      playerId: string;
      name: string;
      position: string;
      points: number;
    }>;
    depthDropoffPct: number;
    unfilledSlotRate: number;
    formRatio: number | null;
    /** How many settled weeks the form ratio was measured over. 0 when there is no ratio. */
    formWeeks: number;
    /**
     * Set only when form was deliberately not measured because the league
     * starts slots this model cannot fill (defensive slots while the IDP
     * switch is off). Its actual weekly totals include those players and the
     * projection does not, so the ratio would call every team hot. Absent in
     * every other case, so an ordinary league's row is unchanged.
     */
    formUnmeasured?: "unprojected-slots";
    usedLeagueScoring: boolean;
    weeksProjected: number;
    /**
     * Where this team stands in the postseason: the phase, its seed once the
     * regular season is over, alive or out, and the real final place once the
     * title game is played. Absent in a chopped league, which has no bracket.
     */
    playoff?: TeamPlayoffState;
  };
};

type PlayerWeek = {
  week: number;
  points: number;
  rawPoints: number;
  sigma: number;
  opponentMultiplier: number;
};

type TeamWork = {
  roster: RosterRow;
  players: Array<{
    player: PlayerRow;
    accuracy: AccuracyRow | null;
    reliability: number;
  }>;
  /** Keyed by week, then FF Beacon player id. */
  byWeek: Map<number, Map<string, PlayerWeek>>;
  weekLineups: Array<{
    week: number;
    total: number;
    sigma: number;
    unfilled: number;
  }>;
  /**
   * What the simulation draws from, week by week, playoff weeks included. The
   * same as the lineup totals except in the live week, where points already
   * scored are fixed and only the unplayed part carries a spread, and a playoff
   * week already played, which holds its real score.
   */
  simWeeks: Map<number, { mean: number; sigma: number }>;
  meanPoints: number;
  sigma: number;
  lineupEfficiency: number | null;
  lineupPointsLost: number | null;
  reliability: number;
  depthDropoffPct: number;
  unfilledSlotRate: number;
  formRatio: number | null;
  formWeeks: number;
  formUnmeasured: boolean;
  positionPoints: Record<PulsePosition, number>;
  starters: Array<{
    playerId: string;
    name: string;
    position: string;
    points: number;
  }>;
  usedLeagueScoring: boolean;
};

export function computePowerPulse(
  input: PowerPulseInput,
): PowerPulseTeamResult[] {
  const { league, rosters, players, settings, currentWeek } = input;
  if (rosters.length === 0) return [];

  const idpEnabled = input.idpEnabled === true;
  const slotMap = slotEligibility(idpEnabled);
  const slots = startingSlots(league.rosterPositions, slotMap);
  // Starting tokens the map cannot fill. Non-empty in an IDP league while the
  // switch is off, where it is what keeps the form ratio honest (below).
  const unprojectableSlotCount = league.rosterPositions.filter(
    (token) => !NON_STARTING_SLOTS.has(token) && !(slotMap[token]?.length),
  ).length;

  // ---------- chopped (guillotine) leagues ----------
  // A chopped league keeps the head to head slate Sleeper publishes for it and
  // decides nothing with it: the lowest score in the whole league goes out
  // every week, and the last team alive wins. So the bracket simulation is not
  // run here at all, because a precise answer to the wrong question is still
  // the wrong question. lib/chopped/survival.ts answers the right one, and it
  // takes exactly the weekly distributions this model already builds.
  const chopped = league.chopped === true;
  const aliveIds =
    chopped && input.aliveRosterIds && input.aliveRosterIds.length > 0
      ? new Set(input.aliveRosterIds)
      : null;
  // A roster with no players is not a team, in any kind of league: an orphan
  // nobody manages, or a slot a shrunk league still carries. Scoring it would
  // put a zero into every z-score and hand it a bracket seed, so it is left
  // out of the scoring, the simulation and the bracket alike. Before a draft
  // every roster is empty and the orchestrator stops before this runs.
  const scoringRosters = (
    aliveIds ? rosters.filter((r) => aliveIds.has(r.sleeperRosterId)) : rosters
  ).filter(hasPlayers);
  if (scoringRosters.length === 0) return [];

  // choppedPerWeek teams leave per week (one in most leagues, two in the 32
  // team ones), so the season ends when one is left, capped at week 17. See
  // the header of lib/chopped/league.ts for why Sleeper's own
  // `last_chopped_leg` is not read for this.
  const choppedPerWeek = league.choppedPerWeek ?? 1;
  const choppedFinalWeek = chopped
    ? resolveFinalWeek(currentWeek, scoringRosters.length, choppedPerWeek).finalWeek
    : null;
  const lastRegularWeek =
    choppedFinalWeek !== null
      ? Math.max(currentWeek, choppedFinalWeek)
      : Math.max(currentWeek, league.playoffWeekStart - 1);

  // Projections indexed for O(1) lookup.
  const projectionsByPlayer = new Map<string, Map<number, ProjectionRow>>();
  for (const row of input.projections) {
    const byWeek =
      projectionsByPlayer.get(row.playerId) ?? new Map<number, ProjectionRow>();
    byWeek.set(row.week, row);
    projectionsByPlayer.set(row.playerId, byWeek);
  }

  // The weeks still to play before the bracket. Empty once the regular season
  // is over, which is what puts a bracket league into its playoff mode.
  const regularWeeks: number[] = [];
  const regularEnd = chopped ? lastRegularWeek : league.playoffWeekStart - 1;
  for (let w = currentWeek; w <= regularEnd; w += 1) regularWeeks.push(w);
  const regularSeasonOver = !chopped && regularWeeks.length === 0;

  // The weeks the bracket is played in, from the first one still to come.
  // Their lineups decide the playoff rounds, so a roster built for weeks 15 to
  // 17 is judged on weeks 15 to 17 rather than on its regular season mean.
  const playoffWeeks: number[] = [];
  if (!chopped && league.playoffTeams >= 2) {
    const fieldSize = Math.min(league.playoffTeams, scoringRosters.length);
    const lastPlayoffWeek = Math.min(
      LAST_FANTASY_WEEK,
      league.playoffWeekStart + playoffWeekCount(fieldSize, league.playoffRoundType) - 1,
    );
    for (let w = Math.max(currentWeek, league.playoffWeekStart); w <= lastPlayoffWeek; w += 1) {
      playoffWeeks.push(w);
    }
  }

  // The weeks the team's season-long figures (points per week, spread,
  // position output) are averaged over: the regular season while it lasts,
  // then the playoff weeks still to come.
  const remainingWeeks: number[] =
    regularWeeks.length > 0 ? regularWeeks : playoffWeeks.length > 0 ? playoffWeeks : [currentWeek];
  const projectedWeeks = [...new Set([...remainingWeeks, ...playoffWeeks])].sort((a, b) => a - b);

  // ---------- pass 1: project every player, build every lineup ----------

  const work: TeamWork[] = [];

  // INJURED RESERVE IS A HOLD, NOT A WRITE-OFF.
  //
  // This used to drop every IR-slotted player from EVERY remaining week, so a
  // starter on short-term IR counted zero for the whole season and his team
  // was projected as though it had cut him. The rule now:
  //
  //   1. For the current week and the next (`injury.reserveHoldWeeks` weeks in
  //      all, 2 by default) he is not a candidate at all. Activating him takes a
  //      roster move and an open spot, and nothing a projection says about this
  //      Sunday changes that.
  //   2. From then on he is a candidate in exactly the weeks his own projection
  //      puts him on the field. Sleeper publishes the return timeline per week:
  //      `availability: "out"` at zero points for the weeks it expects him out,
  //      a real number once he is back (measured 2026-09-29: IR players go from
  //      76 of 77 "out" in week 4 to 25 of 77 projected by week 12). A week
  //      that projects to zero is skipped rather than seated at zero, so an "out"
  //      week reads exactly as it did under the old exclusion.
  //   3. There is no separate season-ending flag in the data: Sleeper's
  //      injury_status says only "IR", with no return date. A season-ending
  //      player is the case where the source marks every remaining week "out",
  //      so rule 2 keeps him excluded all season without guessing. Where the
  //      source has no per-week opinion at all, the long-term IR multiplier in
  //      ./project.ts (0 by default) still zeroes him, and rule 2 skips him.
  //
  // Taxi squad players stay excluded outright: a taxi player cannot start
  // without a promotion the league's own rules may forbid until next season.
  const reserveHoldWeeks = Math.max(
    0,
    Math.trunc(settings.injury.reserveHoldWeeks ?? DEFAULT_RESERVE_HOLD_WEEKS),
  );
  const reserveEligibleFromWeek = currentWeek + reserveHoldWeeks;

  for (const roster of scoringRosters) {
    const taxi = new Set(roster.taxiSleeperIds);
    const rosterPlayers = roster.playerSleeperIds
      .filter((sid) => !taxi.has(sid))
      .map((sid) => players.get(sid))
      .filter((p): p is PlayerRow => Boolean(p));
    // By FF Beacon player id, which is what the week loop below has in hand.
    const reservePlayerIds = new Set(
      roster.reserveSleeperIds
        .filter((sid) => !taxi.has(sid))
        .map((sid) => players.get(sid)?.playerId)
        .filter((id): id is string => Boolean(id)),
    );

    const enriched = rosterPlayers.map((player) => {
      const accuracy = input.accuracy.get(player.playerId) ?? null;
      return {
        player,
        accuracy,
        reliability: reliabilityMultiplier(accuracy, settings),
      };
    });

    const byWeek = new Map<number, Map<string, PlayerWeek>>();
    let usedLeagueScoring = false;

    for (const week of projectedWeeks) {
      const weekMap = new Map<string, PlayerWeek>();
      for (const { player, accuracy, reliability } of enriched) {
        const onReserve = reservePlayerIds.has(player.playerId);
        // Rule 1 of the injured reserve hold above.
        if (onReserve && week < reserveEligibleFromWeek) continue;
        // A null projection means a bye week, a player Sleeper does not publish,
        // or a stat line we cannot score. All three are "no opinion", never zero.
        const projected = projectPlayerWeek({
          projection: projectionsByPlayer.get(player.playerId)?.get(week),
          subject: player,
          accuracy,
          reliability,
          scoringSettings: league.scoringSettings,
          defense: input.defense,
          defenseSeasons: input.defenseSeasons,
          week,
          currentWeek,
          settings,
        });
        if (!projected) continue;
        // Rules 2 and 3: a reserve player joins only the weeks he is projected
        // to play in.
        if (onReserve && !(projected.points > 0)) continue;
        if (projected.usedLeagueScoring) usedLeagueScoring = true;

        weekMap.set(player.playerId, {
          week,
          points: projected.points,
          rawPoints: projected.rawPoints,
          sigma: projected.sigma,
          opponentMultiplier: projected.opponentMultiplier,
        });
      }
      byWeek.set(week, weekMap);
    }

    const candidatesFor = (week: number): LineupCandidate[] => {
      const weekMap = byWeek.get(week);
      if (!weekMap) return [];
      const out: LineupCandidate[] = [];
      for (const { player } of enriched) {
        const pw = weekMap.get(player.playerId);
        if (!pw) continue;
        out.push({
          playerId: player.playerId,
          position: player.position,
          // Only with the switch on (plan R-25): the OFF path builds exactly
          // the candidates it always did.
          ...(idpEnabled
            ? { eligible: pulseEligibility(player.position, player.eligible) }
            : {}),
          points: pw.points,
          sigma: pw.sigma,
        });
      }
      return out;
    };

    const weekLineups: TeamWork["weekLineups"] = [];
    const positionTotals: Record<PulsePosition, number> = {
      QB: 0,
      RB: 0,
      WR: 0,
      TE: 0,
      K: 0,
      DEF: 0,
      // Credited only once the IDP switch seats a defender. The result only
      // carries positions the league's slots can start, so with the switch
      // off these zeros never reach a page.
      DL: 0,
      LB: 0,
      DB: 0,
    };
    const nameById = new Map(
      enriched.map((e) => [e.player.playerId, e.player]),
    );

    // 1 unless an admin has turned the correction on AND this roster has enough
    // graded weeks behind it, so the default path is byte-identical to what
    // this model did before the setting existed.
    const realism = lineupRealismFactor(
      settings,
      input.lineupEfficiency?.get(roster.sleeperRosterId),
    );

    for (const week of remainingWeeks) {
      const candidates = candidatesFor(week);
      const lineup = buildOptimalLineup(slots, candidates, slotMap);
      const unfilled = lineup.slots.filter((s) => s.playerId === null).length;
      weekLineups.push({
        week,
        // The MEAN is discounted; the spread is not. A manager who leaves
        // points on the bench scores fewer points, not more predictable ones,
        // and scaling sigma with it would quietly narrow their win
        // probabilities as well as lowering them.
        total: lineup.total * realism,
        sigma: lineupSigma(lineup.slots),
        unfilled,
      });
      for (const slot of lineup.slots) {
        if (!slot.playerId) continue;
        const player = nameById.get(slot.playerId);
        // Credited to the position he was seated AS (plan R-3). With the
        // switch off nobody is dual-seated, so this is his primary.
        if (player) positionTotals[slot.playedAs ?? player.position] += slot.points;
      }
    }

    // What the simulation draws from: every projected week, playoff weeks
    // included, with the live week holding its scored points fixed.
    const simWeeks = new Map<number, { mean: number; sigma: number }>();
    for (const w of weekLineups) simWeeks.set(w.week, { mean: w.total, sigma: w.sigma });
    for (const week of projectedWeeks) {
      if (simWeeks.has(week)) continue;
      const lineup = buildOptimalLineup(slots, candidatesFor(week), slotMap);
      simWeeks.set(week, { mean: lineup.total * realism, sigma: lineupSigma(lineup.slots) });
    }
    const liveWeek = liveWeekLineup({
      live: input.live,
      week: currentWeek,
      rosterId: roster.sleeperRosterId,
      rosterPositions: league.rosterPositions,
      slotMap,
      players,
      candidates: candidatesFor(currentWeek),
      realism,
    });
    if (liveWeek) simWeeks.set(currentWeek, liveWeek);
    // A playoff week already played (leg 1 of a two-week round) is the score
    // that was really put up, not a new draw. Simulation only: points per week
    // stays an average of projections. A score Sleeper never gave is left out by
    // loadCompletedResults, so a 0 here is a real 0.
    if (!chopped) {
      for (const result of input.results.get(roster.sleeperRosterId) ?? []) {
        const played = result.week >= league.playoffWeekStart && result.week < currentWeek;
        if (played) {
          simWeeks.set(result.week, { mean: result.points, sigma: 0 });
        }
      }
    }

    const weekCount = Math.max(1, weekLineups.length);
    for (const position of PULSE_POSITIONS) {
      // Scaled by the same factor as the weekly totals above, so the position
      // breakdown still sums to the expected points per week. Leaving it
      // unscaled would put a set of numbers on the page that add up to a
      // different total than the one printed beside them.
      positionTotals[position] = (positionTotals[position] * realism) / weekCount;
    }

    const meanPoints = mean(weekLineups.map((w) => w.total));
    const sigma = mean(weekLineups.map((w) => w.sigma));
    const unfilledSlotRate =
      slots.length > 0
        ? mean(weekLineups.map((w) => w.unfilled / slots.length))
        : 0;

    // ----- lineup efficiency, graded on the upcoming week -----
    const upcomingCandidates = candidatesFor(currentWeek);
    const upcomingLineup = buildOptimalLineup(slots, upcomingCandidates, slotMap);

    const setSleeperIds =
      input.setLineups.get(`${currentWeek}|${roster.sleeperRosterId}`) ??
      roster.starterSleeperIds;
    const setPlayerIds = setSleeperIds
      .map((sid) => players.get(sid)?.playerId)
      .filter((id): id is string => Boolean(id));
    const setScore = scoreSetLineup(setPlayerIds, upcomingCandidates);

    let lineupEfficiency: number | null = null;
    let lineupPointsLost: number | null = null;
    if (setScore && upcomingLineup.total > 0) {
      lineupEfficiency = clamp(setScore.total / upcomingLineup.total, 0, 1);
      lineupPointsLost = Math.max(0, upcomingLineup.total - setScore.total);
    }

    // ----- reliability of the projected starters, weighted by their points -----
    let reliabilityWeighted = 0;
    let reliabilityWeight = 0;
    const starters: TeamWork["starters"] = [];
    for (const slot of upcomingLineup.slots) {
      if (!slot.playerId) continue;
      const entry = enriched.find((e) => e.player.playerId === slot.playerId);
      if (!entry) continue;
      reliabilityWeighted += entry.reliability * slot.points;
      reliabilityWeight += slot.points;
      starters.push({
        playerId: entry.player.playerId,
        name: entry.player.name,
        position: entry.player.position,
        points: round(slot.points, 2),
      });
    }
    const reliability =
      reliabilityWeight > 0 ? reliabilityWeighted / reliabilityWeight : 1;

    // ----- depth: what happens when the best starter at a position misses -----
    // Removing a player and refilling the lineup measures real replaceability,
    // which is what depth means. Averaged across the four skill positions so one
    // irreplaceable quarterback does not define the whole roster, plus the
    // three defensive ones once the switch seats defenders (plan R-9).
    const dropPcts: number[] = [];
    if (upcomingLineup.total > 0) {
      // A defensive position counts only when a starting slot takes it: a
      // benched DL in a league whose defensive slots take only LB would add a
      // zero drop and make the roster look deeper than it is. The offensive
      // list is unchanged, so the switch-off path is too.
      const depthPositions = (idpEnabled ? DEPTH_POSITIONS_IDP : DEPTH_POSITIONS).filter(
        (position) =>
          !isDefender(position) || slots.some((token) => (slotMap[token] ?? []).includes(position)),
      );
      for (const position of depthPositions) {
        const best = upcomingCandidates
          .filter((c) => c.position === position)
          .sort((a, b) => b.points - a.points)[0];
        if (!best) continue;
        const without = upcomingCandidates.filter(
          (c) => c.playerId !== best.playerId,
        );
        const reduced = buildOptimalLineup(slots, without, slotMap);
        dropPcts.push(
          (upcomingLineup.total - reduced.total) / upcomingLineup.total,
        );
      }
    }
    const depthDropoffPct = dropPcts.length > 0 ? mean(dropPcts) : 0;

    // ----- form: recent actual results against what we would have expected -----
    // Measured over the last FORM_WINDOW_WEEKS settled weeks, and only once
    // MIN_FORM_WEEKS have settled. One week is a single draw from the team's
    // distribution, and handing form its full weight off one draw, z-scored
    // across the league, let week 1 noise move every rank in every league on
    // the first Tuesday of the season.
    const completed = input.results.get(roster.sleeperRosterId) ?? [];
    let formRatio: number | null = null;
    let formWeeks = 0;
    // Like with like, or not at all (plan IDP-307). A settled week's total
    // includes every starter the league scored, defenders in a defensive slot
    // among them, and the projection here does not when those slots cannot be
    // filled. The ratio would then call every team in the league hot.
    const formUnmeasured = unprojectableSlotCount > 0 && completed.length >= MIN_FORM_WEEKS;
    if (!formUnmeasured && completed.length >= MIN_FORM_WEEKS && meanPoints > 0) {
      const recent = completed.slice(-FORM_WINDOW_WEEKS).map((r) => r.points);
      formRatio = mean(recent) / meanPoints;
      formWeeks = recent.length;
    }

    work.push({
      roster,
      players: enriched,
      byWeek,
      weekLineups,
      simWeeks,
      meanPoints,
      sigma,
      lineupEfficiency,
      lineupPointsLost,
      reliability,
      depthDropoffPct,
      unfilledSlotRate,
      formRatio,
      formWeeks,
      formUnmeasured,
      positionPoints: positionTotals,
      starters,
      usedLeagueScoring,
    });
  }

  // ---------- pass 2: schedule, simulation ----------

  const meanByRoster = new Map<number, number>();
  const sigmaByRoster = new Map<number, number>();
  const weeklyByRoster = new Map<
    number,
    Map<number, { mean: number; sigma: number }>
  >();
  for (const team of work) {
    meanByRoster.set(team.roster.sleeperRosterId, team.meanPoints);
    sigmaByRoster.set(team.roster.sleeperRosterId, team.sigma);
    weeklyByRoster.set(team.roster.sleeperRosterId, team.simWeeks);
  }

  // Where every team stands in the postseason, from the stored bracket once
  // the regular season is over. Null in a chopped league.
  const playoff = chopped
    ? null
    : playoffStates(
        work.map((t) => ({
          sleeperRosterId: t.roster.sleeperRosterId,
          wins: t.roster.wins,
          ties: t.roster.ties,
          pointsFor: t.roster.pointsFor,
          division: t.roster.division ?? null,
        })),
        league,
        regularSeasonOver,
      );

  const teamNameByRoster = new Map(
    work.map((t) => [t.roster.sleeperRosterId, t.roster.teamName]),
  );

  // Only unplayed regular season weeks feed the simulation.
  //
  // A chopped league previews every week it still has to play, with no
  // opponent attached. Carrying Sleeper's display pairing in would put a win
  // probability beside a game that cannot be won or lost, and a reader has no
  // way to tell that number from the ones that mean something.
  const upcomingSchedule: ScheduleWeek[] = chopped
    ? remainingWeeks.map((week) => ({
        week,
        opponents: new Map<number, number>(),
        isFinal: false,
      }))
    : input.schedule.filter(
        (w) =>
          !w.isFinal &&
          w.week >= currentWeek &&
          w.week < league.playoffWeekStart,
      );
  // The weekly preview. In the playoffs it is the bracket's own games, which
  // Sleeper publishes as ordinary pairings for the teams still playing; they
  // never feed the record or the seeding.
  const previewSchedule: ScheduleWeek[] = regularSeasonOver
    ? input.schedule.filter((w) => !w.isFinal && w.week >= currentWeek)
    : upcomingSchedule;

  const simTeams: SimTeam[] = work.map((team) => ({
    sleeperRosterId: team.roster.sleeperRosterId,
    wins: team.roster.wins,
    losses: team.roster.losses,
    ties: team.roster.ties,
    pointsFor: team.roster.pointsFor,
    weeks: weeklyByRoster.get(team.roster.sleeperRosterId) ?? new Map(),
    mean: team.meanPoints,
    sigma: team.sigma,
    division: team.roster.division ?? null,
  }));

  // Once the regular season is over the bracket is the stored one: games it
  // has settled are never redrawn, a team that lost one stays out, and the
  // field is the bracket's own when it names all of it.
  const bracket = playoff && playoff.phase !== "regular" ? playoff.facts : null;
  const simResults: Map<number, SimulationResult> = chopped
    ? new Map()
    : simulateSeason(simTeams, upcomingSchedule, {
        ...leagueSimOptions(league, settings.simulation),
        ...(bracket
          ? {
              playedPlayoffGames: bracket.played,
              eliminatedFromTitle: bracket.eliminated,
              playoffField: bracket.field,
            }
          : {}),
      });

  // The chopped answer, over the alive teams only. Same seeded generator and
  // the same per week distributions the bracket would have used, so two runs
  // over an unchanged league give the same odds rather than drifting.
  const survivalResults = chopped
    ? simulateSurvival(
        work.map<SurvivalTeam>((team) => ({
          rosterId: team.roster.sleeperRosterId,
          seasonPoints: team.roster.pointsFor,
          weeks: weeklyByRoster.get(team.roster.sleeperRosterId) ?? new Map(),
        })),
        remainingWeeks,
        { runs: settings.simulation.runs, seed: settings.simulation.seed, choppedPerWeek },
      )
    : null;

  // Strength of schedule and the per-week preview.
  const sosByRoster = new Map<number, number | null>();
  const weeklyDetail = new Map<number, PowerPulseTeamResult["weekly"]>();

  for (const team of work) {
    const rosterId = team.roster.sleeperRosterId;
    const detail: PowerPulseTeamResult["weekly"] = [];
    const opponentMeans: number[] = [];

    for (const week of previewSchedule) {
      const opponentId = week.opponents.get(rosterId) ?? null;
      const mine = weeklyByRoster.get(rosterId)?.get(week.week);
      const theirs =
        opponentId !== null
          ? weeklyByRoster.get(opponentId)?.get(week.week)
          : undefined;

      // Same normal approximation the simulation samples from.
      const winProb =
        mine && theirs
          ? winProbability(mine.mean, mine.sigma, theirs.mean, theirs.sigma)
          : null;
      // A mean of 0 is a roster with nothing projected, not a soft opponent.
      if (theirs && theirs.mean > 0) opponentMeans.push(theirs.mean);

      detail.push({
        week: week.week,
        opponentRosterId: opponentId,
        opponentName:
          opponentId !== null
            ? (teamNameByRoster.get(opponentId) ?? null)
            : null,
        mean: round(mine?.mean ?? 0, 2),
        sigma: round(mine?.sigma ?? 0, 2),
        winProb: winProb === null ? null : round(winProb, 4),
      });
    }

    // Null, never 0: a team with no game left has no schedule strength, and a
    // zero would rank and print as a real one. Once the regular season is over
    // the preview holds bracket games, which are not a schedule to grade.
    sosByRoster.set(
      rosterId,
      !regularSeasonOver && opponentMeans.length > 0 ? mean(opponentMeans) : null,
    );
    weeklyDetail.set(rosterId, detail);
  }

  // ---------- pass 3: normalize into the four components ----------

  // Rosters the simulation can actually resolve. A league that shrank keeps the
  // wider schedule it was created with, so `league_matchups` can still pair a
  // team against a roster that has since left. The simulation skips those games
  // because there is nobody to score against, and counting them as games played
  // anyway turned the missing opponent into a loss: every team's projected wins
  // and losses stopped adding up to its own schedule. Count only the games that
  // get played.
  const scoredRosterIds = new Set(work.map((t) => t.roster.sleeperRosterId));

  // A median-game league records two results a week (the head-to-head and the
  // game against the league median), and the roster's played record already
  // counts both, so the remaining weeks must count both too.
  const resultsPerWeek = league.medianMatch ? 2 : 1;
  const gamesTotal = (team: TeamWork): number => {
    const played = team.roster.wins + team.roster.losses + team.roster.ties;
    const remaining = upcomingSchedule.filter((w) => {
      const opponent = w.opponents.get(team.roster.sleeperRosterId);
      return opponent !== undefined && scoredRosterIds.has(opponent);
    }).length;
    return Math.max(1, played + remaining * resultsPerWeek);
  };

  const rawPoints = work.map((t) => t.meanPoints);
  const rawSchedule = work.map((t) => {
    const sim = simResults.get(t.roster.sleeperRosterId);
    return sim ? sim.expectedWins / gamesTotal(t) : 0;
  });
  // Depth is a penalty, so a smaller dropoff and fewer unfilled slots score higher.
  const rawDepth = work.map((t) => -(t.depthDropoffPct + t.unfilledSlotRate));
  const hasForm = work.some((t) => t.formRatio !== null);
  const rawForm = work.map((t) => t.formRatio ?? 1);

  const zPoints = zScores(rawPoints);
  const zSchedule = zScores(rawSchedule);
  const zDepth = zScores(rawDepth);
  const zForm = hasForm ? zScores(rawForm) : work.map(() => 0);

  // Only the components this league can actually measure are blended, and the
  // weight of one that cannot is shared out over the rest rather than left to
  // drag every score toward the middle. Form is absent until some games have
  // been played; the schedule component is absent all season in a chopped
  // league, where there is no opponent to be lucky or unlucky in.
  const activeWeights = shareOutWeights(settings.weights, {
    points: true,
    schedule: !chopped,
    depth: true,
    form: hasForm,
  });

  const composite = work.map(
    (_, i) =>
      activeWeights.points * zPoints[i] +
      activeWeights.schedule * zSchedule[i] +
      activeWeights.depth * zDepth[i] +
      activeWeights.form * zForm[i],
  );
  const zComposite = zScores(composite);

  const pulseValues = zComposite.map((z) => zToDisplay(z, settings.display));
  // Ranked on the composite, not on the rounded display value. zToDisplay
  // collapses the score onto 99 integers, so two teams the model separates
  // clearly can land on the same number and tie, which left the table showing
  // two thirds and no fourth and put the order between them at the mercy of
  // whatever order the rows came back in. The visible number still rounds; the
  // ordering behind it does not.
  const pulseRanks = rankDescending(zComposite);
  const pointsRanks = rankDescending(rawPoints);
  const scheduleRanks = rankDescending(rawSchedule);
  const depthRanks = rankDescending(rawDepth);
  const formRanks = hasForm
    ? rankDescending(work.map((t) => t.formRatio))
    : work.map(() => null);
  // Rank 1 = hardest remaining schedule.
  const sosRanks = rankDescending(
    work.map((t) => sosByRoster.get(t.roster.sleeperRosterId) ?? null),
  );
  const sosCount = sosRanks.filter((rank) => rank !== null).length;
  const efficiencyRanks = rankDescending(work.map((t) => t.lineupEfficiency));
  const reliabilityRanks = rankDescending(work.map((t) => t.reliability));

  // Only rank positions this league actually starts. A league with no kicker
  // slot leaves every team on 0.0 K points, and ranking that produces a
  // twelve-way tie for first that means nothing.
  const startablePositions = new Set<PulsePosition>();
  for (const slot of slots) {
    for (const position of slotMap[slot] ?? [])
      startablePositions.add(position);
  }

  const positionRankLookup: Record<string, (number | null)[]> = {};
  for (const position of PULSE_POSITIONS) {
    positionRankLookup[position] = startablePositions.has(position)
      ? rankDescending(
          work.map((t) =>
            t.positionPoints[position] > 0 ? t.positionPoints[position] : null,
          ),
        )
      : work.map(() => null);
  }

  // ---------- assemble ----------

  return work.map((team, i) => {
    const rosterId = team.roster.sleeperRosterId;
    const sim = simResults.get(rosterId);
    const survival = survivalResults?.get(rosterId) ?? null;
    const games = gamesTotal(team);
    const sos = sosByRoster.get(rosterId) ?? null;
    const expectedWins = sim?.expectedWins ?? 0;
    const playoffState = playoff?.states.get(rosterId);
    // Once the title game is played the odds are the result: the champion is
    // certain, everyone else is out, and the field is the field.
    const complete = playoff?.phase === "complete";
    const titleOdds = complete
      ? playoffState?.status === "champion" ? 1 : 0
      : (sim?.titleOdds ?? 0);
    const playoffOdds = complete
      ? playoffState?.seed !== null && playoffState?.seed !== undefined ? 1 : 0
      : (sim?.playoffOdds ?? 0);

    const positionRanks: Record<string, number | null> = {};
    const positionPoints: Record<string, number> = {};
    for (const position of PULSE_POSITIONS) {
      if (!startablePositions.has(position)) continue;
      positionRanks[position] = positionRankLookup[position][i];
      positionPoints[position] = round(team.positionPoints[position], 2);
    }

    const result: PowerPulseTeamResult = {
      rosterRowId: team.roster.id,
      sleeperRosterId: rosterId,
      teamName: team.roster.teamName,
      powerPulse: pulseValues[i],
      pulseRank: pulseRanks[i],
      scorePoints: zToDisplay(zPoints[i], settings.display),
      scorePointsRank: pointsRanks[i],
      scoreSchedule: chopped ? null : zToDisplay(zSchedule[i], settings.display),
      scoreScheduleRank: chopped ? null : scheduleRanks[i],
      scoreDepth: zToDisplay(zDepth[i], settings.display),
      scoreDepthRank: depthRanks[i],
      scoreForm: hasForm ? zToDisplay(zForm[i], settings.display) : null,
      scoreFormRank: formRanks[i],
      expectedPointsPerWeek: round(team.meanPoints, 2),
      expectedPointsStdev: round(team.sigma, 2),
      expectedWins: chopped ? null : round(expectedWins, 2),
      projectedWins: chopped ? null : round(expectedWins, 1),
      projectedLosses: chopped
        ? null
        : round(Math.max(0, games - expectedWins), 1),
      projectedTies: chopped ? null : 0,
      playoffOdds: chopped ? null : round(playoffOdds, 4),
      byeOdds: chopped ? null : round(sim?.byeOdds ?? 0, 4),
      titleOdds: chopped ? null : round(titleOdds, 4),
      lastPlaceOdds: chopped ? null : round(sim?.lastPlaceOdds ?? 0, 4),
      sosPoints: chopped || sos === null ? null : round(sos, 2),
      sosRank: chopped ? null : sosRanks[i],
      lineupEfficiency:
        team.lineupEfficiency === null ? null : round(team.lineupEfficiency, 4),
      lineupEfficiencyRank: efficiencyRanks[i],
      lineupPointsLost:
        team.lineupPointsLost === null ? null : round(team.lineupPointsLost, 2),
      reliabilityScore: round(team.reliability, 4),
      reliabilityRank: reliabilityRanks[i],
      chopped,
      chopOddsThisWeek: survival ? round(survival.pChoppedThisWeek, 4) : null,
      surviveAllOdds: survival ? round(survival.pWin, 4) : null,
      expectedWeeksAlive: survival
        ? round(survival.expectedWeeksAlive, 2)
        : null,
      weekly: weeklyDetail.get(rosterId) ?? [],
      drivers: [],
      components: {
        positionPoints,
        positionRanks,
        starters: team.starters,
        depthDropoffPct: round(team.depthDropoffPct, 4),
        unfilledSlotRate: round(team.unfilledSlotRate, 4),
        formRatio: team.formRatio === null ? null : round(team.formRatio, 4),
        formWeeks: team.formWeeks,
        ...(team.formUnmeasured ? { formUnmeasured: "unprojected-slots" as const } : {}),
        usedLeagueScoring: team.usedLeagueScoring,
        weeksProjected: team.weekLineups.length,
        ...(playoffState ? { playoff: playoffState } : {}),
      },
    };

    result.drivers = buildDrivers(result, work.length, sosCount);
    return result;
  });
}

/**
 * The live week for one roster: what its locked starters have already scored,
 * plus the best lineup its unplayed players can still put in the open slots.
 *
 * Sleeper's starters array is positional over the league's starting tokens,
 * so starter i sits in the i-th starting token. A starter whose NFL game has
 * kicked off (or who has no team, and so no game to come) is locked: his slot
 * is spent and his points so far count. While his game is still going, what is
 * left of his projection counts too, with a spread to match, by the same rule
 * the Schedule page uses (sideState in lib/league-schedule/win-chance.ts). Once
 * it is over he adds nothing more. Every other slot is filled from the players
 * whose game is still to come, the bench included, because those are the moves
 * a manager can still make. Points already scored carry no spread.
 *
 * Null when there is no live data for this roster or this week, which leaves
 * the week projected whole. Exported for the tests.
 */
export function liveWeekLineup(args: {
  live: LiveWeekData | null | undefined;
  week: number;
  rosterId: number;
  rosterPositions: string[];
  slotMap: Record<string, PulsePosition[]>;
  /** Keyed by Sleeper player id. */
  players: Map<string, PlayerRow>;
  candidates: LineupCandidate[];
  realism: number;
}): { mean: number; sigma: number } | null {
  const { live, week } = args;
  if (!live || live.week !== week) return null;
  const set = live.rosters.get(args.rosterId);
  if (!set) return null;

  const isLocked = (sleeperId: string): boolean => {
    const team = args.players.get(sleeperId)?.team ?? null;
    return team === null || live.startedTeams.has(team);
  };

  const byPlayerId = new Map(args.candidates.map((c) => [c.playerId, c]));
  const locked: StarterState[] = [];
  const openSlots: string[] = [];
  const spent = new Set<string>();
  let starterIndex = 0;
  for (const token of args.rosterPositions) {
    if (NON_STARTING_SLOTS.has(token)) continue;
    const sid = set.starters[starterIndex] ?? "";
    starterIndex += 1;
    // A slot this model cannot fill (a defensive slot with the IDP switch
    // off) is outside the projection on both sides, so it stays out here too.
    if (!args.slotMap[token]?.length) continue;
    if (sid && sid !== "0" && isLocked(sid)) {
      const player = args.players.get(sid);
      const team = player?.team ?? null;
      const projection = player ? byPlayerId.get(player.playerId) : undefined;
      locked.push({
        projected: projection?.points ?? null,
        sigma: projection?.sigma ?? null,
        actual: set.points.get(sid) ?? 0,
        started: true,
        finished: team === null || live.finishedTeams.has(team),
      });
      spent.add(sid);
    } else {
      openSlots.push(token);
    }
  }

  // Players still to play, by FF Beacon id. A benched player whose game has
  // started cannot be moved in, so he is not a candidate.
  const playable = new Set<string>();
  for (const [sid, player] of args.players) {
    if (spent.has(sid) || isLocked(sid)) continue;
    playable.add(player.playerId);
  }
  const lineup = buildOptimalLineup(
    openSlots,
    args.candidates.filter((c) => playable.has(c.playerId)),
    args.slotMap,
  );
  const started = sideState(locked);
  // Realism discounts lineup choices still to be made, so a locked starter is
  // not discounted.
  return {
    mean: started.banked + started.remainingMean + lineup.total * args.realism,
    sigma: Math.hypot(started.remainingSigma, lineupSigma(lineup.slots)),
  };
}

/**
 * Zero the components this league cannot measure and scale the rest so the
 * four still add up to what they did before. Returning the weights untouched
 * when nothing is missing keeps an ordinary league on exactly the arithmetic
 * it had before any of this existed.
 */
function shareOutWeights(
  weights: PowerPulseSettings["weights"],
  active: Record<keyof PowerPulseSettings["weights"], boolean>,
): PowerPulseSettings["weights"] {
  const keys = ["points", "schedule", "depth", "form"] as const;
  if (keys.every((k) => active[k])) return weights;
  const total = keys.reduce((sum, k) => sum + weights[k], 0);
  const kept = keys.reduce((sum, k) => sum + (active[k] ? weights[k] : 0), 0);
  if (kept <= 0) return { points: 0, schedule: 0, depth: 0, form: 0 };
  const scale = total / kept;
  return {
    points: active.points ? weights.points * scale : 0,
    schedule: active.schedule ? weights.schedule * scale : 0,
    depth: active.depth ? weights.depth * scale : 0,
    form: active.form ? weights.form * scale : 0,
  };
}

/** Chop odds at or above this get called out as danger. Percent. */
const CHOP_DANGER_PCT = 15;
/** Chop odds at or below this get called out as safe. Percent. */
const CHOP_SAFE_PCT = 2;

/** Positions the depth component knocks the best starter out of. */
const DEPTH_POSITIONS: readonly PulsePosition[] = ["QB", "RB", "WR", "TE"];
const DEPTH_POSITIONS_IDP: readonly PulsePosition[] = [...DEPTH_POSITIONS, ...IDP_POSITIONS];

/** Settled weeks the form ratio looks back over. */
const FORM_WINDOW_WEEKS = 3;
/** Settled weeks before form is measured at all. One week is one draw. */
const MIN_FORM_WEEKS = 2;

/** "2 weeks" or "3 weeks", for the driver sentence. Never claims three off two. */
function formWeeksPhrase(weeks: number): string {
  return weeks === 1 ? "week" : `${weeks} weeks`;
}

function ordinal(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  if (mod10 === 1) return `${n}st`;
  if (mod10 === 2) return `${n}nd`;
  if (mod10 === 3) return `${n}rd`;
  return `${n}th`;
}

/**
 * The plain-language reasons behind a score. This is what turns Power Pulse
 * from a number into an argument, and it is the part a screen reader can read
 * usefully. Ordered strongest first, capped at four.
 */
function buildDrivers(
  result: PowerPulseTeamResult,
  teamCount: number,
  /** Teams with a schedule left to rank, which is what `sosRank` counts in. */
  sosCount: number,
): PowerPulseDriver[] {
  const drivers: PowerPulseDriver[] = [];
  const top = Math.max(1, Math.ceil(teamCount / 4));
  const bottom = teamCount - top + 1;

  if (result.scorePointsRank !== null && result.scorePointsRank <= top) {
    drivers.push({
      label: "Scores more than almost anyone",
      detail: `${ordinal(result.scorePointsRank)} in projected points per week at ${result.expectedPointsPerWeek.toFixed(1)}.`,
      tone: "good",
    });
  } else if (
    result.scorePointsRank !== null &&
    result.scorePointsRank >= bottom
  ) {
    drivers.push({
      label: "Not enough weekly scoring",
      detail: `${ordinal(result.scorePointsRank)} of ${teamCount} at ${result.expectedPointsPerWeek.toFixed(1)} projected points per week.`,
      tone: "bad",
    });
  }

  // A chopped league asks two questions and no others: do I go out this week,
  // and am I the one left at the end.
  if (result.chopped && result.chopOddsThisWeek !== null) {
    const chance = result.chopOddsThisWeek * 100;
    if (chance >= CHOP_DANGER_PCT) {
      drivers.push({
        label: "In real danger this week",
        detail: `A ${chance.toFixed(0)}% chance of being chopped this week.`,
        tone: "bad",
      });
    } else if (chance <= CHOP_SAFE_PCT) {
      drivers.push({
        label: "Safe this week",
        detail: `A ${chance.toFixed(1)}% chance of being chopped this week.`,
        tone: "good",
      });
    }
  }

  if (result.sosRank !== null && result.sosPoints !== null) {
    const sosTop = Math.max(1, Math.ceil(sosCount / 4));
    if (result.sosRank >= sosCount - sosTop + 1) {
      drivers.push({
        label: "Easy remaining schedule",
        detail: `Opponents average ${result.sosPoints.toFixed(1)} points per week, ${ordinal(sosCount - result.sosRank + 1)} lightest in the league.`,
        tone: "good",
      });
    } else if (result.sosRank <= sosTop) {
      drivers.push({
        label: "Brutal remaining schedule",
        detail: `Opponents average ${result.sosPoints.toFixed(1)} points per week, ${ordinal(result.sosRank)} toughest in the league.`,
        tone: "bad",
      });
    }
  }

  // Best position, but only when the team actually produces there. A position
  // the league does not start scores zero for everyone and means nothing.
  const bestPosition = Object.entries(result.components.positionRanks)
    .filter(
      ([position, rank]) =>
        rank !== null &&
        rank <= Math.max(1, Math.ceil(teamCount / 6)) &&
        (result.components.positionPoints[position] ?? 0) > 0,
    )
    .sort((a, b) => (a[1] as number) - (b[1] as number))[0];
  if (bestPosition) {
    drivers.push({
      label: `${bestPosition[0]} room carries this team`,
      detail: `${ordinal(bestPosition[1] as number)} in weekly ${bestPosition[0]} output at ${(result.components.positionPoints[bestPosition[0]] ?? 0).toFixed(1)} points per week.`,
      tone: "good",
    });
  }

  if (result.components.depthDropoffPct > 0.16) {
    drivers.push({
      label: "Top heavy",
      detail: `Loses ${(result.components.depthDropoffPct * 100).toFixed(0)}% of weekly output when a position's best starter misses time.`,
      tone: "bad",
    });
  } else if (result.scoreDepthRank !== null && result.scoreDepthRank <= top) {
    drivers.push({
      label: "Deep enough to absorb injuries",
      detail: `Only loses ${(result.components.depthDropoffPct * 100).toFixed(0)}% of weekly output when a position's best starter misses time.`,
      tone: "good",
    });
  }

  if (
    result.lineupEfficiency !== null &&
    result.lineupEfficiency < 0.97 &&
    result.lineupPointsLost !== null &&
    result.lineupPointsLost > 0.5
  ) {
    drivers.push({
      label: "Points sitting on the bench",
      detail: `The current lineup captures ${(result.lineupEfficiency * 100).toFixed(0)}% of its best possible score, giving up ${result.lineupPointsLost.toFixed(1)} points.`,
      tone: "bad",
    });
  }

  if (
    result.components.formRatio !== null &&
    result.components.formRatio > 1.08
  ) {
    drivers.push({
      label: "Running hot",
      detail: `Scoring ${((result.components.formRatio - 1) * 100).toFixed(0)}% above projection over the last ${formWeeksPhrase(result.components.formWeeks)}.`,
      tone: "good",
    });
  } else if (
    result.components.formRatio !== null &&
    result.components.formRatio < 0.92
  ) {
    drivers.push({
      label: "Running cold",
      detail: `Scoring ${((1 - result.components.formRatio) * 100).toFixed(0)}% below projection over the last ${formWeeksPhrase(result.components.formWeeks)}.`,
      tone: "bad",
    });
  }

  if (drivers.length === 0) {
    drivers.push({
      label: "Middle of the pack",
      detail: `Projects for ${result.expectedPointsPerWeek.toFixed(1)} points per week with no standout strength or weakness.`,
      tone: "neutral",
    });
  }

  return drivers.slice(0, 4);
}

export { stdev };
