import "server-only";

/**
 * Who may open a team's Game Plan, and who may share its picture.
 *
 * Owner rule 2026-12-23: once the paywall is in force a member opens and shares
 * the Game Plan of their own teams only, so one membership cannot serve a whole
 * league. An admin opens every team and shares only their own. Before the
 * paywall date the Game Plan is free on every team ("free").
 *
 * getMembershipAccess stays the "is a member" question for every premium feature.
 * The own-team rule belongs to the Game Plan and lives here.
 */

import { cache } from "react";
import { getMembershipAccess } from "./access";
import { loadGamePlanPaywall } from "./game-plan-gate";
import { loadOwnTeam, ownsRoster, type OwnTeam } from "./own-team";

export type GamePlanReader =
  /** The paywall is not in force. */
  | { kind: "free" }
  /**
   * `checkFailed` means a read failed and they may be a member. Nothing opens
   * either way, but a page must not sell to them.
   */
  | { kind: "not-member"; checkFailed?: true }
  | { kind: "member"; userId: string; team: OwnTeam }
  | { kind: "admin"; userId: string; team: OwnTeam };

/** `leagueRowId` is leagues.id. */
export const loadGamePlanReader = cache(async (leagueRowId: string): Promise<GamePlanReader> => {
  if (!(await loadGamePlanPaywall()).premium) return { kind: "free" };
  const { userId, isAdmin, isMember, checkFailed } = await getMembershipAccess();
  if (!userId || !(isAdmin || isMember)) {
    return checkFailed ? { kind: "not-member", checkFailed } : { kind: "not-member" };
  }
  return { kind: isAdmin ? "admin" : "member", userId, team: await loadOwnTeam(leagueRowId) };
});

export function canOpenGamePlan(reader: GamePlanReader, rosterId: number): boolean {
  if (reader.kind === "free" || reader.kind === "admin") return true;
  return reader.kind === "member" && ownsRoster(reader.team, rosterId);
}

/**
 * The account a share picture may be made for, or null. Null while the Game
 * Plan is free: sharing then needs no account and no signed link.
 */
export function sharePictureFor(reader: GamePlanReader, rosterId: number): string | null {
  if (reader.kind !== "member" && reader.kind !== "admin") return null;
  return ownsRoster(reader.team, rosterId) ? reader.userId : null;
}
