/**
 * Trade strategy board: downtier, uptier, pivot (plan 6.10).
 *
 * The trade finder's own suggestions, classified by shape, the best one per
 * shape kept. An empty downtier or uptier gets ONE more finder run with the
 * matching goal ("split-assets" or "consolidate", which the engine enforces
 * with the same TIER_JUMP this file classifies with); a pivot has no goal and
 * stays empty when the base run had none. The chosen cards are graded in one
 * Signal Check batch.
 *
 * FINDER RUNS. The shared plan takes at most `maxRuns`. A member's plan with
 * wanted positions runs two searches, the narrowed one and the ordinary one,
 * each held to `maxRuns`, so at most twice that. The ordinary one is skipped
 * when the narrowed one filled every shape with a deal they have not passed on.
 *
 * THE BOARD RESPECTS THE CALLS. A player the calls section marks "Build
 * around" is the core, and the priorities say so in words ("Keep the core:
 * ..."). A card on the same page that sends him out contradicts both, so a
 * suggestion whose outgoing side names a protected player is never chosen.
 * When that is the only reason a shape is empty, the sentence says which
 * player the finder wanted to send, so the reader can see the two sections
 * agreeing rather than a blank.
 *
 * The finder and the grader are injected so this file is testable; data.ts
 * wires the real ones. Nothing here decides who the reader is: the build runs
 * for the viewed roster with no per-viewer inputs (see types.ts rule 3).
 */

import { noticeText } from "@/lib/trade-finder/notice";
import { TIER_JUMP } from "@/lib/trade-finder/rank";
import type {
  FinderPick,
  SuggestionAsset,
  TradeFinderResult,
  TradeGoal,
  TradeSuggestion,
} from "@/lib/trade-finder/types";
import type { SuggestionGrade } from "@/lib/trade-finder-grade";
import type { BuildAsset } from "@/lib/trade-impact/types";
import type { StrategyAsset, StrategyCard, StrategyEntry, TradeShape } from "./types";

export const SHAPE_LABEL: Record<TradeShape, string> = {
  downtier: "Downtier: one star out, two starters back.",
  uptier: "Uptier: two pieces out, one difference-maker in.",
  pivot: "Pivot: one for one at a position you need.",
};

const SHAPE_WORD: Record<TradeShape, string> = {
  downtier: "downtier",
  uptier: "uptier",
  pivot: "pivot",
};

const SHAPES: TradeShape[] = ["downtier", "uptier", "pivot"];

/** The shapes with a finder goal of their own. A pivot has none. */
const GOAL_OF = [
  ["downtier", "split-assets"],
  ["uptier", "consolidate"],
] as const;

const NONE: ReadonlySet<string> = new Set();

const topValue = (assets: SuggestionAsset[]) => assets.reduce((m, a) => Math.max(m, a.value), 0);

export function classifyShape(s: TradeSuggestion, pivotGapPct: number): TradeShape | null {
  const out = s.outgoing;
  const inc = s.incoming;
  // A downtier sends one PLAYER (a pick out is not "one star out") worth at
  // least TIER_JUMP times the best asset coming back, the mirror of uptier.
  if (
    out.length === 1 &&
    inc.length >= 2 &&
    out[0].kind === "player" &&
    out[0].value >= TIER_JUMP * topValue(inc)
  ) {
    return "downtier";
  }
  if (out.length >= 2 && inc.length === 1 && topValue(inc) >= TIER_JUMP * topValue(out)) return "uptier";
  if (
    out.length === 1 &&
    inc.length === 1 &&
    out[0].kind === "player" &&
    inc[0].kind === "player" &&
    inc[0].position !== out[0].position &&
    Math.abs(inc[0].value - out[0].value) <= pivotGapPct * out[0].value
  ) {
    return "pivot";
  }
  return null;
}

/**
 * Highest score per shape. A deal for a player the member already passed on
 * (`repeats`) is taken only when the shape has nothing else.
 */
export function bestByShape(
  suggestions: readonly TradeSuggestion[],
  pivotGapPct: number,
  repeats: ReadonlySet<string> = NONE,
): Partial<Record<TradeShape, TradeSuggestion>> {
  const out: Partial<Record<TradeShape, TradeSuggestion>> = {};
  for (const s of suggestions) {
    const shape = classifyShape(s, pivotGapPct);
    if (!shape) continue;
    const held = out[shape];
    const better =
      !held ||
      (repeats.has(held.key) !== repeats.has(s.key) ? repeats.has(held.key) : s.score > held.score);
    if (better) out[shape] = s;
  }
  return out;
}

/** The first protected player a suggestion would send out, or null. */
export function protectedOutgoing(
  s: TradeSuggestion,
  protectedIds: ReadonlySet<string>,
): Extract<SuggestionAsset, { kind: "player" }> | null {
  for (const a of s.outgoing) if (a.kind === "player" && protectedIds.has(a.playerId)) return a;
  return null;
}

/**
 * The sentence for a shape that is empty ONLY because every candidate sent a
 * core player: the best candidate of that shape and the player it would have
 * sent. Null when the shape had no candidate at all.
 */
export function protectedEmptyText(
  suggestions: readonly TradeSuggestion[],
  shape: TradeShape,
  pivotGapPct: number,
  protectedIds: ReadonlySet<string>,
): string | null {
  const best = bestByShape(suggestions, pivotGapPct)[shape];
  if (!best) return null;
  const hit = protectedOutgoing(best, protectedIds);
  if (!hit) return null;
  return `No ${SHAPE_WORD[shape]} that keeps the core: the best one sends ${hit.name}, a Build around call, so it is not proposed.`;
}

function toBuildAsset(a: SuggestionAsset, picks: ReadonlyMap<string, FinderPick>): BuildAsset | null {
  if (a.kind === "player") return { kind: "player", playerId: a.playerId };
  const p = picks.get(a.key);
  if (!p) return null;
  return {
    kind: "pick",
    season: p.season,
    round: p.round,
    pickPosition: p.pickPosition,
    originalRosterId: p.originalRosterId,
  };
}

function toStrategyAsset(a: SuggestionAsset): StrategyAsset {
  return a.kind === "player"
    ? { playerId: a.playerId, label: a.name, position: a.position, value: a.value }
    : { playerId: null, label: a.label, position: null, value: a.value };
}

/**
 * Signal Check names the sides "Side A" (what the reader receives, so the
 * reader) and "Side B". On this page the reader is "you".
 */
export function readerVerdict(label: string): string {
  return label
    .replace(/\bSide A wins\b/g, "You win")
    .replace(/\bSide B wins\b/g, "They win")
    .replace(/\bSide A\b/g, "you")
    .replace(/\bSide B\b/g, "them");
}

/** The deal held for a shape. `again`: for a player the member already passed on. */
type Found = { deal: TradeSuggestion; again: boolean };

/** A fresh deal beats a repeat; otherwise the first one asked for stands. */
const fresher = (first: Found | undefined, second: Found | undefined): Found | undefined =>
  !first || (first.again && second && !second.again) ? (second ?? first) : first;

export type StrategyDeps = {
  /** One finder run for the viewed roster; `goal` undefined is the base run. */
  run: (goal?: TradeGoal) => TradeFinderResult;
  /**
   * The same search narrowed to the positions the member wants. Asked first;
   * a shape it cannot fill, or can fill only with a repeat of a deal they
   * passed on, falls back to `run`. Absent for the shared plan.
   */
  runWanted?: (goal?: TradeGoal) => TradeFinderResult;
  grade: (suggestions: TradeSuggestion[]) => Promise<(SuggestionGrade | null)[]>;
  myRosterId: number;
  picks: ReadonlyMap<string, FinderPick>;
  /** The most runs of `run`, and separately the most runs of `runWanted`. */
  maxRuns: number;
  pivotGapPct: number;
  /**
   * players.id of every "Build around" call on the viewed roster. A
   * suggestion that sends one of them is never chosen. Absent means nothing is
   * protected (the tests, and a roster with no core).
   */
  protectedIds?: ReadonlySet<string>;
  /** A member's choices or passes narrowed the search, so an empty shape says so. */
  limited?: boolean;
};

export type StrategyBuild = {
  entries: StrategyEntry[];
  /** Every player id the cards name, so data.ts can store them once. */
  playerIds: string[];
  /** Finder runs made, both searches together. */
  runs: number;
};

export async function buildStrategy(deps: StrategyDeps): Promise<StrategyBuild> {
  const protectedIds = deps.protectedIds ?? NONE;
  const keepsCore = (s: TradeSuggestion) => protectedOutgoing(s, protectedIds) === null;

  const best = (result: TradeFinderResult): Partial<Record<TradeShape, Found>> => {
    const repeats = new Set(result.repeatKeys);
    const deals = bestByShape(result.suggestions.filter(keepsCore), deps.pivotGapPct, repeats);
    const out: Partial<Record<TradeShape, Found>> = {};
    for (const shape of SHAPES) {
      const deal = deals[shape];
      if (deal) out[shape] = { deal, again: repeats.has(deal.key) };
    }
    return out;
  };
  const nothing = (shape: TradeShape) =>
    `No ${SHAPE_WORD[shape]} worth proposing this week${deps.limited ? " with your choices applied" : ""}.`;

  let wanted: Partial<Record<TradeShape, Found>> = {};
  let wantedRuns = 0;
  if (deps.runWanted) {
    wantedRuns = 1;
    wanted = best(deps.runWanted());
    for (const [shape, goal] of GOAL_OF) {
      if (wantedRuns >= deps.maxRuns) break;
      if (wanted[shape] && !wanted[shape].again) continue;
      wantedRuns += 1;
      wanted[shape] = fresher(wanted[shape], best(deps.runWanted(goal))[shape]);
    }
  }

  // Every shape already has a fresh deal at a wanted position: nothing below
  // could replace one, so the ordinary search is not run.
  const filled = SHAPES.every((shape) => wanted[shape] && !wanted[shape].again);
  let runs = filled ? 0 : 1;
  const base = filled ? null : deps.run();
  const baseDeals = base?.suggestions ?? [];
  const chosen = base ? best(base) : {};
  for (const shape of SHAPES) chosen[shape] = fresher(wanted[shape], chosen[shape]);
  const emptyTexts: Partial<Record<TradeShape, string | null>> = {};
  const blockedText = (suggestions: readonly TradeSuggestion[], shape: TradeShape) =>
    protectedEmptyText(suggestions, shape, deps.pivotGapPct, protectedIds);

  for (const [shape, goal] of GOAL_OF) {
    if (chosen[shape] && !chosen[shape].again) continue;
    if (runs >= deps.maxRuns) {
      emptyTexts[shape] = blockedText(baseDeals, shape);
      continue;
    }
    runs += 1;
    const extra = deps.run(goal);
    chosen[shape] = fresher(chosen[shape], best(extra)[shape]);
    if (!chosen[shape]) {
      const blocked = blockedText(extra.suggestions, shape) ?? blockedText(baseDeals, shape);
      const notice = noticeText(extra.notice);
      emptyTexts[shape] = blocked ?? `${nothing(shape)}${notice ? ` ${notice}` : ""}`;
    }
  }
  if (!chosen.pivot) {
    const notice = noticeText(base?.notice ?? null);
    emptyTexts.pivot =
      blockedText(baseDeals, "pivot") ?? `${nothing("pivot")}${notice ? ` ${notice}` : ""}`;
  }

  const picked = SHAPES.map((s) => chosen[s]?.deal).filter((s): s is TradeSuggestion => !!s);
  const grades = picked.length > 0 ? await deps.grade(picked) : [];
  const gradeOf = new Map(picked.map((s, i) => [s.key, grades[i] ?? null]));

  const playerIds = new Set<string>();
  const entries: StrategyEntry[] = SHAPES.map((shape) => {
    const s = chosen[shape]?.deal;
    if (!s) {
      return {
        shape,
        label: SHAPE_LABEL[shape],
        card: null,
        emptyText: emptyTexts[shape] ?? nothing(shape),
      };
    }
    const incoming = s.incoming.map((a) => toBuildAsset(a, deps.picks));
    const outgoing = s.outgoing.map((a) => toBuildAsset(a, deps.picks));
    for (const a of [...s.incoming, ...s.outgoing]) if (a.kind === "player") playerIds.add(a.playerId);
    const g = gradeOf.get(s.key) ?? null;
    const card: StrategyCard = {
      key: s.key,
      headline: s.headline,
      counterpartyRosterId: s.counterparty.rosterId,
      counterpartyTeamName: s.counterparty.teamName,
      counterpartyHandle: s.counterparty.ownerHandle,
      outgoing: s.outgoing.map(toStrategyAsset),
      incoming: s.incoming.map(toStrategyAsset),
      verdictLabel: g ? readerVerdict(g.verdictLabel) : null,
      confidenceLabel: g?.confidenceLabel ?? null,
      winsDelta: s.mine.winsDelta,
      valueDelta: Math.round(s.mine.valueDelta),
      acceptance: s.acceptance,
      proposal: {
        myRosterId: deps.myRosterId,
        theirRosterId: s.counterparty.rosterId,
        incoming: incoming.filter((a): a is BuildAsset => a !== null),
        outgoing: outgoing.filter((a): a is BuildAsset => a !== null),
      },
    };
    return { shape, label: SHAPE_LABEL[shape], card, emptyText: null };
  });
  return { entries, playerIds: [...playerIds], runs: runs + wantedRuns };
}
