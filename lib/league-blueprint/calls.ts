/**
 * Buy, sell, hold (plan 6.7). Pure.
 *
 * The ROSTER decides first and the market signal only strengthens or weakens
 * that decision (decision 3.6): a market signal alone never produces a call.
 * Starters are Sleeper's ACTUAL lineup, not the value-greedy fill the power
 * rankings cache stores. Defenders and specialists get no call at all; the
 * caller leaves them out and the page prints "No market value".
 *
 * Buys are not the reader's players. They are positions of need with named
 * targets on OTHER rosters (decision 18.4), each carrying a proposal into the
 * trade builder with the target incoming and nothing outgoing, so the builder
 * re-derives ownership the way every Trade Ideas link does.
 */

import { DYNASTY_KEEP_VALUE } from "@/lib/league-lineups/advice";
import { dropCandidateIds } from "@/lib/roster-badges";
import { acquirablePool } from "@/lib/trade-finder/packages";
import type { TeamProfile } from "@/lib/trade-finder/profile";
import type { TeamDirection } from "@/lib/trade-finder/types";
import type { LeagueBlueprintSettings } from "./default-settings";
import { BLUEPRINT_POSITIONS, type BlueprintPosition } from "./default-settings";
import type { BuyGroup, CallStrength, MarketSignalState, PlayerCall, RosterCall } from "./types";

export type CallPlayer = {
  id: string;
  position: BlueprintPosition;
  value: number;
  isStarter: boolean;
  /** Decimal years. */
  age: number | null;
  /** Whole seasons played. */
  yearsExperience: number | null;
  positionRank: number | null;
  inSurplus: boolean;
  signal: MarketSignalState | null;
};

/**
 * The notes name the signal window in days ("30-day"), the window the nightly
 * job measures each player against (Market Signals windowDays).
 */
export const noteHardSell = (days = 30) => `Priced near his ${days}-day high.`;
export const noteSellHigh = (days = 30) => `Aging and priced near his ${days}-day high.`;
export const noteKeep = (days = 30) => `Priced near his ${days}-day high, and still a keep.`;
export const noteHoldLow = (days = 30) => `Priced near his ${days}-day low: do not sell now.`;

/** Said on a player the member will not trade, where the model wanted to move him. */
export const NOTE_NEVER_TRADE = "On your list of players you will not trade.";

export const NOTE_HARD_SELL = noteHardSell();
export const NOTE_SELL_HIGH = noteSellHigh();
export const NOTE_KEEP = noteKeep();
export const NOTE_HOLD_LOW = noteHoldLow();

function marketLean(signal: MarketSignalState | null): "buy" | "sell" | null {
  if (signal === "sell" || signal === "watch_sell") return "sell";
  if (signal === "buy" || signal === "watch_buy") return "buy";
  return null;
}

export function computeCalls(
  players: readonly CallPlayer[],
  opts: {
    direction: TeamDirection;
    isDynasty: boolean;
    ageCutoff: LeagueBlueprintSettings["calls"]["ageCutoff"];
    /** Market Signals window, for the notes; 30 when absent. */
    windowDays?: number;
    /** Players the member will not trade: never a Sell, never a Cut. */
    neverTradeIds?: ReadonlySet<string>;
  },
): Record<string, PlayerCall> {
  const days = opts.windowDays ?? 30;
  const drops = dropCandidateIds(
    players.map((p) => ({
      id: p.id,
      value: p.value,
      isStarter: p.isStarter,
      age: p.age === null ? null : Math.floor(p.age),
      yearsExperience: p.yearsExperience,
      positionRank: p.positionRank,
    })),
    { isDynasty: opts.isDynasty },
  );
  const top3 = new Set(
    [...players]
      .sort((a, b) => b.value - a.value || a.id.localeCompare(b.id))
      .slice(0, 3)
      .map((p) => p.id),
  );

  const out: Record<string, PlayerCall> = {};
  for (const p of players) {
    const cutoff = opts.ageCutoff[p.position];
    const old = p.age !== null && p.age >= cutoff;
    let roster: RosterCall;
    if (!p.isStarter && drops.has(p.id) && (!opts.isDynasty || p.value < DYNASTY_KEEP_VALUE)) {
      roster = "cut";
    } else if (
      // A rebuilder never sells youth for being surplus: an under-cutoff
      // player is exactly what a rebuild is holding for.
      (p.inSurplus && (opts.direction !== "rebuild" || old)) ||
      (opts.direction === "rebuild" && old && p.value >= DYNASTY_KEEP_VALUE)
    ) {
      roster = "sell";
    } else if (p.isStarter && top3.has(p.id) && (opts.direction !== "rebuild" || !old)) {
      roster = "build";
    } else {
      roster = "hold";
    }

    const lean = marketLean(p.signal);
    let call: PlayerCall;
    if (roster === "sell") {
      // Hard only on a full "sell" signal (at or past the band's top); a
      // watch_sell is near it, not there, and stays a plain Sell with no note.
      call = p.signal === "sell"
        ? { call: "sell", strength: "hard", note: noteHardSell(days) }
        : { call: "sell", strength: "soft", note: null };
    } else if (roster === "hold" && lean === "sell" && old) {
      call = { call: "sell", strength: "soft", note: noteSellHigh(days) };
    } else if (roster === "build") {
      call = { call: "build", strength: null, note: lean === "sell" ? noteKeep(days) : null };
    } else if (roster === "cut") {
      call = { call: "cut", strength: null, note: null };
    } else if (lean === "buy") {
      call = { call: "hold", strength: null, note: noteHoldLow(days) };
    } else {
      call = { call: "hold", strength: null, note: null };
    }
    if ((call.call === "sell" || call.call === "cut") && opts.neverTradeIds?.has(p.id)) {
      call = { call: "hold", strength: null, note: NOTE_NEVER_TRADE };
    }
    out[p.id] = call;
  }
  return out;
}

/** The visible words of a call: "Hard sell", "Sell", "Build around", ... */
export function callLabel(call: PlayerCall): string {
  if (call.call === "sell") return call.strength === "hard" ? "Hard sell" : "Sell";
  if (call.call === "build") return "Build around";
  if (call.call === "cut") return "Cut candidate";
  return "Hold";
}

export type BuyTargetInput = {
  mine: TeamProfile;
  others: TeamProfile[];
  signals: ReadonlyMap<string, MarketSignalState>;
  myRosterId: number;
  settings: LeagueBlueprintSettings["calls"];
  /** Players the member will not trade, so they do not set what a target may cost. */
  neverGiveIds?: ReadonlySet<string>;
  /** Players the member does not want. */
  neverTargetIds?: ReadonlySet<string>;
  /** Teams the member will not trade with. */
  skipRosterIds?: ReadonlySet<number>;
  /** Positions the member wants: listed first, even where the lineup is not short. */
  wantPositions?: readonly BlueprintPosition[];
};

/**
 * Positions of need, most need first, with the best targets for each on other
 * rosters. Candidates come from the trade finder's own acquirablePool, so a
 * target is a player his owner can plausibly part with, never IR or taxi.
 */
export function computeBuyTargets(input: BuyTargetInput): BuyGroup[] {
  const { mine, others, signals, settings } = input;
  const wanted = new Set<BlueprintPosition>(input.wantPositions ?? []);
  const needs = BLUEPRINT_POSITIONS.map((p) => ({ position: p, need: mine.positionNeed[p] ?? 0 }))
    .filter((n) => wanted.has(n.position) || n.need >= settings.needMinPoints)
    .sort(
      (a, b) =>
        Number(wanted.has(b.position)) - Number(wanted.has(a.position)) ||
        b.need - a.need ||
        a.position.localeCompare(b.position),
    )
    .slice(0, Math.max(settings.maxNeedPositions, wanted.size));

  const bestSurplus = mine.surplus.reduce(
    (m, p) => (p.hasValue && p.value > m && !input.neverGiveIds?.has(p.playerId) ? p.value : m),
    0,
  );
  const low = bestSurplus > 0 ? bestSurplus * settings.targetValueLow : 0;
  const high = bestSurplus > 0 ? bestSurplus * settings.targetValueHigh : Infinity;

  const groups: BuyGroup[] = [];
  for (const { position, need } of needs) {
    const candidates: Array<{
      playerId: string;
      rosterId: number;
      ownerHandle: string | null;
      ownerTeamName: string;
      projPoints: number;
      lean: "buy" | "sell" | null;
      strength: CallStrength;
    }> = [];
    for (const theirs of others) {
      if (theirs.team.rosterId === input.myRosterId) continue;
      if (input.skipRosterIds?.has(theirs.team.rosterId)) continue;
      const pool = acquirablePool(theirs, mine, {
        goal: "balanced",
        targetPlayerIds: [],
        allowPicks: false,
        positions: new Set([position]),
        excludePlayerIds: input.neverTargetIds,
      });
      for (const ref of pool) {
        if (ref.kind !== "player") continue;
        const pl = ref.player;
        if (pl.isInactive || !pl.hasValue || pl.value < low || pl.value > high) continue;
        const signal = signals.get(pl.playerId) ?? null;
        const lean = marketLean(signal);
        candidates.push({
          playerId: pl.playerId,
          rosterId: theirs.team.rosterId,
          ownerHandle: theirs.team.ownerHandle,
          ownerTeamName: theirs.team.teamName,
          projPoints: pl.projPoints ?? 0,
          lean,
          strength: lean === "buy" ? "hard" : "soft",
        });
      }
    }
    candidates.sort(
      (a, b) =>
        Number(b.lean === "buy") - Number(a.lean === "buy") ||
        b.projPoints - a.projPoints ||
        a.playerId.localeCompare(b.playerId),
    );
    groups.push({
      position,
      need: Math.round(need * 10) / 10,
      targets: candidates.slice(0, settings.targetsPerPosition).map((c) => ({
        playerId: c.playerId,
        rosterId: c.rosterId,
        ownerHandle: c.ownerHandle,
        ownerTeamName: c.ownerTeamName,
        strength: c.strength,
        proposal: {
          myRosterId: input.myRosterId,
          theirRosterId: c.rosterId,
          incoming: [{ kind: "player", playerId: c.playerId }],
          outgoing: [],
        },
      })),
    });
  }
  return groups;
}
