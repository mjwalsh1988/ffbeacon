/**
 * One chopped (guillotine) week, framed around the cut line.
 *
 * A chopped league has no opponent: the lowest score in the whole league goes
 * out, whoever it was drawn against. So the week is four figures, not a
 * scoreline: your score, the score to beat among everyone else still alive, the
 * margin between them, and your chance of staying above it.
 *
 * Some leagues chop two a week. The score to beat is then the second lowest
 * among the others: a team is safe once that many others are below it.
 *
 * A settled week can disagree with the scores (a commissioner catching up on
 * missed weeks, or another rule). Then there is no score to beat or margin,
 * only the teams that went out.
 *
 * The chance is the same simulation lib/chopped/survival.ts plays for a whole
 * season, run for this one week, with each team's points already scored banked
 * and only what its starters still project left to draw. A settled week is not
 * simulated: the team either went out that week or it did not. Pure.
 */

import { simulateSurvival, type SurvivalTeam } from "./survival";

export type CutLineTeam = {
  rosterId: number;
  teamName: string;
  /** Points on the board this week: final, or so far. */
  score: number | null;
  /** Expected final total for the week: banked plus what is still to come. */
  expected: number | null;
  /** Spread of what is still to come. */
  sigma: number;
  /** Season points so far, which breaks a tie at the bottom. */
  seasonPoints: number;
  /** The week this roster was chopped, or null while alive. */
  eliminatedWeek: number | null;
};

export type CutLineWeek = {
  score: number | null;
  /** The score to beat: the lowest among the others, or the Nth lowest when N go out. */
  lowestOther: number | null;
  lowestTeamName: string | null;
  /** How many teams go out this week. */
  chopCount: number;
  /**
   * Set on a settled week whose record does not match the lowest scores: the
   * teams that went out (empty when none is recorded). Null otherwise.
   */
  wentOut: string[] | null;
  margin: number | null;
  survivalChance: number | null;
  aliveCount: number;
  alreadyOut: boolean;
};

/** Enough runs for a percent that holds still between renders. */
const RUNS = 4000;
const SEED = 20260913;

export function buildCutLineWeek(input: {
  rosterId: number;
  week: number;
  isFinal: boolean;
  teams: CutLineTeam[];
  /** Rosters the league chops per week (chopsPerWeek). 1 when omitted. */
  choppedPerWeek?: number;
}): CutLineWeek {
  const { rosterId, week, isFinal } = input;
  // Alive going into this week: never chopped, or chopped this week or later.
  const alive = input.teams.filter((t) => t.eliminatedWeek === null || t.eliminatedWeek >= week);
  const me = input.teams.find((t) => t.rosterId === rosterId) ?? null;
  const alreadyOut = me !== null && me.eliminatedWeek !== null && me.eliminatedWeek < week;
  const others = alive.filter((t) => t.rosterId !== rosterId && t.score !== null);

  // A settled week reports what the league really did; an open one uses the
  // league's usual count. A chop never takes the last survivor.
  const out = isFinal ? alive.filter((t) => t.eliminatedWeek === week) : [];
  const recorded = out.length;
  const chopCount = Math.max(1, Math.min(recorded || (input.choppedPerWeek ?? 1), alive.length - 1));
  const ranked = [...others].sort((a, b) => (a.score as number) - (b.score as number));
  const lowest: CutLineTeam | null = ranked[Math.min(chopCount, ranked.length) - 1] ?? null;

  const anyScored = alive.some((t) => t.score !== null && t.score !== 0);
  const score = me && (anyScored || isFinal) ? me.score : null;
  const lowestOther = lowest && (anyScored || isFinal) ? lowest.score : null;
  const margin = score !== null && lowestOther !== null ? Math.round((score - lowestOther) * 100) / 100 : null;

  // Do the recorded teams hold the lowest scores? With none recorded, the only
  // contradiction is a team shown as surviving from below the line.
  const highestOut = Math.max(...out.map((t) => t.score ?? -Infinity));
  const mismatch =
    isFinal &&
    !alreadyOut &&
    (recorded > 0
      ? alive.some((t) => t.eliminatedWeek !== week && t.score !== null && t.score < highestOut)
      : margin !== null && margin < 0);

  let survivalChance: number | null = null;
  if (alreadyOut || !me || (isFinal && recorded === 0)) {
    // With no cut on record for a settled week, nobody is known to have survived.
    survivalChance = null;
  } else if (isFinal) {
    survivalChance = me.eliminatedWeek === week ? 0 : 1;
  } else {
    const field: SurvivalTeam[] = alive
      .filter((t) => t.expected !== null)
      .map((t) => ({
        rosterId: t.rosterId,
        seasonPoints: t.seasonPoints,
        weeks: new Map([[week, { mean: t.expected as number, sigma: t.sigma }]]),
      }));
    if (field.length > 1 && field.some((t) => t.rosterId === rosterId)) {
      const result = simulateSurvival(field, [week], {
        runs: RUNS,
        seed: SEED,
        choppedPerWeek: chopCount,
      });
      const mine = result.get(rosterId);
      survivalChance = mine ? 1 - mine.pChoppedThisWeek : null;
    }
  }

  return {
    score,
    lowestOther: mismatch ? null : lowestOther,
    lowestTeamName: !mismatch && lowestOther !== null ? (lowest?.teamName ?? null) : null,
    chopCount,
    wentOut: mismatch ? out.map((t) => t.teamName) : null,
    margin: mismatch ? null : margin,
    survivalChance,
    aliveCount: alive.length,
    alreadyOut,
  };
}
