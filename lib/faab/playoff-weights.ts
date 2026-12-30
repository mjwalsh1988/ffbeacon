/**
 * What the weeks of a fantasy playoff are worth to a bid, once the playoffs
 * have started. Pure.
 *
 * The round the team is in counts in full, the next round at half and every
 * later round at a quarter, because it may not get that far. Both weeks of a
 * two-week round count the same. A team with a first round bye starts counting
 * at its next game. Whether a team is alive comes from the stored Sleeper
 * bracket. Sleeper posts a round's winners a day or two after it ends, so a
 * finished round with no winners is read off the stored matchup scores. What
 * cannot be worked out is "unknown", never a guess.
 */

import { PLAYOFF_ROUND_TYPE, playoffRoundLength } from "@/lib/playoff-round-type";
import { playoffStates, type PlayoffTeamInput } from "@/lib/power-pulse/playoffs";
import { nextPowerOfTwo } from "@/lib/power-pulse/simulate";
import type { SleeperBracketMatch } from "@/lib/sleeper";
import { teamWords } from "./team-words";

const NEXT_ROUND_WEIGHT = 0.5;
const LATER_ROUND_WEIGHT = 0.25;

export type PlayoffSituation =
  /** round is 0 for the first; bye only ever happens there. */
  | { kind: "alive"; round: number; rounds: number; bye: boolean }
  | { kind: "eliminated" }
  | { kind: "over" }
  /** The league has no playoffs set in Sleeper. */
  | { kind: "none" }
  /** "bracket": none we can read. "results": we have no winner for a finished round. */
  | { kind: "unknown"; reason: "bracket" | "results" };

/** Final weekly scores by roster, as loadCompletedResults returns them. */
export type PlayoffScores = ReadonlyMap<number, ReadonlyArray<{ week: number; points: number }>>;

export type PlayoffShape = {
  playoffTeams: number;
  playoffWeekStart: number;
  playoffRoundType?: number;
  divisions?: number;
  /** False when Sleeper has no playoff start week for the league. */
  hasPlayoffs?: boolean;
  winnersBracket?: readonly SleeperBracketMatch[] | null;
};

function roundCount(league: PlayoffShape): number {
  return Math.round(Math.log2(nextPowerOfTwo(Math.max(2, Math.floor(league.playoffTeams)))));
}

/** The weeks of each round, in order. */
function roundWeeks(league: PlayoffShape): number[][] {
  const rounds = roundCount(league);
  let next = league.playoffWeekStart;
  return Array.from({ length: rounds }, (_, i) => {
    const length = playoffRoundLength(
      league.playoffRoundType ?? PLAYOFF_ROUND_TYPE.oneWeekRounds,
      i === rounds - 1,
    );
    const weeks = Array.from({ length }, (__, w) => next + w);
    next += length;
    return weeks;
  });
}

/** The 0-based round a week falls in. Equal to the round count once all are played. */
export function roundOfWeek(league: PlayoffShape, week: number): number {
  const found = roundWeeks(league).findIndex((weeks) => week <= weeks[weeks.length - 1]);
  return found === -1 ? roundCount(league) : found;
}

/** A title path game: no placing below first, and nobody in it arrives as a loser. */
function isTitleGame(match: SleeperBracketMatch): boolean {
  if (match.p !== undefined && match.p !== null && match.p !== 1) return false;
  return match.t1_from?.l === undefined && match.t2_from?.l === undefined;
}

/** A roster's total over a round, or null when any week of it has no final score. */
function roundScore(scores: PlayoffScores, rosterId: number, weeks: readonly number[]): number | null {
  let total = 0;
  for (const week of weeks) {
    const row = scores.get(rosterId)?.find((r) => r.week === week);
    if (!row) return null;
    total += row.points;
  }
  return total;
}

/**
 * The bracket with the winners of finished rounds filled in from the scores,
 * and the teams they send on. A tie or a week with no final score stays open.
 */
function settleBracket(
  league: PlayoffShape,
  bracket: readonly SleeperBracketMatch[],
  finished: number,
  scores: PlayoffScores,
): SleeperBracketMatch[] {
  const out = bracket.map((m) => ({ ...m }));
  const weeks = roundWeeks(league);
  const sent = (from: { w?: number; l?: number } | null | undefined): number | null => {
    if (!from) return null;
    const source = out.find((m) => m.m === (from.w ?? from.l));
    return (from.w !== undefined ? source?.w : source?.l) ?? null;
  };
  for (let r = 1; r <= finished + 1; r += 1) {
    for (const match of out.filter((m) => m.r === r)) {
      match.t1 ??= sent(match.t1_from);
      match.t2 ??= sent(match.t2_from);
      if (r > finished || match.w !== null || !isTitleGame(match)) continue;
      if (match.t1 === null || match.t2 === null) continue;
      const one = roundScore(scores, match.t1, weeks[r - 1]);
      const two = roundScore(scores, match.t2, weeks[r - 1]);
      if (one === null || two === null || one === two) continue;
      match.w = one > two ? match.t1 : match.t2;
      match.l = one > two ? match.t2 : match.t1;
    }
  }
  return out;
}

export function playoffSituation(
  league: PlayoffShape,
  teams: readonly PlayoffTeamInput[],
  rosterId: number,
  currentWeek: number,
  scores?: PlayoffScores,
): PlayoffSituation {
  if (league.hasPlayoffs === false) return { kind: "none" };
  const rounds = roundCount(league);
  const round = roundOfWeek(league, currentWeek);
  if (round >= rounds) return { kind: "over" };

  const stored = league.winnersBracket ?? [];
  if (stored.length === 0 || Math.max(...stored.map((m) => m.r)) !== rounds) {
    return { kind: "unknown", reason: "bracket" };
  }
  const bracket = scores ? settleBracket(league, stored, round, scores) : stored;
  const { states, facts } = playoffStates(teams, { ...league, winnersBracket: bracket }, true);
  if (facts.championRosterId !== null) return { kind: "over" };

  const opening = bracket.filter((m) => m.r === 1 && isTitleGame(m));
  const openingSet = opening.length > 0 && opening.every((m) => m.t1 !== null && m.t2 !== null);
  if (!openingSet) return { kind: "unknown", reason: "bracket" };

  // Out is certain even while other games wait for a result.
  const status = states.get(rosterId)?.status;
  if (status === "eliminated" || status === "missed") return { kind: "eliminated" };
  if (status !== "alive") return { kind: "unknown", reason: "bracket" };
  // Alive is certain only when no finished title game that could be this team's is open.
  const open = bracket.some(
    (m) =>
      m.r <= round &&
      isTitleGame(m) &&
      m.w === null &&
      [m.t1, m.t2].some((side) => side === rosterId || side === null),
  );
  if (open) return { kind: "unknown", reason: "results" };
  const bye = round === 0 && !opening.some((m) => m.t1 === rosterId || m.t2 === rosterId);
  return { kind: "alive", round, rounds, bye };
}

/**
 * The other teams whose season is certainly over, by the same test as the
 * reader's own team. A team we cannot place is never in `out`, and `unsure`
 * says there is one. `needsScores` is true when a finished round has no winner
 * yet, so the caller can read the stored scores and ask again.
 */
export function eliminatedRivalIds(
  league: PlayoffShape,
  teams: readonly PlayoffTeamInput[],
  myRosterId: number,
  currentWeek: number,
  scores?: PlayoffScores,
): { out: Set<number>; needsScores: boolean; unsure: boolean } {
  const out = new Set<number>();
  let needsScores = false;
  let unsure = false;
  for (const team of teams) {
    if (team.sleeperRosterId === myRosterId) continue;
    const situation = playoffSituation(league, teams, team.sleeperRosterId, currentWeek, scores);
    if (situation.kind === "eliminated") out.add(team.sleeperRosterId);
    if (situation.kind === "unknown") {
      unsure = true;
      if (situation.reason === "results") needsScores = true;
    }
  }
  return { out, needsScores, unsure };
}

/** The weight of each week from the current one on, for a team still playing. */
export function playoffWeekWeights(
  league: PlayoffShape,
  situation: Extract<PlayoffSituation, { kind: "alive" }>,
  weeks: readonly number[],
): Map<number, number> {
  const first = situation.round + (situation.bye ? 1 : 0);
  return new Map(
    weeks.map((week) => {
      const ahead = roundOfWeek(league, week) - first;
      const weight =
        ahead < 0 ? 0 : ahead === 0 ? 1 : ahead === 1 ? NEXT_ROUND_WEIGHT : LATER_ROUND_WEIGHT;
      return [week, weight];
    }),
  );
}

/** The sentence at the top of a bid priced in the fantasy playoffs. */
export function playoffNote({
  situation,
  ownTeam,
  currentWeek,
  keeper,
  hasDynastyValue,
  cannotBid = false,
  rivalsOut = 0,
}: {
  situation: PlayoffSituation;
  ownTeam: boolean | undefined;
  currentWeek: number;
  /** Dynasty or keeper league. */
  keeper: boolean;
  hasDynastyValue: boolean;
  /** The league minimum is more than the money left, so no bid is suggested. */
  cannotBid?: boolean;
  /** Knocked-out teams the price leaves out. */
  rivalsOut?: number;
}): string | null {
  const whose = ownTeam === false ? "This team" : "Your team";
  const counted = `${teamWords(ownTeam).your} lineup for week ${currentWeek}`;
  const valued = hasDynastyValue ? `his dynasty value and ${counted}` : `${counted} only`;

  // Without a bid, only "the season is over for this team" still says something.
  if (cannotBid && situation.kind !== "eliminated" && situation.kind !== "over") return null;

  if (situation.kind === "none") {
    return `This league has no playoffs set in Sleeper. This bid counts ${valued}.`;
  }
  if (situation.kind === "unknown") {
    const why =
      situation.reason === "results"
        ? "We do not have the results of the last playoff round yet"
        : "We could not read this league's playoff bracket";
    // The price leaves teams out, so "not priced for the playoffs" would be false.
    if (rivalsOut > 0) return `${why}. This bid counts ${valued}.`;
    return `${why}, so this bid is not priced for the playoffs. It counts ${valued}.`;
  }
  if (situation.kind === "alive") {
    const last = (situation.bye ? situation.round + 1 : situation.round) === situation.rounds - 1;
    if (situation.bye) {
      return `${whose} has a playoff bye, so this week does not count. The bid starts with the next game${
        last ? "." : " and gives the rounds after it less weight."
      }`;
    }
    return last
      ? `${whose} is in the last playoff round. This bid counts the weeks left in it.`
      : `${whose} is still in the playoffs. This bid counts the current round in full and gives later rounds less weight, because they may not be reached.`;
  }
  const lead =
    situation.kind === "over" ? "This league's playoffs are over" : `${whose} is out of the playoffs`;
  const advice = cannotBid ? "" : " Bid the league minimum if you still want him.";
  if (keeper) {
    if (!hasDynastyValue) return `${lead} and we have no dynasty value for him.${advice}`;
    return cannotBid ? `${lead}.` : `${lead}. This bid counts his dynasty value only.`;
  }
  const win = ownTeam === false ? "win it the title" : "win you the title";
  return `${lead}, so this claim cannot ${win}.${advice}`;
}
