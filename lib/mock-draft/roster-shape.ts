/**
 * How many players a computer team wants at each position.
 *
 * Owns the floor, target and cap per position, worked out from the starting lineup,
 * the players the team will end with (rounds less its rookie picks), the format and the
 * number of teams. How deep is deep comes from the draft kind.
 * The target is where a team stops looking, the cap is where it may not go further,
 * and the floor is what it must have at the end. The admin's position maximums stay
 * a last guard over the cap. Pure.
 */

import type { CpuModeProfile } from "./cpu-modes";
import { starterNeed } from "./starter-need";
import type { DraftKindRules, LineupSlots } from "./types";

export type RosterPosition = "QB" | "RB" | "WR" | "TE";
export const ROSTER_POSITIONS: readonly RosterPosition[] = ["QB", "RB", "WR", "TE"];

export interface PositionShape {
  floor: number;
  target: number;
  cap: number;
}
export type RosterShape = Record<RosterPosition, PositionShape> & {
  /** Running backs and receivers together that a team must have at the end. They share the flex spots. */
  wideFloor: number;
};

export interface RosterShapeInput {
  lineup: LineupSlots;
  /** Players the team ends with, rookie picks left out. */
  players: number;
  /** The format is superflex, or the lineup starts two quarterbacks. */
  isSuperflex: boolean;
  isTePremium: boolean;
  teams: number;
  roster: CpuModeProfile["roster"];
  rules: DraftKindRules;
  /**
   * How much this team likes each position (positionLeans). A strong lean is one more
   * spare superflex quarterback, or one spare tight end more or fewer. Left out means no lean.
   */
  leans?: Record<RosterPosition, number>;
  /** The admin's position maximum. */
  maxFor(position: RosterPosition): number;
}

/** With fewer bench spots than this there is no room for a backup at every position. */
export const BENCH_FOR_BACKUPS = 4;
/** A lean past this changes how many spares a team keeps. About one team in six has one, each way. */
const STRONG_LEAN = 0.25;
/** Picks the floors leave free, so a draft is not all forced picks. */
const FREE_PICKS = 2;

export function rosterShape(input: RosterShapeInput): RosterShape {
  const { lineup, players, isSuperflex, isTePremium, teams, roster, rules, leans, maxFor } = input;
  const roomForTe = players >= (isTePremium ? rules.deepRosterTePremium : rules.deepRoster);
  const roomForQb = isSuperflex
    ? players >= rules.deepRoster
    : players >= rules.veryDeepRoster && teams >= rules.teamsForThirdQb;
  const starters = Object.values(lineup).reduce((sum, count) => sum + count, 0);
  const backup = players - starters >= BENCH_FOR_BACKUPS ? 1 : 0;

  const leanAt = (position: RosterPosition) =>
    !leans || backup === 0 ? 0 : leans[position] > STRONG_LEAN ? 1 : leans[position] < -STRONG_LEAN ? -1 : 0;
  // Every team keeps its usual spare quarterback, and only a superflex team wants one more.
  // Tight ends vary only where the lineup starts one, and where the usual number is already
  // high nobody wants more.
  const qbLean = isSuperflex ? Math.max(0, leanAt("QB")) : 0;
  const teLean = lineup.TE !== 1 || (roomForTe && leanAt("TE") > 0) ? 0 : leanAt("TE");

  const { QB: qbStarters, RB: rbSpots, WR: wrSpots } = starterNeed(lineup, isSuperflex);
  const qb = qbStarters === 0 ? 0 : qbStarters + backup + (isSuperflex && players >= rules.veryDeepRoster ? 1 : 0) + qbLean;
  const te = lineup.TE + backup + (roomForTe ? 1 : 0) + teLean;

  const rest = Math.max(0, players - lineup.K - lineup.DEF - qb - te);
  const usesRb = rbSpots > 0;
  const usesWr = wrSpots > 0;
  const rbShare = !usesRb ? 0 : !usesWr ? 1 : rbSpots / (rbSpots + wrSpots) + roster.rbLean;
  const rb = Math.max(Math.round(rest * rbShare), lineup.RB + (usesRb && backup ? 2 : 0));
  const wr = Math.max(rest - rb, lineup.WR + (usesWr && backup ? 2 : 0));

  const target: Record<RosterPosition, number> = { QB: qb, RB: rb, WR: wr, TE: te };
  // One quarterback leagues have no use for a third until rosters are very deep, and no
  // roster that starts one tight end has a use for a fourth.
  const extra: Record<RosterPosition, number> = {
    QB: roomForQb ? Math.min(1, roster.extra) : 0,
    RB: roster.extra,
    WR: roster.extra,
    TE: roomForTe || teLean !== 0 ? 0 : Math.min(1, roster.extra),
  };

  const need: Record<RosterPosition, number> = {
    QB: qbStarters,
    RB: lineup.RB,
    WR: lineup.WR,
    TE: lineup.TE,
  };
  const bench: Record<RosterPosition, number> = {
    QB: qbStarters > 0 ? backup : 0,
    RB: usesRb ? roster.benchFloor : 0,
    WR: usesWr ? roster.benchFloor : 0,
    TE: lineup.TE > 0 ? backup + (roomForTe ? 0 : Math.min(0, teLean)) : 0,
  };
  const spare = () =>
    players -
    FREE_PICKS -
    Math.max(starters, ROSTER_POSITIONS.reduce((sum, p) => sum + need[p] + bench[p], lineup.K + lineup.DEF));
  // A short draft drops bench floors, the least missed first.
  for (const position of ["WR", "TE", "QB", "RB", "WR", "RB"] as const) {
    if (spare() < 0 && bench[position] > 0) bench[position] -= 1;
  }
  const floors = spare() < 0 ? { QB: 0, RB: 0, WR: 0, TE: 0 } : bench;

  const shape = Object.fromEntries(
    ROSTER_POSITIONS.map((p) => {
      // Room for the whole roster past the target means no cap of its own.
      const cap = roster.extra >= players ? maxFor(p) : Math.min(maxFor(p), target[p] + extra[p]);
      return [p, { floor: Math.min(cap, need[p] + floors[p]), target: Math.min(cap, target[p]), cap }];
    }),
  ) as Record<RosterPosition, PositionShape>;
  // What the other floors leave room for is the most this one may ask.
  const roomForWide = players - lineup.K - lineup.DEF - shape.QB.floor - shape.TE.floor;
  const wideFloor =
    roster.benchFloor > 0 && players >= rules.wideFloorFrom
      ? Math.max(0, Math.min(roomForWide, shape.RB.cap + shape.WR.cap, lineup.RB + lineup.WR + lineup.FLEX + rules.wideSpares))
      : 0;
  return { ...shape, wideFloor };
}
