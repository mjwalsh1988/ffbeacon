/**
 * How a computer team picks (plan sections 9, 12.17 and 21.4).
 *
 * Owns chooseCpuPick, used for computer teams and for a person whose time ran out.
 * Slot fit, open spots, the reach penalty and the youth score come from the On The
 * Clock engine. What a player is worth to a team is in cpu-worth.ts, how many it
 * wants at a position in roster-shape.ts, and what it weighs in cpu-signals.ts. The
 * numbers come from the team's mode profile. This file never asks which mode it is,
 * so a new mode needs no change here. Pure, and the same room, pick number, weights
 * and board always give the same pick.
 *
 * The order of the pool is part of that. The players considered and every tie
 * follow it, so the caller must pass the pool in PoolSnapshot order each time. The
 * weights are the ones the room froze at its start (resolveRoomCpu). Nothing here
 * reads a setting.
 *
 * A figure we do not have is never read as zero. Missing production scores the
 * middle. An entry with no stored value gets no credit for value, and its value
 * stays null in the explanation. Injuries we could not read are unknown, not healthy
 * (availability.ts).
 */

import type { DraftPosition, RankedPlayer } from "@/lib/on-the-clock/board-types";
import {
  assignToSlots,
  reachScoreFor,
  slotFitFor,
  tallyPositions,
  youthScore,
  type OpenSlots,
  type SlotLabel,
} from "@/lib/on-the-clock/recommend";
import { availabilityShare, injuryClass, isOutNow, pointsWhenHealthy, type InjuryClass } from "./availability";
import { takeoverCpuMode, type CpuModeProfile } from "./cpu-modes";
import { scoreSignals, weighSignals, type SignalFacts, type SignalId } from "./cpu-signals";
import type { RoomCpuWeights } from "./cpu-weights";
import { picksPastPrice, positionLeans, storedValue, teamWorth, type WorthContext } from "./cpu-worth";
import { patienceOf, worryOf } from "./patience";
import { countRookiePicks, remainingRookiePicks } from "./rookie-picks";
import { buildTeamRoster, type TeamRoster } from "./roster";
import { BENCH_FOR_BACKUPS, ROSTER_POSITIONS, rosterShape, type RosterPosition, type RosterShape } from "./roster-shape";
import { roomRandom, textRandom } from "./seed";
import { maxAtPosition } from "./settings";
import {
  lastCallOf,
  requiredStarters,
  runningOutOf,
  scarcityOf,
  someTeamShort,
  starterNeed,
  startsTwoQuarterbacks,
} from "./starter-need";
import {
  starterCount,
  type DraftKindRules,
  type DraftKindSlug,
  type FormatChoice,
  type LineupSlots,
  type PlayerEntry,
  type PoolEntry,
  type ResolvedCpuPlan,
  type RoomPick,
  type RoomSettings,
} from "./types";

/** The score of anything we have no figure for. */
const NEUTRAL = 0.5;

/** A superflex team finishes with at least this many quarterbacks. */
export const MIN_QB_SUPERFLEX = 2;

/** Decimal multiplication can land a hair off, so 100 x 1.12 is not exactly 112. */
const ROUNDING = 1e-6;

/**
 * When every option worth drawing is a reach, or a starter's last call has come, one worth
 * this share of the least of them will do.
 */
const SETTLE_SHARE = 0.7;

/** A spare quarterback or tight end almost never plays, so each one counts as this many. */
const SPARE_COUNTS = 2;

/** How far topFall moves by player and room, as times the mode's number. */
const TOP_FALL_RANGE = [0.6, 2] as const;
/** The best few never fall further than the mode's number, only less far. People do not let them. */
const TOP_FEW = 3;

/** The earlier of a player's rank and ADP. Nobody has to take him before it. A rookie pick has none. */
function earliestPrice(entry: PoolEntry): number {
  return entry.kind === "player" ? Math.min(entry.overallRank, entry.adp ?? Infinity) : 0;
}

/** Halfway between his rank and his ADP is inside round 1, so nobody doubts he belongs there. */
function isFirstRounder({ overallRank, adp }: PlayerEntry, teams: number): boolean {
  return (overallRank + (adp ?? overallRank)) / 2 <= teams;
}

/** How many hurt players a team may take over a draft this long. A stash late in a long draft is normal. */
export function maxOutFor(maxOut: CpuModeProfile["maxOut"], rounds: number, rules: DraftKindRules): number {
  return maxOut.total + Math.max(0, Math.floor((rounds - rules.stashFromRound) / rules.stashEvery));
}

const NO_OPEN_SPOTS: OpenSlots = { QB: 0, RB: 0, WR: 0, TE: 0, FLEX: 0, SUPER_FLEX: 0, K: 0, DEF: 0 };
/** Need for a quarterback the team still owes itself when somebody else sits in the superflex spot. */
const OWED_NEED = 0.7;
/** Need for an entry that can only sit on the bench, such as a rookie pick. */
const BENCH_FIT = slotFitFor("QB", NO_OPEN_SPOTS);

export interface CpuPickInput {
  roomId: string;
  /** The room's draft kind, which decides the takeover mode. App code always sends it (kind-calls.test.ts). */
  kind?: DraftKindSlug;
  /** The overall pick being made. With the room id it seeds the draw. */
  pickNo: number;
  seat: number;
  /** The draft order says how long the team waits for its next pick. Left out means snake. */
  settings: Pick<RoomSettings, "teams" | "rounds" | "lineup"> & Partial<Pick<RoomSettings, "draftOrder">>;
  format: Pick<FormatChoice, "isSuperflex" | "isTePremium">;
  /** The room's whole frozen pool, in PoolSnapshot order. */
  pool: readonly PoolEntry[];
  /** Every pick made in the room so far, by every team. */
  picks: readonly RoomPick[];
  /** The room's frozen weights, from resolveRoomCpu. */
  weights: RoomCpuWeights;
  /** The seat's mode. Left out, null or not among the weights means the takeover mode. */
  plan?: ResolvedCpuPlan | null;
  /** A person's queued entry ids, in order. Leave out for a computer team. */
  queue?: readonly string[];
}

/** Every signal runs from 0 to 1, except need, which a format nudge can lift past 1. */
export type CandidateScore = Record<SignalId, number> & {
  entry: PoolEntry;
  /** The open starting spot it would fill. Null means the bench. */
  slot: SlotLabel | null;
  /** What it is worth to this team. Null when no value is stored. */
  planValue: number | null;
  injury: InjuryClass;
  total: number;
  /** A rookie pick passed over because too many starting spots are open. */
  heldBack: boolean;
};

export interface CpuPickExplanation {
  /**
   * queue: a person's own queue. value: the value override. fall: a player who waited
   * too long. need: a starter at a position that is running out. draw: top three.
   */
  reason: "queue" | "value" | "fall" | "need" | "draw";
  plan: ResolvedCpuPlan;
  /** Open starting spots before this pick, not counting kicker and defense. */
  openStarters: number;
  /**
   * True when the pick had to fill a starting spot to finish the lineup in time,
   * or, near the end, a position the team is too thin at.
   */
  mustFillStarter: boolean;
  /** Best total first. Empty for a queue pick. */
  candidates: CandidateScore[];
}

export interface CpuPick {
  entry: PoolEntry;
  explanation: CpuPickExplanation;
}

/** Players still on the board by rank, then the next rookie pick if there is one. */
function entriesOnBoard(input: CpuPickInput): PoolEntry[] {
  const taken = new Set(input.picks.map((pick) => pick.entryId));
  const players = input.pool.filter((entry) => entry.kind === "player" && !taken.has(entry.entryId));
  const nextRookiePick = remainingRookiePicks(
    input.pool,
    countRookiePicks(input.picks),
    input.settings.teams,
  ).slice(0, 1);
  return [...players, ...nextRookiePick];
}

/** The On The Clock engine's player shape. */
function toRankedPlayer(entry: PlayerEntry, value: number): RankedPlayer {
  return {
    playerId: entry.playerId,
    sleeperId: entry.sleeperId,
    name: entry.name,
    position: entry.position,
    team: entry.nflTeam,
    overallRank: entry.overallRank,
    positionRank: entry.positionRank,
    tier: entry.tier,
    value,
    isRookie: entry.isRookie,
    ageDecimal: entry.ageDecimal ?? undefined,
  };
}

/**
 * The best valued player at each position. reachScoreFor only looks for that
 * player, so handing it these gives the same answer as the whole board.
 */
function positionLeaders(board: readonly PoolEntry[]): RankedPlayer[] {
  const leaders = new Map<DraftPosition, RankedPlayer>();
  for (const entry of board) {
    if (entry.kind !== "player" || entry.value === null) continue;
    const leader = leaders.get(entry.position);
    if (!leader || entry.value > leader.value) {
      leaders.set(entry.position, toRankedPlayer(entry, entry.value));
    }
  }
  return [...leaders.values()];
}

/**
 * The share of the other known figures this one beats, ties counting half. A
 * share keeps the middle at 0.5 however far above or below zero the figures run.
 */
function shareBeaten(figure: number | null, known: readonly number[]): number {
  if (figure === null || known.length < 2) return NEUTRAL;
  const below = known.filter((other) => other < figure).length;
  const tied = known.filter((other) => other === figure).length - 1;
  return (below + tied / 2) / (known.length - 1);
}

/** The first entry with the highest value, so equal values go to the better rank. */
function bestByValue(
  entries: readonly PoolEntry[],
  valueOf: (entry: PoolEntry) => number | null,
): { entry: PoolEntry; value: number } | null {
  let best: { entry: PoolEntry; value: number } | null = null;
  for (const entry of entries) {
    const value = valueOf(entry);
    if (value !== null && (best === null || value > best.value)) best = { entry, value };
  }
  return best;
}

function drawFromTop(ranked: readonly CandidateScore[], odds: readonly number[], random: () => number) {
  const top = ranked.slice(0, odds.length);
  let roll = random() * top.reduce((sum, _, i) => sum + odds[i], 0);
  for (let i = 0; i < top.length; i += 1) {
    roll -= odds[i];
    if (roll < 0) return top[i];
  }
  return top[0];
}

/** Starting spots still open once these players are placed. */
function openSpots(have: Record<DraftPosition, number>, lineup: LineupSlots): number {
  return Object.values(assignToSlots(have, lineup)).reduce((sum, open) => sum + open, 0);
}

/** Spots for backs and receivers, the flex spots included. */
const wideSpots = ({ RB, WR, FLEX }: Pick<LineupSlots, "RB" | "WR" | "FLEX">) => RB + WR + FLEX;

/** Picks it takes to reach minQbs quarterbacks and fill every starting spot. */
function picksToFinish(have: Record<DraftPosition, number>, lineup: LineupSlots, minQbs: number): number {
  const missing = Math.max(0, minQbs - have.QB);
  return missing + openSpots({ ...have, QB: have.QB + missing }, lineup);
}

/** True when the team's picks just before this one are all rookie picks, up to the most in a row. */
function atRookiePickRun(teamPicks: readonly RoomPick[], pickNo: number, most: number): boolean {
  const latest = teamPicks
    .filter((pick) => pick.pickNo < pickNo)
    .sort((a, b) => b.pickNo - a.pickNo)
    .slice(0, most);
  return latest.length === most && latest.every((pick) => pick.kind === "rookie_pick");
}

/** What the team has, and what it wants, before this pick. */
interface TeamState {
  profile: CpuModeProfile;
  roster: TeamRoster;
  have: Record<DraftPosition, number>;
  /** The same, without players listed out. */
  healthy: Record<DraftPosition, number>;
  shape: RosterShape;
  /** The most rookie picks the team may hold now. */
  rookieLimit: number;
  /** Players listed out that it already has, and the most it may have now. */
  out: number;
  maxOut: number;
}

function readTeam(input: CpuPickInput, teamPicks: readonly RoomPick[], profile: CpuModeProfile): TeamState {
  const { settings, format, weights, pool } = input;
  const { rounds, lineup } = settings;
  const superflex = startsTwoQuarterbacks(format.isSuperflex, lineup);
  const roster = buildTeamRoster(lineup, teamPicks);
  const byId = new Map(pool.map((entry) => [entry.entryId, entry]));
  const mine = teamPicks.flatMap((pick) => (pick.kind === "player" ? [pick] : []));
  const isOut = (entryId: string) => {
    const entry = byId.get(entryId);
    return entry !== undefined && isOutNow(entry);
  };

  // Rookie picks take roster spots, so the players a team ends with depend on them. They
  // never take the few bench spots a big lineup leaves for backups.
  const mostRookies = Math.max(
    0,
    Math.min(
      Math.floor(rounds * profile.rookiePicks.maxShare + ROUNDING),
      rounds - starterCount(lineup) - BENCH_FOR_BACKUPS,
    ),
  );
  const held = roster.rookiePicks.length;
  const left = remainingRookiePicks(pool, countRookiePicks(input.picks), settings.teams).length;
  const expected = Math.max(held, Math.min(mostRookies, held + Math.min(left, rounds - teamPicks.length)));
  return {
    profile,
    roster,
    have: tallyPositions(mine.map((pick) => pick.position)),
    healthy: tallyPositions(mine.filter((pick) => !isOut(pick.entryId)).map((pick) => pick.position)),
    shape: rosterShape({
      lineup,
      players: rounds - expected,
      isSuperflex: superflex,
      isTePremium: format.isTePremium,
      teams: settings.teams,
      roster: profile.roster,
      rules: weights.rules,
      leans: profile.positionLean > 0 ? positionLeans(input.roomId, input.seat) : undefined,
      maxFor: (position) => maxAtPosition(position, rounds, superflex, weights, lineup),
    }),
    rookieLimit:
      roster.openStarterCountBeforeKickers === 0
        ? mostRookies
        : Math.min(mostRookies, profile.rookiePicks.maxWhileOpen),
    out: mine.filter((pick) => isOut(pick.entryId)).length,
    maxOut: teamPicks.length < weights.rules.earlyRounds
        ? profile.maxOut.early
        : maxOutFor(profile.maxOut, rounds, weights.rules),
  };
}

function isRosterPosition(position: DraftPosition): position is RosterPosition {
  return position !== "K" && position !== "DEF";
}

/** Positions with one starting spot, or two in superflex, where a bench player rarely plays. */
function isSingleSlot(position: DraftPosition): position is "QB" | "TE" {
  return position === "QB" || position === "TE";
}

/** How many of a kind of entry the team has, and the most it may take. */
function countAndLimit(entry: PoolEntry, team: TeamState, lineup: LineupSlots): { count: number; limit: number } {
  if (entry.kind === "rookie_pick") return { count: team.roster.rookiePicks.length, limit: team.rookieLimit };
  const count = team.have[entry.position];
  return { count, limit: isRosterPosition(entry.position) ? team.shape[entry.position].cap : lineup[entry.position] };
}

/**
 * The pick, or null when nothing is left that the team may take: an empty board,
 * or only kickers, defenses and rookie picks past their limits. A real pool has
 * far more players than a room has picks, so a room does not reach that.
 */
export function chooseCpuPick(input: CpuPickInput): CpuPick | null {
  const { settings, format, weights } = input;
  const takeover = takeoverCpuMode(input.kind);
  const plan = input.plan && Object.hasOwn(weights.modes, input.plan) ? input.plan : takeover.slug;
  const profile = weights.modes[plan] ?? takeover.profile;
  const board = entriesOnBoard(input);
  if (board.length === 0) return null;

  const teamPicks = input.picks.filter((pick) => pick.seat === input.seat);
  const team = readTeam(input, teamPicks, profile);
  const { roster, have, shape } = team;
  const openStarters = roster.openStarterCountBeforeKickers;

  const queued = input.queue
    ?.map((entryId) => board.find((entry) => entry.entryId === entryId))
    .find((entry) => entry !== undefined);
  if (queued) {
    return {
      entry: queued,
      explanation: { reason: "queue", plan, openStarters, mustFillStarter: false, candidates: [] },
    };
  }

  const superflex = startsTwoQuarterbacks(format.isSuperflex, settings.lineup);
  // Counted from the team's own picks, not the round on the clock, so it holds
  // when the owner has removed an early pick and it is being filled last.
  const picksLeft = settings.rounds - teamPicks.length;

  const fitFor = (entry: PoolEntry) =>
    entry.kind === "player" ? slotFitFor(entry.position, roster.open) : BENCH_FIT;

  // A bench player never leaves a team with far more of one of running back and receiver
  // than of the other.
  const unbalances = (entry: PoolEntry) => {
    if (entry.kind !== "player" || (entry.position !== "RB" && entry.position !== "WR")) return false;
    const other = have[entry.position === "RB" ? "WR" : "RB"];
    return fitFor(entry).slot === null && have[entry.position] + 1 > other * profile.roster.backReceiverRatio;
  };

  const required = requiredStarters(settings.lineup, superflex);
  // A back or receiver may sit in the superflex spot. The second quarterback is still owed
  // then, and is no spare. A mode that never waits takes them before it comes to that.
  const isOwedQb = (entry: PoolEntry) =>
    profile.patience > 0 && entry.kind === "player" && entry.position === "QB" && have.QB < required.QB;

  // One spare quarterback or tight end is plenty while another team still needs a starter.
  const isHoard = (entry: PoolEntry) =>
    profile.lastCall > 0 &&
    entry.kind === "player" &&
    isSingleSlot(entry.position) &&
    have[entry.position] > required[entry.position] &&
    someTeamShort(input.picks, settings.teams, entry.position, required[entry.position]);

  // Rules 9 and 11: position limits, and K and DEF only late and only to start. A team
  // with its share of players listed out passes on the next one.
  const rookieRun = atRookiePickRun(teamPicks, input.pickNo, weights.maxRookiePicksInARow);
  const allowed = board.filter((entry) => {
    if (entry.kind === "player" && (entry.position === "K" || entry.position === "DEF")) {
      return picksLeft <= weights.kickerDefenseFinalRounds && roster.open[entry.position] > 0;
    }
    if (entry.kind === "rookie_pick" && rookieRun) return false;
    if (team.out >= team.maxOut && isOutNow(entry)) return false;
    if (unbalances(entry)) return false;
    const { count, limit } = countAndLimit(entry, team, settings.lineup);
    return count < limit;
  });
  const fillers = allowed.filter((entry) => fitFor(entry).slot !== null);

  // Only a player who starts will do once every pick left is needed for the
  // lineup (it may have as many spots as rounds), or every pick up to its deadline.
  const { K, DEF } = settings.lineup;
  const picksToDeadline = starterCount(settings.lineup) - K - DEF + weights.lineupGraceRounds - teamPicks.length;
  const mustFillLineup =
    fillers.length > 0 &&
    (picksLeft <= roster.openStarterCount || (openStarters > 0 && picksToDeadline <= openStarters));

  // The same for a superflex team's second quarterback, who may start or sit.
  // The lineup comes first when there is no room for both.
  const qbsAllowed = allowed.filter((entry) => entry.kind === "player" && entry.position === "QB").length;
  const minQbs = superflex ? Math.min(MIN_QB_SUPERFLEX, have.QB + qbsAllowed) : 0;
  const needed = picksToFinish(have, settings.lineup, minQbs);
  const finishers =
    !mustFillLineup && have.QB < minQbs && picksLeft <= needed
      ? allowed.filter((entry) => {
          if (entry.kind !== "player") return false;
          const after = { ...have, [entry.position]: have[entry.position] + 1 };
          return picksToFinish(after, settings.lineup, minQbs) < needed;
        })
      : [];

  // Then the floors: a team ends with enough healthy players at every position.
  const short = (position: RosterPosition) => Math.max(0, shape[position].floor - team.healthy[position]);
  const wideOwed = Math.max(0, shape.wideFloor - team.healthy.RB - team.healthy.WR - short("RB") - short("WR"));
  const thin = ROSTER_POSITIONS.filter(
    (position) => short(position) > 0 || (wideOwed > 0 && (position === "RB" || position === "WR")),
  );
  const owed = ROSTER_POSITIONS.reduce((sum, position) => sum + short(position), wideOwed);
  // The picks kept for a kicker and a defense are not free.
  const picksFree = picksLeft - roster.open.K - roster.open.DEF;
  const bench =
    profile.roster.benchFloor > 0 && !mustFillLineup && finishers.length === 0 && owed > 0 && picksFree <= owed + 1
      ? allowed.filter(
          (entry) =>
            entry.kind === "player" && (thin as readonly string[]).includes(entry.position) && !isOutNow(entry),
        )
      : [];
  const mustFillStarter = mustFillLineup || finishers.length > 0 || bench.length > 0;

  // Position limits give way when nothing else is left, at running back and receiver
  // first, and to a healthy player before a hurt one. The rookie pick limits and the
  // hold on kickers and defenses never do.
  const pastLimits = () => {
    const players = board.filter((entry) => entry.kind === "player" && isRosterPosition(entry.position));
    const useful = players.filter(
      (entry) => entry.kind === "player" && (entry.position === "RB" || entry.position === "WR"),
    );
    const pick = useful.length > 0 ? useful : players;
    const healthy = pick.filter((entry) => !isOutNow(entry));
    return healthy.length > 0 ? healthy : pick;
  };
  const eligible = mustFillLineup
    ? fillers
    : finishers.length > 0
      ? finishers
      : bench.length > 0
        ? bench
        : allowed.length > 0
          ? allowed
          : pastLimits();
  if (eligible.length === 0) return null;

  const lineupOpen = openStarters > 0;
  // Rule 1. The board is in rank order, and a team looks at the best left.
  const scouted = eligible.filter((entry) => entry.kind === "player").slice(0, weights.scoutCount);
  const isKnown = (figure: number | null): figure is number => figure !== null;
  // Before worth is known, "the other options" are the first ones by rank.
  const pointsNearby = scouted.slice(0, weights.candidateCount).map(pointsWhenHealthy).filter(isKnown);
  const playerPickNo = input.pickNo - countRookiePicks(input.picks);
  const recent = [...teamPicks].filter((pick) => pick.pickNo < input.pickNo).sort((a, b) => b.pickNo - a.pickNo);
  const otherPick = recent.findIndex((pick) => pick.kind !== "player" || !isSingleSlot(pick.position));
  const run = otherPick === -1 ? recent : recent.slice(0, otherPick);
  const starters = starterNeed(settings.lineup, superflex);
  // A quarterback or tight end who is no star can wait, unless the lineup cannot.
  const patience = mustFillStarter
    ? () => 1
    : patienceOf({
        roomId: input.roomId, seat: input.seat, pickNo: input.pickNo, playerPickNo, settings,
        pool: input.pool, board, picks: input.picks, need: required, have, profile, weights,
        isTePremium: format.isTePremium,
        wideOpen: wideSpots(roster.open) / Math.max(1, wideSpots(settings.lineup)),
      });
  const context: WorthContext = {
    patience,
    roomId: input.roomId,
    seat: input.seat,
    profile,
    playerPickNo,
    overTarget: (entry) =>
      entry.kind === "player" && isRosterPosition(entry.position)
        ? Math.max(0, have[entry.position] + 1 - shape[entry.position].target) *
          (entry.position === "QB" || entry.position === "TE" ? SPARE_COUNTS : 1)
        : 0,
    // A tight end past the lineup's own spots is a spare even with a flex spot open.
    isEarlyBackup: (entry) =>
      lineupOpen &&
      entry.kind === "player" &&
      isSingleSlot(entry.position) &&
      !isOwedQb(entry) &&
      (fitFor(entry).slot === null || (entry.position === "TE" && have.TE >= settings.lineup.TE)),
    pastTwoFromTeam: (entry) =>
      entry.kind === "player" && entry.nflTeam !== null
        ? Math.max(
            0,
            teamPicks.filter(
              (pick) => pick.kind === "player" && pick.position === entry.position && pick.nflTeam === entry.nflTeam,
            ).length - 1,
          )
        : 0,
    benchRun: (entry) => {
      if (entry.kind !== "player" || !isSingleSlot(entry.position) || run.length === 0) return 0;
      // A third tight end is still a spare when a flex spot is open.
      if (fitFor(entry).slot !== null && have[entry.position] <= starters[entry.position]) return 0;
      if (picksPastPrice(entry, playerPickNo) >= profile.roster.benchRunFall * settings.teams) return 0;
      return run.length + Number(run[0].kind === "player" && run[0].position === entry.position);
    },
    wantsFaller: (entry) =>
      profile.fallNeedsProduction === 0 ||
      (fitFor(entry).slot !== null &&
        shareBeaten(pointsWhenHealthy(entry), pointsNearby) >= profile.fallNeedsProduction),
  };
  const worths = new Map<PoolEntry, number | null>();
  const worthOf = (entry: PoolEntry): number | null => {
    let worth = worths.get(entry);
    if (worth === undefined) worths.set(entry, (worth = teamWorth(entry, context)));
    return worth;
  };

  // Each team has its own favorites, but the top of a draft stays sane: a healthy first round
  // player who has waited long enough goes next, the one due first before the others. So does
  // anyone who has fallen rounds past both his prices. How long is enough differs by player and
  // room, or the same player would go at the same pick in draft after draft.
  const longestFall = (entry: PlayerEntry) => {
    const [least, widest] = TOP_FALL_RANGE;
    const most = entry.overallRank <= TOP_FEW ? 1 : widest;
    const drawn = least + (most - least) * textRandom(`${input.roomId}:fall:${entry.entryId}`)();
    return profile.topFall * settings.teams * (1 + weights.topFallSpread * (drawn - 1));
  };
  const isOverdue = (entry: PoolEntry): entry is PlayerEntry => {
    if (mustFillStarter || entry.kind !== "player" || !isRosterPosition(entry.position)) return false;
    const injury = injuryClass(entry);
    if ((injury !== null && injury !== "minor") || entry.injury?.level === 3) return false;
    return (
      (isFirstRounder(entry, settings.teams) && playerPickNo >= entry.overallRank + longestFall(entry)) ||
      picksPastPrice(entry, playerPickNo) >= profile.longFall * settings.teams
    );
  };

  // Of those, it weighs up the ones it likes best, then puts them back in rank order,
  // which settles ties.
  const liked = new Set(
    scouted.length > weights.candidateCount
      ? [...scouted].sort((a, b) => (worthOf(b) ?? 0) - (worthOf(a) ?? 0)).slice(0, weights.candidateCount)
      : scouted,
  );
  // And a starter at a position that will not last, a little sooner where the format pays more.
  // Waiting on the first one is a choice. A team that still owes its last spot is not calm.
  const worry = (position: "QB" | "TE") =>
    have[position] + 1 < required[position] ? worryOf(input.roomId, input.seat, position, profile, weights) : 1;
  const hurry = {
    QB: (superflex ? weights.superflexQbNudge : 1) * worry("QB"),
    RB: 1,
    WR: 1,
    TE: (format.isTePremium ? weights.tePremiumTeNudge : 1) * worry("TE"),
  };
  const runningOut =
    profile.lastCall > 0 && !mustFillStarter
      ? runningOutOf({ pool: input.pool, board, picks: input.picks, teams: settings.teams, need: required, have, hurry })
      : () => false;
  const candidates = eligible.filter(
    (entry) => entry.kind === "rookie_pick" || liked.has(entry) || isOverdue(entry) || runningOut(entry),
  );

  const inReach = board.filter((entry, index) => index < weights.scoutCount || entry.kind === "rookie_pick");
  const bestWorth = Math.max(0, ...[...inReach, ...candidates].map((entry) => worthOf(entry) ?? 0));
  const knownProduction = candidates.map(pointsWhenHealthy).filter(isKnown);
  const knownValues = candidates.map(storedValue).filter(isKnown);
  const leaders = positionLeaders(board);
  const scarcity = scarcityOf({
    board,
    picks: input.picks,
    teams: settings.teams,
    need: starters,
  });
  const isLastCall = lastCallOf({ board, picks: input.picks, teams: settings.teams, need: starters, have, lineup: settings.lineup });
  const signalWeights = profile.scoring[lineupOpen ? "open" : "filled"];

  const scored = candidates.map((entry): CandidateScore => {
    const fit = fitFor(entry);
    const worth = worthOf(entry);
    let need = fit.factor; // Rule 3
    let reach = 0;
    // A rookie pick is a player who has not reached the league yet.
    let youth = 1;
    if (entry.kind === "player") {
      if (isSingleSlot(entry.position) && isLastCall(entry)) need += profile.lastCall;
      const ranked = toRankedPlayer(entry, entry.value ?? 0);
      if (isOwedQb(entry) && profile.lastCall > 0) need = Math.max(need, OWED_NEED);
      if (entry.position === "QB" && superflex) need *= weights.superflexQbNudge; // Rule 4
      if (entry.position === "TE" && format.isTePremium) need *= weights.tePremiumTeNudge;
      reach = reachScoreFor(ranked, leaders, weights.maxReachTierBreak) / 100; // Rule 6
      youth = youthScore(ranked) / 100;
    }
    const { count, limit } = countAndLimit(entry, team, settings.lineup);
    const facts: SignalFacts = {
      entry,
      valueShare: worth !== null && bestWorth > 0 ? worth / bestWorth : 0, // Rule 2
      need,
      reach,
      scarcity: fit.slot === null ? 0 : scarcity(entry),
      // Rule 5. Projected points do not know who is hurt.
      productionShare:
        shareBeaten(pointsWhenHealthy(entry), knownProduction) * availabilityShare(entry, profile),
      valueRank: shareBeaten(storedValue(entry), knownValues),
      youth,
      depth: limit > 0 ? Math.max(0, 1 - count / limit) : 0,
    };
    const signals = scoreSignals(facts);
    return {
      ...signals,
      entry,
      slot: fit.slot,
      planValue: worth,
      injury: injuryClass(entry),
      total: weighSignals(signals, signalWeights), // Rule 7
      heldBack: entry.kind === "rookie_pick" && openStarters > weights.rookiePickMaxOpenStarters, // Rule 10
    };
  });

  const ranked = [...scored].sort((a, b) => b.total - a.total); // Equal totals stay in rank order.
  const explanation = { plan, openStarters, mustFillStarter, candidates: ranked };
  const draw = (options: readonly CandidateScore[]) =>
    drawFromTop(options, weights.topPickOdds, roomRandom(input.roomId, "pick", input.pickNo)).entry;

  // Liking a player a lot does not make him a first round pick, and no team takes a player
  // it could still have a round or two later.
  const isSensible = ({ entry }: CandidateScore) => {
    const price = earliestPrice(entry);
    const inFirstRound = input.pickNo <= settings.teams;
    if (inFirstRound && price > settings.teams * weights.rules.firstRoundReach) return false;
    // Half as far in round 1, where everybody knows the names.
    const reach = profile.reachRounds * settings.teams * (inFirstRound ? 0.5 : 1);
    return mustFillStarter || price - playerPickNo <= reach;
  };

  // A spare quarterback or tight end waits for the full lineup, unless he has fallen as far
  // past his price as it takes to excuse a run of them on the bench. A tight end past the
  // lineup's own spots could start in a flex spot, but outside tight end premium few do.
  const isSpare = (entry: PoolEntry) =>
    lineupOpen &&
    profile.roster.backupFactor < 1 &&
    entry.kind === "player" &&
    isSingleSlot(entry.position) &&
    !isOwedQb(entry) &&
    (fitFor(entry).slot === null ||
      (entry.position === "TE" && !format.isTePremium && have.TE >= settings.lineup.TE));
  const isBargain = (entry: PoolEntry) =>
    entry.kind === "player" && picksPastPrice(entry, playerPickNo) >= profile.roster.benchRunFall * settings.teams;

  const open = ranked.filter(
    ({ entry, slot, heldBack }) =>
      !heldBack && !isHoard(entry) && !(isSpare(entry) && (slot === null || !isBargain(entry))),
  );
  const due = open
    .map(({ entry }) => entry)
    .filter(isOverdue)
    .sort((a, b) => a.overallRank - b.overallRank);

  // A starter at a position that is running out comes before a better player somewhere
  // else, as long as he is worth taking here. A star who must go next still goes first.
  const fillsValue = Math.max(0, ...ranked.filter(({ slot }) => slot !== null || !lineupOpen).map(({ value }) => value));
  // By the round in which it could have filled every one of these spots, it settles for less.
  const late = teamPicks.length >= ROSTER_POSITIONS.reduce((sum, position) => sum + required[position], 0);
  const leastChance = fillsValue * profile.minShareOfBest * (late ? SETTLE_SHARE : 1) - ROUNDING;
  const lastChance = ranked.filter(
    (option) =>
      runningOut(option.entry) &&
      option.value >= leastChance &&
      context.pastTwoFromTeam(option.entry) === 0 &&
      isSensible(option),
  );
  if (lastChance.length > 0 && due.length === 0) {
    return { entry: draw(lastChance), explanation: { reason: "need", ...explanation } };
  }

  // Rule 8. Only a bench entry can need it: one that fills a spot is already the
  // best lineup-filling option. It also lets through a held back rookie pick. An
  // entry counts at the lower of its stored value and its worth to the team. A team
  // that rates rookie picks at 120 percent would otherwise pass over better starters
  // for one, and a team that rates them at 70 must not pay full price. A starter who
  // is hurt sets a lower bar.
  const best = bestByValue(candidates, (entry) => {
    if (isSpare(entry) && !isBargain(entry)) return null;
    const stored = storedValue(entry);
    const worth = worthOf(entry);
    return stored === null || worth === null ? null : Math.min(stored, worth);
  });
  if (lineupOpen && !mustFillStarter && best && fitFor(best.entry).slot === null) {
    const healthyValue = (entry: PoolEntry) => {
      const stored = storedValue(entry);
      return stored === null ? null : stored * availabilityShare(entry, profile);
    };
    const bar = (bestByValue(fillers, healthyValue)?.value ?? 0) * (1 + weights.valueOverrideRatio);
    if (best.value >= bar - ROUNDING) return { entry: best.entry, explanation: { reason: "value", ...explanation } };
  }

  // Rule 12, among options close enough in value to the best one that fills a spot,
  // or to the best of all once the lineup is full.
  if (due.length > 0) return { entry: due[0], explanation: { reason: "fall", ...explanation } };

  const startable = lineupOpen ? open.filter((candidate) => candidate.slot !== null) : [];
  const bestValue = Math.max(0, ...(startable.length > 0 ? startable : open).map((candidate) => candidate.value));
  const worthAtLeast = (share: number) => open.filter((candidate) => candidate.value >= bestValue * share - ROUNDING);
  // In a league that starts two at tight end or quarterback the good ones go twice as fast. A
  // team with a spot open there on the last call settles for one worth a little less.
  const settles = ({ entry }: CandidateScore) =>
    entry.kind === "player" &&
    profile.lastCall > 0 &&
    isSingleSlot(entry.position) &&
    settings.lineup[entry.position] > 1 &&
    have[entry.position] < settings.lineup[entry.position] &&
    isLastCall(entry);
  const nearly = worthAtLeast(profile.minShareOfBest * SETTLE_SHARE);
  const close = nearly.filter((option) => option.value >= bestValue * profile.minShareOfBest - ROUNDING || settles(option));
  const drawable = close.length > 0 ? close : ranked;
  // When every close option is a reach, it looks a little further down its list before it
  // gives up and takes one.
  const sensible = [drawable, nearly]
    .map((list) => list.filter(isSensible))
    .find((list) => list.length > 0);
  return { entry: draw(sensible ?? drawable), explanation: { reason: "draw", ...explanation } };
}
