/**
 * Where every team of a league finished, or can still finish. Pure.
 *
 * PLACES come from lib/power-pulse/bracket-places.ts, which states the bracket
 * rules. On top of those:
 *   - Teams in neither bracket fill the places neither bracket plays for, by
 *     regular season record (wins plus half a tie, then points for, then
 *     roster id).
 *   - A losers bracket that cannot be read leaves those teams one shared range,
 *     and says so. An empty one is only believed when at most one team is
 *     outside the winners bracket.
 *   - A league with no playoffs finishes in record order once it is complete.
 *
 * STATES
 *   hidden       nothing to show: before the playoffs, a chopped league, or a
 *                complete league that was never played.
 *   no_bracket   the playoffs started and there is no winners bracket.
 *   in_progress  some places are still open.
 *   final        every team has exactly one place. Sleeper's league status
 *                alone never says this.
 *   unrecorded   the league is complete and places are still open.
 */

import { ordinal } from "@/components/league-schedule/format";
import { bracketRanges, bracketRosters, type TeamPlaces } from "@/lib/power-pulse/bracket-places";
import { seedIndices } from "@/lib/power-pulse/simulate";
import type { SleeperBracketMatch } from "@/lib/sleeper";

export type StandingsTeam = {
  id: number;
  name: string;
  handle: string | null;
  avatar: string | null;
  record: { wins: number; losses: number; ties: number };
  pointsFor: number;
};

export type StandingsRow = StandingsTeam & {
  best: number;
  worst: number;
  /** Every place still reachable, ascending. */
  places: number[];
  locked: boolean;
  /** How a locked place was settled, in words. Null while it is open. */
  decidedBy: string | null;
};

export type StandingsState = "hidden" | "no_bracket" | "in_progress" | "final" | "unrecorded";

export type FinalStandings = {
  state: StandingsState;
  notes: string[];
  rows: StandingsRow[];
  /** True for a league with no playoffs: first place is a record, not a title. */
  byRecord?: boolean;
  /** Bracket games with no result yet. Null when a bracket could not be read. */
  gamesLeft?: number | null;
};

export type StandingsInput = {
  teams: readonly StandingsTeam[];
  winnersBracket: readonly SleeperBracketMatch[] | null;
  losersBracket: readonly SleeperBracketMatch[] | null;
  /** Sleeper's playoff_type: 0 toilet bowl, 1 consolation. */
  playoffType: number;
  hasPlayoffs: boolean;
  chopped: boolean;
  status: string | null;
  /** The playoff start week has been reached. */
  started: boolean;
};

const BY_RECORD = "Placed by regular season record";

const PLACE_GAME_NAMES: Record<number, string> = {
  3: "third place game",
  5: "fifth place game",
  7: "seventh place game",
};

/**
 * What the league overview draws. The strip pointing at the bracket shows from
 * the start of the playoffs and stays; the whole block joins it once every
 * place is final. A league with no playoffs (`byRecord`) has no bracket.
 */
export function overviewStandingsView(
  state: StandingsState,
  byRecord = false,
): "block" | "strip" | "both" | null {
  if (state === "hidden") return null;
  if (state === "final") return byRecord ? "block" : "both";
  return "strip";
}

/**
 * Whether a matchups view carries the finishing places: the bracket view of a
 * league with playoffs, or the week view of one without.
 */
export function showsStandings(
  view: "week" | "team" | "bracket",
  hasPlayoffs: boolean,
  chopped: boolean,
): boolean {
  if (chopped) return false;
  return view === "bracket" ? hasPlayoffs : view === "week" && !hasPlayoffs;
}

/** The sentence for a locked team, from the last bracket game it is in. */
function decidedWords(
  rosterId: number,
  games: readonly SleeperBracketMatch[],
  kind: "winners" | "consolation" | "toilet",
  place: number,
  teamCount: number,
): string {
  const own = games
    .filter((g) => g.t1 === rosterId || g.t2 === rosterId)
    .sort((a, b) => b.r - a.r)[0];
  if (!own?.p || own.w === null || own.l === null) return "No placement game for this spot";
  const won = own.w === rosterId;
  if (kind === "toilet") {
    if (place === teamCount) return "Finished last in the toilet bowl";
    if (place === teamCount - 1 && own.p === 1) return "Finished next to last in the toilet bowl";
    const top = teamCount - own.p;
    return `Placed by the toilet bowl game for ${ordinal(top)} and ${ordinal(top + 1)}`;
  }
  const verb = won ? "Won" : "Lost";
  const prefix = kind === "consolation" ? "consolation " : "";
  if (own.p === 1) return `${verb} the ${prefix || "championship "}${prefix ? "final" : "game"}`;
  return `${verb} the ${prefix}${PLACE_GAME_NAMES[own.p] ?? `${ordinal(own.p)} place game`}`;
}

export function buildFinalStandings(input: StandingsInput): FinalStandings {
  const nothing = (state: StandingsState, notes: string[] = []): FinalStandings => ({
    state,
    notes,
    rows: [],
  });
  const complete = input.status === "complete";
  const n = input.teams.length;
  if (input.chopped || n === 0) return nothing("hidden");
  // Marked complete with no game played: there is no finish to show.
  const neverPlayed =
    input.teams.every(
      (t) => t.record.wins + t.record.losses + t.record.ties === 0 && t.pointsFor === 0,
    ) &&
    ![...(input.winnersBracket ?? []), ...(input.losersBracket ?? [])].some((g) => g.w !== null);
  if (complete && neverPlayed) return nothing("hidden");

  const byId = [...input.teams].sort((a, b) => a.id - b.id);
  const inRecordOrder = seedIndices(
    n,
    byId.map((t) => t.record.wins + t.record.ties * 0.5),
    byId.map((t) => t.pointsFor),
    null,
    n,
  ).map((i) => byId[i]);
  const row = (team: StandingsTeam, places: number[], decidedBy: string): StandingsRow => ({
    ...team,
    places,
    best: places[0],
    worst: places[places.length - 1],
    locked: places.length === 1,
    decidedBy: places.length === 1 ? decidedBy : null,
  });

  if (!input.hasPlayoffs) {
    if (!complete) return nothing("hidden");
    return {
      state: "final",
      notes: [],
      rows: inRecordOrder.map((team, i) => row(team, [i + 1], BY_RECORD)),
      byRecord: true,
    };
  }
  if (!input.started) return nothing("hidden");

  const known = new Set(byId.map((t) => t.id));
  const readable = (games: readonly SleeperBracketMatch[] | null) =>
    games && bracketRosters(games).every((id) => known.has(id)) ? games : null;
  const winnersGames = readable(input.winnersBracket);
  const losersGames = readable(input.losersBracket);
  const ranges = bracketRanges(winnersGames, losersGames, input.playoffType, n);
  if (!winnersGames || !ranges.winners) {
    return nothing("no_bracket", [
      input.winnersBracket?.length === 0
        ? "Sleeper has no bracket for this league, so there are no finishing places to show."
        : "We could not read the playoff bracket from Sleeper, so there are no finishing places to show.",
    ]);
  }

  const w = ranges.winners.size;
  const losersKind = input.playoffType === 1 ? "consolation" : "toilet";
  // Losers [] with two or more teams outside the winners bracket is no bracket.
  const losers: TeamPlaces | null =
    ranges.losers && (ranges.losers.size > 0 || n - w < 2) ? ranges.losers : null;
  const outside = inRecordOrder.filter((t) => !ranges.winners!.has(t.id) && !losers?.has(t.id));

  // The places neither bracket plays for. All of them below the winners
  // bracket when the losers bracket cannot be read.
  const l = losers?.size ?? 0;
  const open = Array.from({ length: n - w }, (_, i) => w + i + 1).filter((place) =>
    input.playoffType === 1 ? place > w + l : place <= n - l,
  );

  const notes: string[] = [];
  if (!losers && n - w >= 2) {
    const name = losersKind === "toilet" ? "toilet bowl" : "consolation bracket";
    notes.push(`We could not read the ${name} from Sleeper, so those places are shown as a range.`);
  }

  let nextOpen = 0;
  const outsideRows = new Map(
    outside.map((team) => {
      const places = losers ? [open[nextOpen++]] : open;
      return [team.id, row(team, places, BY_RECORD)] as const;
    }),
  );
  const rows = inRecordOrder.map((team) => {
    const top = ranges.winners!.get(team.id);
    if (top) {
      return row(team, top, decidedWords(team.id, winnersGames, "winners", top[0], n));
    }
    const low = losers?.get(team.id);
    if (low) {
      return row(team, low, decidedWords(team.id, losersGames!, losersKind, low[0], n));
    }
    return outsideRows.get(team.id)!;
  });
  // Stable, so equal ranges stay in record order.
  rows.sort((a, b) => a.best - b.best || a.worst - b.worst);

  if (rows.every((r) => r.locked)) return { state: "final", notes, rows };
  const unplayed = [...winnersGames, ...(losers ? losersGames! : [])].filter(
    (g) => g.w === null || g.l === null,
  ).length;
  if (!complete) {
    const gamesLeft = !losers && n - w >= 2 ? null : unplayed;
    return { state: "in_progress", notes, rows, gamesLeft };
  }
  const missing = unplayed > 0;
  if (missing) notes.unshift("Sleeper has no result for some playoff games.");
  return { state: "unrecorded", notes, rows };
}
