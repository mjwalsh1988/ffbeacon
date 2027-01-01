/**
 * How each team in a finished draft stands at each position (design spec 3, P21).
 *
 * Owns adding up the saved values of a team's players at a position and placing the teams
 * by it. Only the best few count, as many as the lineup starts there plus two, so a pile
 * of bench players does not win. A player with no market value is left out and counted,
 * never added as zero. Pure, and it needs only the saved picks.
 */

import { requiredStarters } from "./starter-need";
import type { LineupSlots, RoomPick } from "./types";

export const STRENGTH_POSITIONS = ["QB", "RB", "WR", "TE"] as const;
export type StrengthPosition = (typeof STRENGTH_POSITIONS)[number];

/** Players counted past the starting spots. */
const DEPTH = 2;

export interface TeamStrength {
  seat: number;
  /** Null with no priced player at the position. */
  value: number | null;
  /** 1 is the strongest. Equal values share a place. Null with no value. */
  rank: number | null;
}

export interface PositionStrength {
  position: StrengthPosition;
  /** The most players counted for one team. */
  counted: number;
  /** Weakest first. A team with no value comes before all. */
  teams: TeamStrength[];
  /** Drafted players at the position with no market value. */
  unpriced: number;
}

export function positionStrengths(
  picks: readonly RoomPick[],
  lineup: LineupSlots,
  teamCount: number,
): PositionStrength[] {
  // A superflex spot counts as a quarterback spot.
  const starters = requiredStarters(lineup, false);
  return STRENGTH_POSITIONS.map((position) => {
    const counted = starters[position] + DEPTH;
    const drafted = picks.flatMap((pick) => (pick.kind === "player" && pick.position === position ? [pick] : []));
    const values = Array.from({ length: teamCount }, (_, index) => {
      const best = drafted
        .flatMap((pick) => (pick.seat === index + 1 && pick.value !== null ? [pick.value] : []))
        .sort((a, b) => b - a)
        .slice(0, counted);
      return { seat: index + 1, value: best.length > 0 ? best.reduce((sum, value) => sum + value, 0) : null };
    });
    const teams = values.map((team) => ({
      ...team,
      rank: team.value === null ? null : 1 + values.filter((other) => (other.value ?? -Infinity) > team.value!).length,
    }));
    teams.sort((a, b) => (a.value ?? -1) - (b.value ?? -1) || b.seat - a.seat);
    return { position, counted, teams, unpriced: drafted.filter((pick) => pick.value === null).length };
  });
}
