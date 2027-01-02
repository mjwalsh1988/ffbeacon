/** Competitor: the most fantasy points this season. The stored word is win_now. */

import type { CpuMode } from "./types";

export const competitor: CpuMode = {
  slug: "win_now",
  label: "Competitor",
  meaning:
    "Wants the most points this season. Takes proven scorers whatever their age, and avoids hurt players and rookie picks.",
  adminNote: "Drafts for points this season.",
  look: "ink",
  offeredIn: { kinds: ["dynasty-startup"], formats: "all" },
  inRandomDeal: true,
  takeover: false,
  profile: {
    scoring: {
      open: { value: 0.35, need: 0.3, scarcity: 0.15, reach: 0.15, production: 0.4 },
      filled: { value: 0.45, depth: 0.1, reach: 0.15, production: 0.45 },
    },
    availability: { severe: 0.5, severeOlder: 0.42, out: 0.85, minor: 0.95, highRisk: 0.82, repeat: 0.94, unknown: 0.93 },
    maxOut: { early: 1, total: 1 },
    age: { from: 28, fromRb: 26, factor: 1.075 },
    rookiePicks: { factor: 0.7, maxShare: 0.1, maxWhileOpen: 0 },
    fallBonus: 0.4,
    fallNeedsProduction: 0.7,
    reachRounds: 1.5,
    lastCall: 0.6,
    patience: 0.65,
    runTrigger: 3,
    taste: 0.24,
    positionLean: 0.14,
    topFall: 0.4,
    longFall: 3,
    minShareOfBest: 0.6,
    roster: {
      rbLean: 0.03, surplusFactor: 0.6, backupFactor: 0.8, benchFloor: 2, extra: 2,
      sameTeamFactor: 0.6, benchRunFactor: 0.5, benchRunFall: 2, backReceiverRatio: 2,
    },
  },
};
