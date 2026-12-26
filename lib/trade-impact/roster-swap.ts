/**
 * What a trade does to one team's starting lineup, week by week.
 *
 * lib/faab/marginal.ts answers the same question for a waiver claim: add one
 * player, cut one player, measure the lineup. A trade is that question with the
 * counts unpinned. Two in and three out is an ordinary offer, and so is one in
 * and one out, and the arithmetic should not care which it is looking at.
 *
 * The method is unchanged and deliberately dumb. For every remaining week, build
 * the optimal lineup as the roster stands, then build it again with the outgoing
 * players struck from the candidate pool and the incoming ones added, and take
 * the difference. No positional heuristics, no "this fills a need" adjustment.
 * If a player never displaces anybody the difference is zero for that week, and
 * a player sent away who was riding the bench costs nothing, both of which fall
 * out of the two builds rather than out of a special case.
 *
 * A week a player has no projection for is a week he is simply not a candidate.
 * That is a bye or an unpublished projection, and scoring him at zero would
 * quietly drag a real starter out of the lineup and report the loss as the
 * trade's doing.
 *
 * Pure. Every candidate arrives already projected by lib/power-pulse/project.ts,
 * which is the rule that keeps a trade answer and a Power Pulse answer from ever
 * disagreeing about what a player is projected to do.
 */

import {
  buildOptimalLineup,
  lineupSigma,
  type LineupCandidate,
  type SlotEligibilityMap,
} from "@/lib/power-pulse/lineup";
import { mean } from "@/lib/power-pulse/math";
import { PULSE_SLOT_ELIGIBILITY } from "@/lib/power-pulse/types";
import type { WeeklyDistribution } from "@/lib/power-pulse/what-if";

/** Floating point slack. Below this a week counts as unchanged. */
const EPSILON = 1e-9;

/** One remaining week, before and after. */
export type SwapWeekDetail = {
  week: number;
  beforeTotal: number;
  afterTotal: number;
  delta: number;
  /** Incoming player ids that made the optimal lineup that week. */
  startingIncoming: string[];
};

export type RosterSwapInput = {
  /** Projectable startable slot tokens, in league order. */
  slots: string[];
  /** The slot map from the IDP switch (plan R-25). Absent: the OFF map. */
  slotMap?: SlotEligibilityMap;
  /** Remaining weeks, ascending. */
  weeks: number[];
  /** This roster's projectable candidates per week, BEFORE the trade. */
  rosterByWeek: Map<number, LineupCandidate[]>;
  /** Candidates arriving, per week. Same projection terms. */
  incomingByWeek: Map<number, LineupCandidate[]>;
  /** Player ids leaving. Removed from every week. */
  outgoingPlayerIds: string[];
};

export type RosterSwapResult = {
  weeks: SwapWeekDetail[];
  weeklyBefore: WeeklyDistribution;
  weeklyAfter: WeeklyDistribution;
  /** Mean optimal-lineup points per week, before and after. */
  meanBefore: number;
  meanAfter: number;
  delta: number;
  weeksImproved: number;
  weeksWorsened: number;
  /** Weeks each incoming player actually starts. */
  incomingStartWeeks: Record<string, number>;
  /**
   * Weeks each OUTGOING player starts in the BEFORE lineup, keyed the same way.
   *
   * The mirror of incomingStartWeeks. The League Relay evaluates an executed
   * trade as its un-trade (lib/league-relay/trade-impact.ts), and from that side
   * the players a manager actually RECEIVED are the outgoing ones, so this is
   * the only place "how often does what they got actually start" can be read
   * without building every lineup a second time.
   */
  outgoingStartWeeks: Record<string, number>;
  /**
   * Each traded player's mean points per week while seated: in the AFTER lineup
   * for arrivals, in the BEFORE lineup for departures. Keyed like the start-week
   * records. It says how much of a position's change is that player's own.
   */
  incomingStarterPoints: Record<string, number>;
  outgoingStarterPoints: Record<string, number>;
  /**
   * Mean points per week from each starting slot, before and after, aligned by
   * index with `slots`.
   *
   * Carried out of here rather than recomputed by the caller, and that is worth
   * a sentence. The optimal lineup for every week is built in the loop below,
   * and the per-slot breakdown is sitting in `filled.slots` when it happens.
   * A caller that wants "which starting slot is weakest" and throws this away
   * has to rebuild every one of those lineups a second time: 2 scenarios by 14
   * remaining weeks is 28 exact augmenting-path fills to recover a number that
   * was already in hand.
   */
  slotPointsBefore: number[];
  slotPointsAfter: number[];
  /**
   * Mean points per week from the STARTERS at each position, before and after.
   * Only players seated by the optimal lineup count, each under his own
   * position, so a FLEX starter counts as what he is and a bench player counts
   * for nothing. Both records carry the same keys: every position on this
   * roster or arriving that a slot can take, so a position whose starters fall
   * to nothing reads as zero rather than as missing.
   */
  positionPointsBefore: Record<string, number>;
  positionPointsAfter: Record<string, number>;
};

/**
 * Run the swap.
 *
 * `incomingStartWeeks` is keyed only by players who had a projection in at least
 * one week. A player with none never enters the lineup build, so giving him a
 * zero here would read as "we checked and he never starts" when the truth is
 * "we had nothing to check him with". The caveat list is where that belongs.
 */
export function computeRosterSwap(input: RosterSwapInput): RosterSwapResult {
  const { slots, weeks, rosterByWeek, incomingByWeek, outgoingPlayerIds } = input;

  const leaving = new Set(outgoingPlayerIds);

  // Every arriving player we have at least one projection for. Seeded to zero so
  // a player who is projected but never starts is reported honestly as zero.
  const incomingStartWeeks: Record<string, number> = {};
  const outgoingStartWeeks: Record<string, number> = {};
  const incomingPointSum: Record<string, number> = {};
  const outgoingPointSum: Record<string, number> = {};
  for (const arrivals of incomingByWeek.values()) {
    for (const candidate of arrivals) {
      if (incomingStartWeeks[candidate.playerId] === undefined) {
        incomingStartWeeks[candidate.playerId] = 0;
      }
    }
  }

  const detail: SwapWeekDetail[] = [];
  const weeklyBefore: WeeklyDistribution = new Map();
  const weeklyAfter: WeeklyDistribution = new Map();
  const beforeTotals: number[] = [];
  const afterTotals: number[] = [];
  const slotSumBefore = slots.map(() => 0);
  const slotSumAfter = slots.map(() => 0);
  let weeksImproved = 0;
  let weeksWorsened = 0;

  const startable = new Set(
    slots.flatMap((slot) => (input.slotMap ?? PULSE_SLOT_ELIGIBILITY)[slot] ?? []),
  );
  const positionSumBefore: Record<string, number> = {};
  const positionSumAfter: Record<string, number> = {};

  for (const week of weeks) {
    const roster = rosterByWeek.get(week) ?? [];
    const arrivals = incomingByWeek.get(week) ?? [];
    const arrivingIds = new Set(arrivals.map((c) => c.playerId));

    const before = buildOptimalLineup(slots, roster, input.slotMap);
    const after = buildOptimalLineup(slots, [
      ...roster.filter((c) => !leaving.has(c.playerId)),
      ...arrivals,
    ], input.slotMap);

    // Positions come from the candidates, not the slots: a FLEX slot does not
    // say who is in it.
    const positionById = new Map<string, string>();
    for (const candidate of [...roster, ...arrivals]) {
      positionById.set(candidate.playerId, candidate.position);
      const takesSlot = [candidate.position, ...(candidate.eligible ?? [])].some((p) =>
        startable.has(p),
      );
      if (!takesSlot) continue;
      positionSumBefore[candidate.position] ??= 0;
      positionSumAfter[candidate.position] ??= 0;
    }
    for (const [lineup, sums] of [
      [before, positionSumBefore],
      [after, positionSumAfter],
    ] as const) {
      for (const slot of lineup.slots) {
        const position = slot.playerId ? positionById.get(slot.playerId) : undefined;
        if (position) sums[position] = (sums[position] ?? 0) + slot.points;
      }
    }

    weeklyBefore.set(week, {
      mean: before.total,
      sigma: lineupSigma(before.slots),
    });
    weeklyAfter.set(week, {
      mean: after.total,
      sigma: lineupSigma(after.slots),
    });

    // The per-slot breakdown, captured while the lineup exists. See
    // slotPointsBefore in RosterSwapResult for why it is not left behind.
    before.slots.forEach((slot, i) => {
      slotSumBefore[i] += slot.points;
    });
    after.slots.forEach((slot, i) => {
      slotSumAfter[i] += slot.points;
    });

    // Each departing player is counted once per week, from the lineup he was
    // part of before the swap. Seeded to zero once he has a projection, for the
    // same reason as the incoming side.
    for (const candidate of roster) {
      if (leaving.has(candidate.playerId) && outgoingStartWeeks[candidate.playerId] === undefined) {
        outgoingStartWeeks[candidate.playerId] = 0;
      }
    }
    const departedCounted = new Set<string>();
    for (const slot of before.slots) {
      const id = slot.playerId;
      if (!id || !leaving.has(id) || departedCounted.has(id)) continue;
      departedCounted.add(id);
      outgoingStartWeeks[id] = (outgoingStartWeeks[id] ?? 0) + 1;
      outgoingPointSum[id] = (outgoingPointSum[id] ?? 0) + slot.points;
    }

    const startingIncoming: string[] = [];
    const counted = new Set<string>();
    for (const slot of after.slots) {
      const id = slot.playerId;
      if (!id || !arrivingIds.has(id) || counted.has(id)) continue;
      counted.add(id);
      startingIncoming.push(id);
      incomingStartWeeks[id] = (incomingStartWeeks[id] ?? 0) + 1;
      incomingPointSum[id] = (incomingPointSum[id] ?? 0) + slot.points;
    }

    const delta = after.total - before.total;
    if (delta > EPSILON) weeksImproved += 1;
    else if (delta < -EPSILON) weeksWorsened += 1;

    beforeTotals.push(before.total);
    afterTotals.push(after.total);
    detail.push({
      week,
      beforeTotal: before.total,
      afterTotal: after.total,
      delta,
      startingIncoming,
    });
  }

  const meanBefore = mean(beforeTotals);
  const meanAfter = mean(afterTotals);
  // A position is only ever added inside the week loop, so weeks is not empty
  // for any key divided here.
  const perWeek = (sums: Record<string, number>): Record<string, number> =>
    Object.fromEntries(
      Object.entries(sums).map(([position, total]) => [position, total / weeks.length]),
    );

  // Same keys as the start-week record, so a player who never starts reads 0.
  const starterPoints = (
    starts: Record<string, number>,
    sums: Record<string, number>,
  ): Record<string, number> =>
    Object.fromEntries(
      Object.keys(starts).map((id) => [id, (sums[id] ?? 0) / Math.max(1, weeks.length)]),
    );

  return {
    weeks: detail,
    weeklyBefore,
    weeklyAfter,
    meanBefore,
    meanAfter,
    delta: meanAfter - meanBefore,
    weeksImproved,
    weeksWorsened,
    incomingStartWeeks,
    outgoingStartWeeks,
    incomingStarterPoints: starterPoints(incomingStartWeeks, incomingPointSum),
    outgoingStarterPoints: starterPoints(outgoingStartWeeks, outgoingPointSum),
    // Averaged over the weeks considered, so a slot's figure is a per-week rate
    // and comparable with meanBefore / meanAfter. An empty week list would make
    // this a division by zero, so it falls to zeros rather than NaN.
    slotPointsBefore: slotSumBefore.map((v) => (weeks.length > 0 ? v / weeks.length : 0)),
    slotPointsAfter: slotSumAfter.map((v) => (weeks.length > 0 ? v / weeks.length : 0)),
    positionPointsBefore: perWeek(positionSumBefore),
    positionPointsAfter: perWeek(positionSumAfter),
  };
}
