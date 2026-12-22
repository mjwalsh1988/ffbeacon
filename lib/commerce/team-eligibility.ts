/**
 * Why one team has no Blueprint, and so no review to sell. Pure.
 *
 * One rule for the Blueprint page, the overview, the order page and the server
 * actions. `chopped` is `isChoppedLeague(settings, every roster's week)`.
 */

import { canHaveBlueprint, choppedOutWeek } from "@/lib/chopped/team-state";

export type BlueprintBlock = { kind: "chopped"; week: number } | { kind: "empty" };

export function blueprintBlock(
  chopped: boolean,
  team: { eliminatedWeek: number | null | undefined; playerCount: number },
): BlueprintBlock | null {
  if (canHaveBlueprint({ chopped, ...team })) return null;
  const week = choppedOutWeek(chopped, team.eliminatedWeek);
  return week !== null ? { kind: "chopped", week } : { kind: "empty" };
}
