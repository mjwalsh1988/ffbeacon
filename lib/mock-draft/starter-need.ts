/**
 * What a room's own lineup asks for at each position, and how fast the players who can
 * fill it are running out.
 *
 * Everything comes from the lineup, the teams and the picks made. No usual lineup is
 * assumed anywhere, so two tight end spots or three flex spots need no rule of their
 * own. Pure.
 */

import { isOutNow } from "./availability";
import type { RosterPosition } from "./roster-shape";
import type { LineupSlots, PoolEntry, RoomPick } from "./types";

/** Running backs take a little under half the flex spots, receivers the rest. */
export const FLEX_RB_SHARE = 0.45;

/** True when a team starts two quarterbacks most weeks, whether the second spot is superflex or not. */
export function startsTwoQuarterbacks(isSuperflex: boolean, lineup: LineupSlots): boolean {
  return isSuperflex || lineup.QB + lineup.SUPER_FLEX >= 2;
}

/** Starters one team needs at each position. A flex spot is shared, so these may be fractions. */
export function starterNeed(lineup: LineupSlots, twoQuarterbacks: boolean): Record<RosterPosition, number> {
  return {
    QB: Math.max(lineup.QB + lineup.SUPER_FLEX, twoQuarterbacks ? 2 : 0),
    RB: lineup.RB + FLEX_RB_SHARE * lineup.FLEX,
    WR: lineup.WR + (1 - FLEX_RB_SHARE) * lineup.FLEX,
    TE: lineup.TE,
  };
}

/** The good players at a position are the first teams x starting spots x this, by FF Beacon rank. */
const GOOD_SHARE = 1.25;

/**
 * Whether this is the last call for a player: he would fill the team's next empty
 * starting spot at his position, he is one of the good ones, and no more of those are
 * left than there are teams still waiting to fill that same spot, plus one. A league
 * that starts two there allows a little more, because some teams take their second before
 * others have one. It is never on before the first of them is taken.
 */
export function lastCallOf({
  board,
  picks,
  teams,
  need,
  have,
  lineup,
}: ScarcityInput & { have: Record<RosterPosition, number>; lineup: LineupSlots }): (entry: PoolEntry) => boolean {
  const known = new Map<RosterPosition, { line: number; closing: boolean }>();
  const at = (position: RosterPosition) => {
    let found = known.get(position);
    if (!found) {
      const spot = have[position] + 1;
      const line = spot <= need[position] ? teams * spot * GOOD_SHARE : 0;
      const slack = lineup[position] > 1 ? Math.max(1, Math.floor(teams * (GOOD_SHARE - 1)) - 1) : 1;
      const waiting = heldBySeat(picks, teams, position).filter((held) => held < spot).length;
      const left = board.filter(
        (entry) => entry.kind === "player" && entry.position === position && (entry.positionRank ?? Infinity) <= line,
      ).length;
      known.set(position, (found = { line, closing: left <= waiting + slack }));
    }
    return found;
  };
  return (entry) => {
    if (entry.kind !== "player" || !(entry.position in need)) return false;
    const { line, closing } = at(entry.position as RosterPosition);
    return closing && (entry.positionRank ?? Infinity) <= line;
  };
}

/** Starting spots only one position can fill, with a superflex spot counted for quarterbacks. */
export function requiredStarters(lineup: LineupSlots, twoQuarterbacks: boolean): Record<RosterPosition, number> {
  return { QB: starterNeed(lineup, twoQuarterbacks).QB, RB: lineup.RB, WR: lineup.WR, TE: lineup.TE };
}

/** Players each team holds at a position, by seat. */
function heldBySeat(picks: readonly RoomPick[], teams: number, position: RosterPosition): number[] {
  const held = Array<number>(teams).fill(0);
  for (const pick of picks) if (pick.kind === "player" && pick.position === position) held[pick.seat - 1] += 1;
  return held;
}

/** A good starter is worth at least this share of the last one the league needs. */
const NEAR_LAST_STARTER = 0.85;
/** A team with nobody at a position that starts two or more moves while this many are left for each spot. */
const NONE_YET = 1.5;

/**
 * The players left at a position, best rank first, how many of them are good, and the
 * spots teams still have to fill when each fills `spot` of them. A good one is worth about
 * as much as the last starter would be if every team filled its spots in order. A player
 * listed out is not counted.
 */
function supplyAt({ pool, board, picks, teams, position, spot }: {
  pool: readonly PoolEntry[];
  board: readonly PoolEntry[];
  picks: readonly RoomPick[];
  teams: number;
  position: RosterPosition;
  spot: number;
}): { left: PoolEntry[]; good: number; owed: number } {
  const owed = heldBySeat(picks, teams, position).reduce((sum, held) => sum + Math.max(0, spot - held), 0);
  const rankOf = (entry: PoolEntry) => (entry.kind === "player" ? (entry.positionRank ?? Infinity) : Infinity);
  const left = board
    .filter((entry) => entry.kind === "player" && entry.position === position && !isOutNow(entry))
    .sort((a, b) => rankOf(a) - rankOf(b));
  const values = pool.flatMap((entry) => (entry.kind === "player" && entry.position === position ? [entry.value ?? 0] : []));
  const lastStarter = values.sort((a, b) => b - a)[teams * spot - 1] ?? 0;
  const good = left.filter((entry) => entry.kind === "player" && (entry.value ?? 0) >= lastStarter * NEAR_LAST_STARTER).length;
  return { left, good, owed };
}

export interface PositionSupply {
  position: RosterPosition;
  /** Good players left. */
  good: number;
  /** Starting spots teams still have to fill. */
  owed: number;
  /** Starting spots in the whole league. */
  started: number;
}

/**
 * How many good players are left at each position the lineup starts, beside the spots still
 * open. The same count the computer teams go by, over every spot at once. Flex spots are
 * left out, and a superflex spot counts for quarterbacks (requiredStarters).
 */
export function positionSupply({ need, ...room }: ScarcityInput & { pool: readonly PoolEntry[] }): PositionSupply[] {
  return (Object.keys(need) as RosterPosition[])
    .filter((position) => need[position] > 0)
    .map((position) => {
      const { good, owed } = supplyAt({ ...room, position, spot: need[position] });
      return { position, good, owed, started: room.teams * need[position] };
    });
}

/**
 * Whether a team has to take a player now or risk starting a poor one: it has a required
 * spot open at his position, and the good ones left there are no more than the spots teams
 * still have to fill. A good one is worth about as much as the last starter would be if
 * every team filled its spots in order, so a drop in quality right after him counts. No
 * more than half as many good ones as the league starts may be left, so nobody rushes early
 * in a draft. Once the good ones are gone, the best of the rest take their place, so a team
 * that missed out does not go on waiting.
 *
 * Quarterbacks and tight ends are counted spot by spot, because few of them are worth
 * starting. Backs and receivers are many, so all their spots are counted together. A
 * player listed out fills nothing.
 */
export function runningOutOf({
  pool,
  board,
  picks,
  teams,
  need,
  have,
  hurry,
}: ScarcityInput & {
  pool: readonly PoolEntry[];
  have: Record<RosterPosition, number>;
  /** Above 1 calls it sooner at a position. */
  hurry: Record<RosterPosition, number>;
}): (entry: PoolEntry) => boolean {
  const known = new Map<RosterPosition, ReadonlySet<PoolEntry>>();
  const at = (position: RosterPosition): ReadonlySet<PoolEntry> => {
    let due = known.get(position);
    if (!due) {
      due = new Set();
      if (have[position] < need[position]) {
        const spot = position === "QB" || position === "TE" ? have[position] + 1 : need[position];
        const { left, good, owed } = supplyAt({ pool, board, picks, teams, position, spot });
        const sooner = hurry[position] * (have[position] === 0 && need[position] > 1 ? NONE_YET : 1);
        if (good <= owed * sooner && good <= (teams * spot) / 2) due = new Set(left.slice(0, owed));
      }
      known.set(position, due);
    }
    return due;
  };
  return (entry) => entry.kind === "player" && entry.position in need && at(entry.position as RosterPosition).has(entry);
}

/** True when some team still has a required starting spot open at the position. */
export function someTeamShort(picks: readonly RoomPick[], teams: number, position: RosterPosition, spots: number): boolean {
  return heldBySeat(picks, teams, position).some((held) => held < spots);
}

export interface ScarcityInput {
  /** Players still on the board. */
  board: readonly PoolEntry[];
  picks: readonly RoomPick[];
  teams: number;
  need: Record<RosterPosition, number>;
}

/**
 * How much worse the last starter at a player's position will be than he is, from 0 to
 * 1. The last starter is the one left once every team has filled the starting spots it
 * still has open there, so this rises when a lineup needs more of a position and when
 * the good ones run out. 0 for a player who is no better than what will be left.
 */
export function scarcityOf({ board, picks, teams, need }: ScarcityInput): (entry: PoolEntry) => number {
  const leftOver = {} as Record<RosterPosition, number>;
  for (const position of Object.keys(need) as RosterPosition[]) {
    const held = heldBySeat(picks, teams, position);
    const wanted = Math.ceil(held.reduce((sum, count) => sum + Math.max(0, need[position] - count), 0));
    const values = board
      .flatMap((entry) => (entry.kind === "player" && entry.position === position ? [entry.value ?? 0] : []))
      .sort((a, b) => b - a);
    leftOver[position] = values[wanted] ?? 0;
  }
  return (entry) => {
    if (entry.kind !== "player" || !entry.value || !(entry.position in leftOver)) return 0;
    return Math.max(0, 1 - leftOver[entry.position as RosterPosition] / entry.value);
  };
}
