/**
 * Which categories a sentence may name as the reason a player leads.
 *
 * One rule for every surface (the verdict, the share image, and the "What is
 * driving it" takeaway): name only categories that pulled TOWARD the leader,
 * largest pull first. A pull is weight * (share - 0.5), never weight * share.
 * The latter stays large for a heavily weighted category the leader lost, so
 * sorting by it can say a player "leads on" a figure the other player has more
 * of.
 *
 * Pure. Takes plain data, returns plain data.
 */

import { METRICS } from "./metrics";
import type { BeaconEdge, GroupEdge, GroupEdgeContribution } from "./types";

const METRIC_ORDER = new Map(METRICS.map((m, index) => [m.key, index]));

/** The labels of the categories behind a head-to-head leader. Empty when even. */
export function pairLeaderDrivers(edge: BeaconEdge, max = 2): string[] {
  if (edge.leader === "even") return [];
  // Contributions arrive sorted by absolute pull, so filtering keeps the order.
  return edge.contributions
    .filter((c) => (edge.leader === "a" ? c.contribution > 0 : c.contribution < 0))
    .slice(0, max)
    .map((c) => c.label);
}

/**
 * The same rule for a group of two to eight. Empty when there is no leader.
 *
 * With more than two sides a category also has to be one the leader alone is
 * best at (rank exactly 1, since tied ranks are averaged), so "leads on" is
 * literally true of the group.
 *
 * With exactly two sides this names what pairLeaderDrivers names, in the same
 * order: side 0's share is the pairwise share (see computeGroupEdge), so the
 * pull is read from side 0 and mirrored for side 1, which gives the identical
 * numbers, and ties keep registry order as computeEdge's stable sort does.
 */
export function groupLeaderDrivers(edge: GroupEdge, max = 2): string[] {
  const leader = edge.leader;
  if (leader == null) return [];
  const isPair = edge.sides.length === 2;
  const source = edge.sides[isPair ? 0 : leader]?.contributions ?? [];
  const toward = isPair && leader === 1 ? -1 : 1;
  const pull = (c: GroupEdgeContribution) => toward * c.weight * (c.share - 0.5);

  return source
    .filter((c) => pull(c) > 0 && (isPair || c.rank === 1))
    .sort((x, y) => (METRIC_ORDER.get(x.key) ?? 0) - (METRIC_ORDER.get(y.key) ?? 0))
    .sort((x, y) => pull(y) - pull(x))
    .slice(0, max)
    .map((c) => c.label);
}
