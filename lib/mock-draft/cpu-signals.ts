/**
 * What the computer drafter can weigh about a player.
 *
 * Owns every signal: its plain words, when it applies and how it is scored. The
 * engine adds up weight times signal for the weights in a mode's profile, so a new
 * signal is one entry here plus a weight in the modes that want it. Pure.
 */

import type { PoolEntry } from "./types";

/** What the engine knows about one option when it scores it. */
export interface SignalFacts {
  entry: PoolEntry;
  /** Its worth to this team, as a share of the best worth on the board. */
  valueShare: number;
  /** 1 for an open spot, less for a flex or the bench, with the format nudges. */
  need: number;
  /** 0 to 1, how much worse the starters left at the position later will be. 0 for the bench. */
  scarcity: number;
  /** 0 to 1, how far down the value groups the pick would drop. */
  reach: number;
  /** 0 to 1, the share of the other options he outscores this season. */
  productionShare: number;
  /** 0 to 1, the share of the other options he is worth more than. */
  valueRank: number;
  /** 0 to 1 from the On The Clock engine. 1 for a rookie pick. */
  youth: number;
  /** 0 to 1, how much room is left at the position. */
  depth: number;
}

interface Signal {
  /** Finishes "How much ... counts". */
  words: string;
  /** The stages it means something in. */
  stages: readonly ("open" | "filled")[];
  /** -1 takes the score away. */
  sign: 1 | -1;
  score(facts: SignalFacts): number;
}

const BOTH = ["open", "filled"] as const;

/** Added up in this order. */
export const CPU_SIGNALS = {
  value: { words: "value", stages: BOTH, sign: 1, score: (f) => f.valueShare },
  need: { words: "filling an empty starting spot", stages: ["open"], sign: 1, score: (f) => f.need },
  scarcity: {
    words: "starters running out at a position",
    stages: ["open"],
    sign: 1,
    score: (f) => f.scarcity,
  },
  depth: { words: "an even bench", stages: ["filled"], sign: 1, score: (f) => f.depth },
  reach: { words: "the mark down for a reach", stages: BOTH, sign: -1, score: (f) => f.reach },
  production: { words: "projected points this season", stages: BOTH, sign: 1, score: (f) => f.productionShare },
  youth: { words: "being young", stages: BOTH, sign: 1, score: (f) => f.youth },
  // The market pays for years to come. A young player worth more than his points
  // this season is one it expects to grow. An older one is not.
  upside: {
    words: "room to grow",
    stages: BOTH,
    sign: 1,
    score: (f) => f.youth * Math.min(1, Math.max(0, 0.5 + f.valueRank - f.productionShare)),
  },
} as const satisfies Record<string, Signal>;

export type SignalId = keyof typeof CPU_SIGNALS;
export const SIGNAL_IDS = Object.keys(CPU_SIGNALS) as SignalId[];

export function scoreSignals(facts: SignalFacts): Record<SignalId, number> {
  return Object.fromEntries(SIGNAL_IDS.map((id) => [id, CPU_SIGNALS[id].score(facts)])) as Record<SignalId, number>;
}

export function weighSignals(
  scores: Readonly<Record<SignalId, number>>,
  weights: Readonly<Partial<Record<SignalId, number>>>,
): number {
  return SIGNAL_IDS.reduce((sum, id) => sum + CPU_SIGNALS[id].sign * (weights[id] ?? 0) * scores[id], 0);
}
