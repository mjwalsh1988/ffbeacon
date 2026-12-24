/**
 * A member's own choices for their own team: what they are and what they mean.
 *
 * Pure and safe in the browser. The rules (docs/beacon-plus-plan.md, "Game Plan
 * customizations"): a choice steers the ADVICE (calls, buy targets, trades,
 * partners, priorities) and never a grade, the standing, a rank or a value; it
 * applies to the member's own team only; it is saved once and read by both the
 * Game Plan and Trade Ideas. Reading, checking and writing rows is
 * choices-store.ts.
 */

import { positionNoun } from "@/lib/site";
import type { TradeLimits, TradeStrategy } from "@/lib/trade-finder/types";
import { BLUEPRINT_POSITIONS, type BlueprintPosition } from "./default-settings";

/** The most one list holds. The table checks the same number (migration 0403). */
export const MAX_CHOICES_PER_LIST = 25;

/** The most text the kept pick keys hold, joined by commas. The table checks the same number. */
export const MAX_PICK_KEYS_LENGTH = 500;

export type ChosenDirection = "compete" | "rebuild";

export type GamePlanChoices = {
  /** players.id */
  neverTradePlayerIds: string[];
  /** "pick:2027:1:4" (season, round, original roster), the finder's own key. */
  neverTradePickKeys: string[];
  /** players.id */
  neverTargetPlayerIds: string[];
  /** Sleeper roster ids. */
  neverTradeWithRosterIds: number[];
  direction: ChosenDirection | null;
  wantPositions: BlueprintPosition[];
};

export const EMPTY_CHOICES: GamePlanChoices = {
  neverTradePlayerIds: [],
  neverTradePickKeys: [],
  neverTargetPlayerIds: [],
  neverTradeWithRosterIds: [],
  direction: null,
  wantPositions: [],
};

export function isEmptyChoices(c: GamePlanChoices): boolean {
  return (
    c.neverTradePlayerIds.length === 0 &&
    c.neverTradePickKeys.length === 0 &&
    c.neverTargetPlayerIds.length === 0 &&
    c.neverTradeWithRosterIds.length === 0 &&
    c.direction === null &&
    c.wantPositions.length === 0
  );
}

/** One stable string per set of choices, whatever order they were added in. */
export function choicesKey(c: GamePlanChoices): string {
  return JSON.stringify([
    [...c.neverTradePlayerIds].sort(),
    [...c.neverTradePickKeys].sort(),
    [...c.neverTargetPlayerIds].sort(),
    [...c.neverTradeWithRosterIds].sort((a, b) => a - b),
    c.direction,
    BLUEPRINT_POSITIONS.filter((p) => c.wantPositions.includes(p)),
  ]);
}

/** What the plan's engine reads (build.ts). */
export type MemberAdvice = { limits: TradeLimits; wantPositions: BlueprintPosition[] };

/** The three choices that decide which deals may exist, on both pages. */
export function dealLimits(c: GamePlanChoices): TradeLimits {
  return {
    neverGiveIds: new Set([...c.neverTradePlayerIds, ...c.neverTradePickKeys]),
    neverGetPlayerIds: new Set(c.neverTargetPlayerIds),
    skipRosterIds: new Set(c.neverTradeWithRosterIds),
  };
}

export function hasDealLimits(c: GamePlanChoices): boolean {
  return (
    c.neverTradePlayerIds.length + c.neverTradePickKeys.length + c.neverTargetPlayerIds.length + c.neverTradeWithRosterIds.length > 0
  );
}

/** Everything the Game Plan reads. A direction means something in dynasty only. */
export function adviceFor(c: GamePlanChoices, isDynasty: boolean): MemberAdvice {
  const limits = dealLimits(c);
  if (isDynasty && c.direction) {
    limits.myDirection = c.direction === "compete" ? "win-now" : "rebuild";
  }
  return { limits, wantPositions: c.wantPositions };
}

/** The chosen direction as Trade Ideas' own Compete or Rebuild control. */
export function strategyFor(c: GamePlanChoices, isDynasty: boolean): TradeStrategy | null {
  if (!isDynasty || !c.direction) return null;
  return c.direction === "compete" ? "contender" : "value";
}

// ---- one change at a time ---------------------------------------------------

export type ChoiceList = "never-trade-player" | "never-trade-pick" | "never-target" | "never-trade-with" | "want-position";

/**
 * What the panel sends. One item at a time, applied to the stored row, which is
 * written only if nobody has changed it since it was read (writeChoices), so two
 * open tabs never overwrite each other's lists.
 */
export type ChoiceChange =
  | { kind: "add" | "remove"; list: ChoiceList; id: string }
  | { kind: "direction"; direction: ChosenDirection | null }
  /** "Not interested" on one trade: `key` is the finder's fingerprint for the deal. */
  | { kind: "pass"; key: string }
  /** Forget this league's "not interested" passes. */
  | { kind: "restore-passes" }
  | { kind: "reset" };

const LIST_FIELD = {
  "never-trade-player": "neverTradePlayerIds",
  "never-trade-pick": "neverTradePickKeys",
  "never-target": "neverTargetPlayerIds",
  "never-trade-with": "neverTradeWithRosterIds",
  "want-position": "wantPositions",
} as const satisfies Record<ChoiceList, keyof GamePlanChoices>;

export function listLength(c: GamePlanChoices, list: ChoiceList): number {
  // Players and picks are one list to the reader, so they share one cap.
  if (list === "never-trade-player" || list === "never-trade-pick") {
    return c.neverTradePlayerIds.length + c.neverTradePickKeys.length;
  }
  return c[LIST_FIELD[list]].length;
}

/** Pure: the choices after one change. Adding twice, or removing twice, is once. */
export function applyChange(c: GamePlanChoices, change: ChoiceChange): GamePlanChoices {
  if (change.kind === "reset") return EMPTY_CHOICES;
  if (change.kind === "restore-passes" || change.kind === "pass") return c;
  if (change.kind === "direction") return { ...c, direction: change.direction };
  const field = LIST_FIELD[change.list];
  const id = change.list === "never-trade-with" ? Number(change.id) : change.id;
  const rest = (c[field] as (string | number)[]).filter((x) => x !== id);
  return { ...c, [field]: change.kind === "add" ? [...rest, id] : rest };
}

// ---- words ------------------------------------------------------------------

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function listWords(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

/**
 * What is saved, in one sentence. Null when nothing is.
 * "Your saved choices: 2 players you will not trade, 1 team left out, and your plan to rebuild."
 *
 * "Saved" and not "in effect": a kept player may have been traded since, which
 * the named list says and this count cannot know. A wanted position is a lean
 * on the Game Plan only: Trade Ideas filters by it and words it for itself
 * (app/leagues/[league_id]/trade-ideas/season-view.ts).
 */
export function describeChoices(c: GamePlanChoices, passes: number, isDynasty: boolean): string | null {
  const parts: string[] = [];
  if (c.neverTradePlayerIds.length > 0) {
    parts.push(`${count(c.neverTradePlayerIds.length, "player", "players")} you will not trade`);
  }
  if (c.neverTradePickKeys.length > 0) {
    parts.push(`${count(c.neverTradePickKeys.length, "draft pick", "draft picks")} you will not trade`);
  }
  if (c.neverTargetPlayerIds.length > 0) {
    parts.push(`${count(c.neverTargetPlayerIds.length, "player", "players")} you do not want`);
  }
  if (c.neverTradeWithRosterIds.length > 0) {
    parts.push(`${count(c.neverTradeWithRosterIds.length, "team", "teams")} left out`);
  }
  if (isDynasty && c.direction) parts.push(`your plan to ${c.direction}`);
  if (c.wantPositions.length > 0) {
    parts.push(`a lean toward ${listWords(c.wantPositions.map((p) => positionNoun(p, "plural")))}`);
  }
  if (passes > 0) parts.push(`${count(passes, "trade idea", "trade ideas")} you passed on`);
  return parts.length > 0 ? `Your saved choices: ${listWords(parts)}.` : null;
}
