/** Balanced: value first, with an eye on need. Also drafts for a team left by a person. */

import type { CpuMode } from "./types";

export const balanced: CpuMode = {
  slug: "balanced",
  label: "Balanced",
  meaning: "Weighs this season and the years after it. Takes a good player who falls.",
  adminNote: "Drafts for value. It also takes over a team when a person leaves mid-draft.",
  look: "plain",
  offeredIn: { kinds: ["dynasty-startup"], formats: "all" },
  inRandomDeal: true,
  takeover: true,
  profile: {
    scoring: {
      open: { value: 0.55, need: 0.3, scarcity: 0.15, reach: 0.15, production: 0.1 },
      filled: { value: 0.8, depth: 0.1, reach: 0.15, production: 0.1 },
    },
    availability: { severe: 0.7, severeOlder: 0.6, out: 0.84, minor: 0.98, highRisk: 0.88, repeat: 0.97, unknown: 0.96 },
    maxOut: { early: 1, total: 2 },
    age: { from: 28, fromRb: 26, factor: 1 },
    rookiePicks: { factor: 1, maxShare: 0.2, maxWhileOpen: 1 },
    fallBonus: 0.25,
    fallNeedsProduction: 0,
    reachRounds: 1.5,
    lastCall: 0.6,
    patience: 0.65,
    runTrigger: 3.5,
    taste: 0.24,
    positionLean: 0.14,
    topFall: 0.4,
    longFall: 3,
    minShareOfBest: 0.8,
    roster: {
      rbLean: 0, surplusFactor: 0.6, backupFactor: 0.8, benchFloor: 2, extra: 2,
      sameTeamFactor: 0.6, benchRunFactor: 0.5, benchRunFall: 2, backReceiverRatio: 2,
    },
  },
};
