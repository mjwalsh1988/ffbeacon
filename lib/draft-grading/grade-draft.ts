/**
 * Grading a draft: the one path from a draft to its grades.
 *
 * The live On The Clock room, the completed draft snapshot, the snapshot repair
 * script and mock drafts all call gradeDraft, so the same picks on the same board
 * always get the same score and letter. It owns the steps between a board and the
 * engine: pricing each player, the market curve, and what each pick gained or lost.
 * The scoring itself is computeDraftGrades, which nothing else may call.
 *
 * A caller decides only what it has to grade: no trades, no rookie picks, no
 * projections. guard.test.ts beside this file holds all of this in place.
 *
 * Pure and deterministic.
 */

import type { RankedPlayer } from "@/lib/on-the-clock/board-types";
import { computeDraftGrades, type DraftGrade } from "@/lib/on-the-clock/draft-grade";
import type { DraftPulseTeam } from "@/lib/on-the-clock/draft-pulse";
import type { TeamRollup } from "@/lib/on-the-clock/rosters";
import { buildMarketCurve, computePickSurplus, type PickSurplus } from "@/lib/on-the-clock/surplus";
import type { TradeMargin } from "@/lib/on-the-clock/trade-margins";
import type { GradeSettings, ShapedPick } from "@/lib/on-the-clock/types";

export interface GradeDraftInput {
  rollups: TeamRollup[];
  /** Teams and slot count come from the same Draft Pulse. No teams and 0 without one. */
  pulse: { teams: DraftPulseTeam[]; slotCount: number };
  /** Every made pick. */
  picks: ShapedPick[];
  /** The full board, with values and Sleeper ADP. */
  board: RankedPlayer[];
  /** From tradeMarginsFor. Empty when nobody can trade. */
  tradeMarginByRoster: Map<number, TradeMargin>;
  isDynasty: boolean;
  settings: GradeSettings;
  /** True while the draft is still running. */
  inProgress: boolean;
}

export interface GradedDraft {
  /** Best first. Empty when nothing could be measured for anyone. */
  grades: DraftGrade[];
  /** Every priced pick against the going rate for its slot. */
  surpluses: PickSurplus[];
}

export function gradeDraft(input: GradeDraftInput): GradedDraft {
  const { board, picks } = input;
  const valueByPlayerId = new Map<string, number>();
  const valueBySleeperId = new Map<string, number>();
  for (const player of board) {
    valueByPlayerId.set(player.playerId, player.value);
    if (player.sleeperId) valueBySleeperId.set(player.sleeperId, player.value);
  }
  const surpluses = computePickSurplus({
    picks,
    valueByPlayerId,
    valueBySleeperId,
    curve: buildMarketCurve(board),
  });
  const grades = computeDraftGrades({
    rollups: input.rollups,
    pulseTeams: input.pulse.teams,
    startingSlotCount: input.pulse.slotCount,
    pickSurpluses: surpluses,
    tradeMarginByRoster: input.tradeMarginByRoster,
    isDynasty: input.isDynasty,
    settings: input.settings,
    inProgress: input.inProgress,
    picks,
  });
  return { grades, surpluses };
}
