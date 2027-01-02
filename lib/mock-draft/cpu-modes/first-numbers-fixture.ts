/**
 * The computer drafter's numbers before the 2027-01-01 rework (MD-T115), written as
 * mode profiles with everything added since switched off. The pin test proves the
 * engine still drafts the same with them, and scripts/mock-draft-cpu-sim.ts prints
 * them as "before". Not used by a room.
 */

import { DEFAULT_CPU_WEIGHTS, type RoomCpuWeights } from "../cpu-weights";
import type { CpuModeProfile } from "./types";

const OFF = {
  availability: { severe: 1, severeOlder: 1, out: 1, minor: 1, highRisk: 1, repeat: 1, unknown: 1 },
  maxOut: { early: 99, total: 99 },
  fallBonus: 0,
  fallNeedsProduction: 0,
  reachRounds: 1000,
  lastCall: 0,
  patience: 0,
  runTrigger: 3,
  topFall: 1000,
  longFall: 1000,
  taste: 0,
  positionLean: 0,
  roster: { rbLean: 0, surplusFactor: 1, backupFactor: 1, benchFloor: 0, extra: 99, sameTeamFactor: 1, benchRunFactor: 1, benchRunFall: 2, backReceiverRatio: 30 },
};

function profile(
  weights: { production?: number; youth?: number },
  more: Pick<CpuModeProfile, "rookiePicks" | "minShareOfBest"> & { aged: number },
): CpuModeProfile {
  return {
    ...OFF,
    scoring: {
      open: { value: 0.55, need: 0.3, reach: 0.15, production: 0.1, ...weights },
      filled: { value: 0.8, depth: 0.1, reach: 0.15, production: 0.1, ...weights },
    },
    age: { from: 28, fromRb: 26, factor: more.aged },
    rookiePicks: more.rookiePicks,
    minShareOfBest: more.minShareOfBest,
  };
}

export const FIRST_CPU_WEIGHTS: RoomCpuWeights = {
  ...DEFAULT_CPU_WEIGHTS,
  scoutCount: 30,
  candidateCount: 30,
  superflexQbNudge: 1.25,
  tePremiumTeNudge: 1.15,
  tePremiumStarShare: 1,
  topFallSpread: 0,
  modes: {
    win_now: profile(
      { production: 0.25 },
      { aged: 1.075, rookiePicks: { factor: 0.7, maxShare: 0.3, maxWhileOpen: 1 }, minShareOfBest: 0.85 },
    ),
    balanced: profile({}, { aged: 1, rookiePicks: { factor: 1, maxShare: 0.2, maxWhileOpen: 1 }, minShareOfBest: 0.8 }),
    rebuild: profile(
      { youth: 0.2 },
      { aged: 0.85, rookiePicks: { factor: 1.2, maxShare: 0.3, maxWhileOpen: 2 }, minShareOfBest: 0.8 },
    ),
  },
};
