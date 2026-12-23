/**
 * The season and ownership decisions the Trade Ideas page makes for itself. Pure.
 */

import { categorizeLeague } from "@/lib/league-category";
import type { SleeperLeague } from "@/lib/sleeper";
import type { TradeFinderLeague } from "@/lib/trade-finder-data";
import { tradeLeagueKindOf } from "@/lib/trade-finder/types";

/**
 * Whether the league carries over (dynasty or keeper) and so keeps trading
 * after its season. Also decides whether a finished league is synced again
 * here: only one that still trades has rosters that can move. `isDynasty`
 * defaults to Sleeper's own type, for a caller holding stored settings only.
 */
export function carriesOver(
  sleeperLeague: SleeperLeague,
  isDynasty: boolean = Number(sleeperLeague.settings?.type) === 2,
): boolean {
  return (
    tradeLeagueKindOf(categorizeLeague(sleeperLeague), isDynasty) === "dynasty" ||
    Number(sleeperLeague.settings?.type) === 1
  );
}

/**
 * Whether the season being over closes this page. A league that carries over
 * stays open. Same rule as lib/trade-finder/league-gate.ts, and
 * season-view.test.ts holds the two together.
 */
export function showsPostSeasonNotice(input: {
  complete: boolean;
  sleeperLeague: SleeperLeague;
  isDynasty: boolean;
}): boolean {
  return input.complete && !carriesOver(input.sleeperLeague, input.isDynasty);
}

/** The one sentence that says why figures are missing after a season. */
export const OFFSEASON_SENTENCE =
  "The season is over, so there is no projection. Trades here are measured on value alone.";

/**
 * The league with everything the finished season's projections and schedule
 * produced taken off it, so the engine, the builder and the evaluation work on
 * value alone. Rosters, values, value rank, picks and ages are still true.
 */
export function withoutFinishedSeason(league: TradeFinderLeague): TradeFinderLeague {
  return {
    ...league,
    seasonDone: true,
    teams: league.teams.map((team) => ({
      ...team,
      statusKey: null,
      statusLabel: null,
      pulseRank: null,
      pulse: null,
      players: team.players.map((p) => ({ ...p, projPoints: null })),
    })),
  };
}

/**
 * Whether the team being viewed is the reader's own. `?roster=` wins over the
 * reader's identity (lib/league-viewer.ts), so a viewed team that the address
 * did not name came from the identity and is theirs. One the address did name
 * is theirs only when the identity alone picks the same team.
 */
export function isOwnTeam(input: {
  viewedRosterId: number;
  rosterParam: number | null;
  /** The match with no `?roster=`. */
  identityRosterId: number | null;
}): boolean {
  if (input.rosterParam !== input.viewedRosterId) return true;
  return input.identityRosterId === input.viewedRosterId;
}
