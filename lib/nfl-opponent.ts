/**
 * Who a player's NFL team plays in one week, for the league views and Who
 * Should I Start. A team the week's games leave out is on a bye; otherwise the
 * rule is resolveOpponent in lib/waiver-wire/opponent.ts, handed a slate made
 * from those games.
 *
 * An empty or partial slate (a failed read gives an empty one) answers
 * "unknown", never a bye. So does a team code the NFL does not use.
 *
 * Pure: no database, no clock.
 */

import { normalizeEspnTeam } from "@/lib/nfl-odds";
import { NFL_TEAM_CODES } from "@/lib/nfl-teams";
import {
  resolveOpponent,
  type BoardOpponent,
  type WeekSlate,
} from "@/lib/waiver-wire/opponent";

/** Teams a week's slate must hold before a team missing from it is on a bye. */
export const MIN_COMPLETE_SLATE_TEAMS = 26;

/** Said on a page built while a schedule read was failing. */
export const SCHEDULE_UNREAD_NOTICE =
  "The NFL schedule could not be loaded just now, so some opponents, venues or scores may be missing. Reload the page to try again.";

/** "game", "bye", "no-team" or "unknown". */
export type NflGame = BoardOpponent["kind"];

export type PlayerNflGame = {
  /** The opponent's code. Null unless nflGame is "game". */
  nflOpponent: string | null;
  /** The venue the slate states. Null when it does not say. */
  nflIsHome: boolean | null;
  nflGame: NflGame;
};

/**
 * What a league view stores beside the opponent: only the two states that are
 * said in their own words. Absent with no opponent reads as not available.
 */
export function namedGame(nflGame: NflGame): { nflGame?: "bye" | "no-team" } {
  return nflGame === "bye" || nflGame === "no-team" ? { nflGame } : {};
}

/** True only when a complete list of the week's games leaves the team out. */
function hasNoGame(
  team: string,
  { byTeam, seasonGames, week }: {
    byTeam: ReadonlyMap<string, unknown>;
    seasonGames?: ReadonlyMap<string, boolean> | null;
    week?: number;
  },
): boolean {
  if (byTeam.size >= MIN_COMPLETE_SLATE_TEAMS) return !byTeam.has(team);
  if (!seasonGames || week === undefined || seasonGames.has(`${week}|${team}`)) return false;
  const prefix = `${week}|`;
  const playing = [...seasonGames.keys()].filter((key) => key.startsWith(prefix));
  return playing.length >= MIN_COMPLETE_SLATE_TEAMS;
}

export function playerNflGame(params: {
  /** His team that week. */
  team: string | null;
  isPast: boolean;
  /** The opponent on his projection row, when he has one. */
  projectedOpponent: string | null;
  /** The week's games by team code. */
  byTeam: ReadonlyMap<string, { opponent: string; isHome: boolean }>;
  /**
   * The season schedule, keyed `${week}|${TEAM}`, with the week asked about.
   * It names no opponent, but it says who plays when no games are stored, which
   * is every past season.
   */
  seasonGames?: ReadonlyMap<string, boolean> | null;
  week?: number;
}): PlayerNflGame {
  const team = params.team?.trim() ? normalizeEspnTeam(params.team) : null;
  const known = team !== null && NFL_TEAM_CODES.has(team);
  // A full list of the week's games without his team is a bye, whatever a
  // projection row says: some rows name no team to show they are an old one's.
  if (known && hasNoGame(team, params)) {
    return { nflOpponent: null, nflIsHome: null, nflGame: "bye" };
  }
  const found = resolveOpponent({
    team,
    isPast: params.isPast,
    projectedOpponent: params.projectedOpponent,
    slate: team !== null && !known ? null : (Object.fromEntries(params.byTeam) as WeekSlate),
    minCompleteTeams: MIN_COMPLETE_SLATE_TEAMS,
  });
  return found.kind === "game"
    ? { nflOpponent: found.team, nflIsHome: found.isHome, nflGame: "game" }
    : { nflOpponent: null, nflIsHome: null, nflGame: found.kind };
}
