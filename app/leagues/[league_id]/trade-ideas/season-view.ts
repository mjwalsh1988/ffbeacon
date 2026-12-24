/**
 * The season and ownership decisions the Trade Ideas page makes for itself. Pure.
 */

import type { ChoicesNoticeState } from "@/components/game-plan-choices/choices-notice";
import { categorizeLeague } from "@/lib/league-category";
import { describeChoices, isEmptyChoices, type GamePlanChoices } from "@/lib/league-blueprint/choices";
import { positionNoun } from "@/lib/site";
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

/** Said when a saved direction has no use because this team's games are done. */
export const DIRECTION_UNUSED =
  "Your saved direction is not used here because your games are done for this season, so deals are ranked on value.";

/**
 * Saved positions, as this page uses them. The Game Plan leans toward them; the
 * search here leaves out every trade that brings none of them back.
 */
function positionsSentence(choices: GamePlanChoices): string | null {
  const nouns = choices.wantPositions.map((p) => positionNoun(p, "plural"));
  if (nouns.length === 0) return null;
  const last = nouns[nouns.length - 1];
  const words =
    nouns.length < 3 ? nouns.join(" or ") : `${nouns.slice(0, -1).join(", ")}, or ${last}`;
  return `This page starts with only the trades that bring back ${words}.`;
}

/**
 * What the member is told about their saved choices above the suggestions, and
 * the choices really in effect. A saved direction only opens the Compete or
 * Rebuild control, and that control follows the season once the games are done,
 * so the direction is then named as unused and never as in effect.
 */
export function finderChoicesNotice(input: {
  choices: GamePlanChoices;
  passes: number;
  isDynasty: boolean;
  gamesDone: boolean;
  /** The reader asked for the standard view. */
  standard: boolean;
}): { notice: ChoicesNoticeState | null; inEffect: GamePlanChoices } {
  const { choices, isDynasty } = input;
  const unused = isDynasty && input.gamesDone && choices.direction !== null;
  const inEffect = unused ? { ...choices, direction: null } : choices;
  if (input.standard && !isEmptyChoices(choices)) return { notice: { kind: "standard" }, inEffect };
  const summary = [
    describeChoices({ ...inEffect, wantPositions: [] }, input.passes, isDynasty),
    positionsSentence(inEffect),
  ]
    .filter(Boolean)
    .join(" ");
  if (summary) {
    return { notice: { kind: "applied", summary, ...(unused ? { note: DIRECTION_UNUSED } : {}) }, inEffect };
  }
  return { notice: unused ? { kind: "unused", note: DIRECTION_UNUSED } : null, inEffect };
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
