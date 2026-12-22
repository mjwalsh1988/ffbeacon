/**
 * Words for the two trade figures that can round to nothing.
 *
 * A projection of exactly zero means every stored week has the player out, so
 * "0.0 pts/wk" reads as a measurement when the fact is that he is not expected
 * to play. A lineup change that rounds to 0.0 means the deal moves nobody in the
 * best lineup, which is "No change".
 *
 * Pure. Each label is one string, so a figure stays one text node.
 */

export function roundsToZero(value: number): boolean {
  return Number(value.toFixed(1)) === 0;
}

/** A player's projected points a week. */
export function projPointsLabel(points: number | null): string {
  if (points === null) return "no projection";
  if (points === 0) return "not expected to play";
  if (roundsToZero(points)) return "under 0.1 pts/wk";
  return `${points.toFixed(1)} pts/wk`;
}

/** The change a deal makes to a starting lineup, signed, one decimal. */
export function lineupChangeLabel(delta: number | null): string {
  if (delta === null) return "No projection";
  if (roundsToZero(delta)) return "No change";
  return `${delta > 0 ? "+" : "-"}${Math.abs(delta).toFixed(1)}`;
}
