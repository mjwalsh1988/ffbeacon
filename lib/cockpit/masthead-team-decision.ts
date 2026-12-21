import { recordLabel } from "@/components/league-schedule/format";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";

/**
 * What the "Your team" strip in the league masthead says (cockpit CK-T206).
 *
 * Pure, so every branch can be tested without a page. The slot reads the
 * stored rows and hands them here; the answer is the strip's words, or null
 * when the strip should not be drawn.
 *
 * Nothing is invented. A record the row does not hold is left out, and so is a
 * status the Power Pulse cache does not hold. A figure is never replaced by a
 * zero.
 */
export type MastheadTeamInput = {
  /** layout.cockpit.leagueJobs */
  switchOn: boolean;
  viewer: SleeperViewer | null;
  /** The reader's stored roster and the team name stored for its owner, or
   *  null when the reader has no roster in this league. */
  roster: {
    teamName: string | null;
    wins: number | null;
    losses: number | null;
    ties: number | null;
  } | null;
  /** The cached status word ("Contender", "Rebuilder", "Longshot"), or null. */
  statusLabel: string | null;
};

export type MastheadTeam = {
  teamName: string;
  /** "2-12", or "2-12-1" with ties. Null when the row holds no record. */
  record: string | null;
  /** Null when the cache holds no status for this team. */
  status: string | null;
};

function isCount(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function mastheadTeamStrip(input: MastheadTeamInput): MastheadTeam | null {
  if (!input.switchOn) return null;
  if (!input.viewer) return null;
  if (!input.roster) return null;

  const teamName = input.roster.teamName?.trim() ?? "";
  if (!teamName) return null;

  const { wins, losses, ties } = input.roster;
  const record =
    isCount(wins) && isCount(losses)
      ? recordLabel({ wins, losses, ties: isCount(ties) ? ties : 0 })
      : null;

  const status = input.statusLabel?.trim() || null;

  return { teamName, record, status };
}
