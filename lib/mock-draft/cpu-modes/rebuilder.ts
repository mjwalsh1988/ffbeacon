/** Rebuilder: youth, upside and rookie picks. The stored word is rebuild. */

import type { CpuMode } from "./types";

export const rebuilder: CpuMode = {
  slug: "rebuild",
  label: "Rebuilder",
  meaning:
    "Builds for later. Takes young players with room to grow and rookie picks, and will wait on a hurt player.",
  adminNote: "Drafts for the seasons after this one.",
  look: "violet",
  offeredIn: { kinds: ["dynasty-startup"], formats: "all" },
  inRandomDeal: true,
  dealLimits: { min: 1, max: 3 },
  takeover: false,
  profile: {
    scoring: {
      open: { value: 0.55, need: 0.3, scarcity: 0.15, reach: 0.15, youth: 0.25, upside: 0.1 },
      filled: { value: 0.75, depth: 0.1, reach: 0.15, youth: 0.25, upside: 0.1 },
    },
    availability: { severe: 0.8, severeOlder: 0.6, out: 0.88, minor: 1, highRisk: 0.9, repeat: 0.98, unknown: 0.98 },
    maxOut: { early: 1, total: 2 },
    age: { from: 28, fromRb: 26, factor: 0.85 },
    rookiePicks: { factor: 1.2, maxShare: 0.3, maxWhileOpen: 2 },
    fallBonus: 0.25,
    fallNeedsProduction: 0,
    reachRounds: 1.5,
    lastCall: 0.6,
    patience: 0.65,
    runTrigger: 4,
    taste: 0.24,
    positionLean: 0.14,
    topFall: 0.4,
    longFall: 3,
    minShareOfBest: 0.75,
    roster: {
      rbLean: -0.04, surplusFactor: 0.6, backupFactor: 0.8, benchFloor: 2, extra: 2,
      sameTeamFactor: 0.6, benchRunFactor: 0.5, benchRunFall: 2, backReceiverRatio: 2,
    },
  },
};
