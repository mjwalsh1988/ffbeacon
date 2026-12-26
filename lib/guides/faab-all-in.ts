/**
 * The FAAB guide's description of the calculator's all-in rule, built from the
 * live settings so the guide and lib/faab/ladder.ts cannot quote two rules.
 *
 * The range is a sliding floor under the walk-away line, not a cap: the ladder
 * takes the larger of it and the player's worth, as a share of the full season
 * budget, and never more than the money left. A connected league always uses
 * the medium range. Manual mode uses the range for the need the reader picked.
 */

import type { LeagueDumpSettings } from "@/lib/faab/types";

/** "1 point", "12 points", "3.5 points". */
const points = (n: number): string => `${n} ${n === 1 ? "point" : "points"}`;

/** The two ends of a range in order, whatever order an admin saved them in. */
function ends(range: { minPct: number; maxPct: number }): [number, number] {
  return [Math.min(range.minPct, range.maxPct), Math.max(range.minPct, range.maxPct)];
}

export function allInRuleText(dump: LeagueDumpSettings): string {
  if (!dump.enabled) {
    return "The calculator's all-in rule is switched off right now, so its walk-away line comes from what the player is worth to your team. When to go past that is your call.";
  }
  const [low, high] = ends(dump.ranges.medium);
  const [needLow, needHigh] = ends(dump.ranges.high);
  const reach =
    low === high
      ? `to at least ${low} percent of your full season budget`
      : `to at least ${low} percent of your full season budget, and up to about ${high} percent for the biggest upgrades`;
  const manual =
    needLow === needHigh ? `${needHigh} percent` : `${needLow} to ${needHigh} percent`;
  return [
    `The calculator has its own all-in rule. It raises your walk-away line, the most it says he is worth to you, ${reach}, never more than you have left.`,
    "A player who is worth more than that on his own keeps the higher figure.",
    `It flags the case on its own when a claim adds about ${points(dump.oddsPointsThreshold)} of playoff odds, or about ${points(dump.pointsPerWeekThreshold)} a week to your lineup.`,
    `Without a league connected, the range follows the need you pick, and for Starter you need now it is ${manual}.`,
    "Chopped leagues do not use this rule.",
  ].join(" ");
}
