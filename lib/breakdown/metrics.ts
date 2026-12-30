/**
 * The single registry of everything the Beacon Breakdown compares.
 *
 * This file exists to fix one specific dishonesty. The headline verdict used to
 * be `valueA / (valueA + valueB)` while the table underneath computed eleven
 * separate comparisons, which meant the table could favor one player seven rows
 * to four while the meter above it pointed the other way. The table looked like
 * the evidence for a verdict it had played no part in producing.
 *
 * Now there is one list. Every entry knows how to display itself, how to score
 * itself as player A's share of the pair, and how much it counts under each
 * lens. The table renders the list, and the meter is the weighted average of the
 * same list. They cannot disagree, because they are the same numbers.
 *
 * Weights are raw and are renormalized at scoring time over the metrics that
 * actually resolved (see edge.ts). A metric we cannot measure drops out and the
 * survivors share its weight, rather than the missing value being treated as a
 * tie and quietly dragging the verdict toward the middle.
 *
 * `scored: false` marks the rows that are blends of other rows. Dynasty Outlook
 * is a useful label to read, but its inputs (value, age) are already weighted
 * individually, so counting it again would double count them. Those rows render
 * in the table and are excluded from the composite.
 */

import {
  fmtChange,
  fmtPct,
  fmtPoints,
  fmtRank,
  fmtValue,
  dynastyPhrase,
  finishText,
  healthScore,
  matchupPhrase,
  productionScore,
  redraftPhrase,
  riskPhrase,
  roleWeight,
  safetyScore,
  schedulePhrase,
  shareHigh,
  shareLow,
  shareSigned,
  upsidePhrase,
  upsideScore,
  youthScore,
} from "./scoring";
import type { BreakdownExtras, BreakdownPlayer, LensId } from "./types";
import { notPlayingWords } from "@/lib/injury-reserve";
import { designationWords, pendingCondition } from "@/lib/start-sit/week-status";

/** What a league connection contributes to a single player's comparison. */
export type LeagueImpact = {
  /** Points per week the reader's optimal lineup gains, after any cut. */
  netPointsPerWeek: number;
  /** Points he adds in the weeks he actually starts. */
  pointsPerStartedWeek: number;
  weeksStarting: number;
  weeksConsidered: number;
  isBenchOnly: boolean;
  /** Who the reader would cut to make room, when the roster is full. */
  dropName: string | null;
  dropCostPerWeek: number | null;
  /** Playoff odds with and without him, when we have a stored schedule. */
  playoffOddsBefore: number | null;
  playoffOddsAfter: number | null;
  titleOddsBefore: number | null;
  titleOddsAfter: number | null;
  expectedWinsAdded: number | null;
  /** True when this player is already on the reader's roster. */
  onYourRoster: boolean;
  /** The team that rosters him in this league, when someone does. */
  rosteredBy: string | null;
  weeks: {
    week: number;
    startsForYou: boolean;
    pointsAdded: number;
    /** That week's game has kicked off, so the player can add nothing to it. */
    gameStarted?: true;
  }[];
};

/** Everything one side of the comparison can be scored against. */
export type MetricSide = {
  player: BreakdownPlayer;
  extras: BreakdownExtras;
  league: LeagueImpact | null;
};

export type MetricGroup = "Market" | "Production" | "Outlook" | "Reliability" | "Your league";

export type Metric = {
  key: string;
  label: string;
  help: string;
  group: MetricGroup;
  /** False for blended rows that would double count their own inputs. */
  scored: boolean;
  /** Near-even guard for the row's Edge badge. */
  guard: number;
  /** True when the number renders with the FF Beacon value mark. */
  isBeaconValue?: boolean;
  /**
   * `lens` matters to display, note, scalar and share only on the rows about
   * this week: see unconfirmed(), heldNextGame() and nextGameShare().
   */
  display: (side: MetricSide, lens?: LensId) => string;
  note?: (side: MetricSide, lens?: LensId) => string | undefined;
  /** A short description of a mark hung on the figure, or undefined for none. */
  mark?: (side: MetricSide) => string | undefined;
  share: (a: MetricSide, b: MetricSide, lens?: LensId) => number | null;
  /**
   * True when the whole comparison leaves this row out, not only the pairs that
   * hold the player who caused it. share() already answers null for those.
   */
  leftOut?: (sides: MetricSide[], lens: LensId) => boolean;
  /**
   * Per-side value where higher is better, on the same footing share() already
   * compares (negated where lower is better). Null exactly where share() would
   * treat this side's value as missing. Undefined on the blended, unscored rows,
   * which have no single value of their own to rank. computeGroupEdge (edge.ts)
   * uses this to rank N sides without a pairwise share() call.
   */
  scalar?: (side: MetricSide, lens?: LensId) => number | null;
  /** Raw weight per lens. Renormalized over the metrics that resolve. */
  weights: Record<LensId, number>;
};

const NO_WEIGHT: Record<LensId, number> = { dynasty: 0, "win-now": 0, "this-week": 0 };

/** Read a nested projection field without repeating the null checks. */
function proj(side: MetricSide) {
  return side.extras.projection;
}

function rel(side: MetricSide) {
  return side.extras.reliability;
}

/**
 * Reliability numbers are only shown once enough games have been graded. Four
 * weeks of data produces a beat rate that looks authoritative and is noise.
 */
const MIN_GRADED_WEEKS = 4;

function gradedRel(side: MetricSide) {
  const r = rel(side);
  if (!r || r.weeksPlayed < MIN_GRADED_WEEKS) return null;
  return r;
}

/**
 * His if-active figures, while his status for this week is not confirmed and
 * the reader is asking about this week. Undefined in every other lens.
 *
 * An unconfirmed designation says nothing yet about whether he plays, and the
 * depth chart slot it pushed him down to is the same fact again. So Health and
 * Opportunity are left out of the This week composite for everyone compared,
 * and the projection rows count what he is projected for if active.
 */
export function unconfirmed(side: MetricSide, lens: LensId | undefined) {
  return lens === "this-week" ? proj(side)?.ifActive : undefined;
}

const anyUnconfirmed = (sides: MetricSide[], lens: LensId | undefined) =>
  sides.some((s) => unconfirmed(s, lens) !== undefined);

/** His next game, as this lens counts it. */
function nextGame(side: MetricSide, lens: LensId | undefined) {
  return unconfirmed(side, lens)?.nextWeek ?? proj(side)?.nextWeek ?? null;
}

/** His points per remaining game, as this lens counts them. */
function perGamePoints(side: MetricSide, lens: LensId | undefined) {
  return unconfirmed(side, lens)?.perGame ?? proj(side)?.perGame ?? null;
}

const NOT_CONFIRMED = "Status not confirmed";

/** The condition a This week comparison rests on, or null. */
export function unconfirmedCondition(sides: MetricSide[], lens: LensId): string | null {
  const week = sides.map((s) => unconfirmed(s, lens)?.nextWeek.week).find((w) => w !== undefined);
  if (week === undefined) return null;
  return pendingCondition(
    sides.map((s) => ({
      name: s.player.name,
      injuryStatus: s.player.injuryStatus,
      pending: unconfirmed(s, lens) !== undefined,
    })),
    week,
  );
}

/**
 * The Next Game figure outside This week for a player whose status is not
 * confirmed. The model's discounted figure would read as a claim that he scores
 * nothing, so the row says what is known and is not scored for anyone.
 */
const heldNextGame = (side: MetricSide, lens: LensId | undefined) =>
  lens === "this-week" ? undefined : proj(side)?.ifActive?.nextWeek;

/** What the next game rows say for a player with no game left this week, else null. */
function idleText(side: MetricSide): string | null {
  const idle = proj(side)?.idleThisWeek;
  if (!idle) return null;
  if (idle === "started") return "Game already started";
  return idle === "bye" ? "On bye" : "No game projected this week";
}

/**
 * The share of a next game row. When one player plays this week and the other
 * does not, their two games are a week apart: in the This week lens the one not
 * playing takes nothing, and in the other lenses the row is not counted.
 */
function nextGameShare(
  a: MetricSide,
  b: MetricSide,
  lens: LensId | undefined,
  compare: () => number | null,
): number | null {
  const aIdle = idleText(a) !== null;
  const bIdle = idleText(b) !== null;
  if (!aIdle && !bIdle) return compare();
  if (lens !== "this-week" || (aIdle && bIdle)) return null;
  // The other side needs a game of his own for there to be a winner.
  if (!proj(aIdle ? b : a)?.nextWeek) return null;
  return aIdle ? 0 : 1;
}

/**
 * The role to score. Null for a player who is not playing, and Health already
 * counts his absence. It usually moves him down the chart, and we cannot tell a
 * displaced slot from a real one. Some still hold the Starter slot; their cell
 * shows the status and no role, so none is scored for them either.
 */
const scoredRole = (side: MetricSide) =>
  notPlayingWords(side.player.injuryStatus) ? null : side.player.depthRole;

export const METRICS: Metric[] = [
  /* ---------------------------------------------------------------- */
  /* Market                                                            */
  /* ---------------------------------------------------------------- */
  {
    key: "value",
    label: "Market value",
    help: "What the market says he is worth in this format.",
    group: "Market",
    scored: true,
    guard: 0.02,
    isBeaconValue: true,
    display: (s) => fmtValue(s.player.value),
    share: (a, b) => shareHigh(a.player.value, b.player.value),
    scalar: (s) => s.player.value,
    weights: { dynasty: 0.32, "win-now": 0.08, "this-week": 0 },
  },
  {
    key: "overall-rank",
    label: "Overall Rank",
    help: "Where each player sits among every player at every position.",
    group: "Market",
    scored: true,
    guard: 0,
    display: (s) => fmtRank(s.player.overallRank),
    note: (s) =>
      s.player.rankChange30d != null && s.player.rankChange30d !== 0
        ? `${s.player.rankChange30d > 0 ? "Up" : "Down"} ${Math.abs(s.player.rankChange30d)} in 30 days`
        : undefined,
    share: (a, b) => shareLow(a.player.overallRank, b.player.overallRank),
    scalar: (s) => (s.player.overallRank != null ? -s.player.overallRank : null),
    weights: { dynasty: 0.1, "win-now": 0.14, "this-week": 0 },
  },
  {
    key: "position-rank",
    label: "Positional Rank",
    help: "Rank within their own position group.",
    group: "Market",
    scored: true,
    guard: 0,
    display: (s) =>
      s.player.positionRank != null
        ? `${s.player.position.toUpperCase()}${s.player.positionRank}`
        : "-",
    note: (s) => (s.player.tier != null ? `Tier ${s.player.tier}` : undefined),
    share: (a, b) => shareLow(a.player.positionRank, b.player.positionRank),
    scalar: (s) => (s.player.positionRank != null ? -s.player.positionRank : null),
    weights: { dynasty: 0.08, "win-now": 0.06, "this-week": 0 },
  },
  {
    key: "trend",
    label: "30-Day Trend",
    help: "How each player's value has moved over the last month.",
    group: "Market",
    scored: true,
    guard: 0.01,
    display: (s) => fmtChange(s.player.change30dPct, s.player.change30d),
    note: (s) =>
      s.player.high30d != null && s.player.low30d != null
        ? `Range ${s.player.low30d.toLocaleString()} to ${s.player.high30d.toLocaleString()}`
        : undefined,
    share: (a, b) => shareSigned(a.player.change30dPct, b.player.change30dPct),
    scalar: (s) => s.player.change30dPct,
    weights: { dynasty: 0.08, "win-now": 0.02, "this-week": 0 },
  },

  /* ---------------------------------------------------------------- */
  /* Production                                                        */
  /* ---------------------------------------------------------------- */
  {
    key: "production",
    label: "Recent Production",
    help: "Latest season's finish within their position by fantasy points. A season still being played counts the games so far.",
    group: "Production",
    scored: true,
    guard: 0,
    display: (s) => finishText(s.player),
    mark: (s) =>
      s.player.latestFinishInProgress && s.player.latestFinish
        ? `The ${s.player.latestFinish.season} season is still being played. This finish counts the games so far.`
        : undefined,
    note: (s) => {
      const prior = s.player.recentFinishes.slice(1, 3);
      if (prior.length === 0) return undefined;
      const pos = s.player.position.toUpperCase();
      return `Before that: ${prior.map((f) => `${pos}${f.finish}`).join(", ")}`;
    },
    share: (a, b) =>
      shareLow(a.player.latestFinish?.finish ?? null, b.player.latestFinish?.finish ?? null),
    scalar: (s) => {
      const finish = s.player.latestFinish?.finish ?? null;
      return finish != null ? -finish : null;
    },
    weights: { dynasty: 0.06, "win-now": 0.1, "this-week": 0 },
  },
  {
    key: "opportunity",
    label: "Opportunity",
    help: "Role on their team's depth chart, a proxy for expected volume.",
    group: "Production",
    scored: true,
    guard: 0.05,
    // A player who is not playing has been moved down the chart, so the role
    // his slot gives is not shown. His status is.
    display: (s, lens) =>
      unconfirmed(s, lens)
        ? NOT_CONFIRMED
        : s.player.depthRole
          ? (notPlayingWords(s.player.injuryStatus) ?? s.player.depthRole)
          : "-",
    note: (s, lens) => {
      const slot =
        s.player.depthOrder != null && notPlayingWords(s.player.injuryStatus) === null
          ? `Depth chart slot ${s.player.depthOrder}`
          : null;
      const listed = unconfirmed(s, lens) ? designationWords(s.player.injuryStatus) : null;
      return [listed, slot].filter(Boolean).join(". ") || undefined;
    },
    leftOut: anyUnconfirmed,
    share: (a, b, lens) =>
      anyUnconfirmed([a, b], lens)
        ? null
        : shareHigh(roleWeight(scoredRole(a)), roleWeight(scoredRole(b))),
    scalar: (s, lens) => (unconfirmed(s, lens) ? null : roleWeight(scoredRole(s))),
    weights: { dynasty: 0.03, "win-now": 0.08, "this-week": 0.12 },
  },
  {
    key: "health",
    label: "Health",
    help: "Current injury designation, which decides whether he can help you at all.",
    group: "Production",
    scored: true,
    guard: 0.02,
    display: (s, lens) =>
      unconfirmed(s, lens) ? NOT_CONFIRMED : (s.player.injuryStatus ?? "Healthy"),
    note: (s, lens) =>
      unconfirmed(s, lens) ? (designationWords(s.player.injuryStatus) ?? undefined) : undefined,
    leftOut: anyUnconfirmed,
    // Two healthy players can only ever score 0.5 here, so the row would consume
    // weight it cannot use and dilute every metric that actually differentiates
    // them. It resolves only once at least one side carries a designation.
    share: (a, b, lens) => {
      if (anyUnconfirmed([a, b], lens)) return null;
      if (a.player.injuryStatus == null && b.player.injuryStatus == null) return null;
      return shareHigh(healthScore(a.player.injuryStatus), healthScore(b.player.injuryStatus));
    },
    // healthScore always returns a number (a null status reads as fully healthy),
    // so only an unconfirmed status reads as missing on its own; share() only skips the whole
    // metric when both sides are the same non-designation, which two equal
    // scalars already reproduce.
    scalar: (s, lens) => (unconfirmed(s, lens) ? null : healthScore(s.player.injuryStatus)),
    weights: { dynasty: 0.01, "win-now": 0.04, "this-week": 0.1 },
  },

  /* ---------------------------------------------------------------- */
  /* Outlook (forward-looking, from the Power Pulse projection model)   */
  /* ---------------------------------------------------------------- */
  {
    key: "ros-points",
    label: "Rest-of-Season Points",
    help: "Projected fantasy points across every remaining game, adjusted for matchups and reliability.",
    group: "Outlook",
    scored: true,
    guard: 0.02,
    display: (s) =>
      proj(s)?.weeks.length === 0 ? "No games left" : fmtPoints(proj(s)?.totalPoints ?? null),
    note: (s) => {
      const p = proj(s);
      return p?.weeks.length ? `${p.weeks.length} game${p.weeks.length === 1 ? "" : "s"} left` : undefined;
    },
    share: (a, b) => shareHigh(proj(a)?.totalPoints ?? null, proj(b)?.totalPoints ?? null),
    scalar: (s) => proj(s)?.totalPoints ?? null,
    weights: { dynasty: 0.04, "win-now": 0.24, "this-week": 0 },
  },
  {
    key: "per-game-points",
    label: "Projected Per Game",
    help: "Average projected points in each remaining game.",
    group: "Outlook",
    scored: true,
    guard: 0.02,
    display: (s, lens) => fmtPoints(perGamePoints(s, lens)),
    note: (s, lens) => {
      if (unconfirmed(s, lens)) return "If active";
      const p = proj(s);
      if (!p || p.weeks.length === 0) return undefined;
      return `Range ${fmtPoints(p.floorPoints / Math.max(1, p.weeks.length))} to ${fmtPoints(
        p.ceilingPoints / Math.max(1, p.weeks.length),
      )}`;
    },
    share: (a, b, lens) => shareHigh(perGamePoints(a, lens), perGamePoints(b, lens)),
    scalar: (s, lens) => perGamePoints(s, lens),
    weights: { dynasty: 0.02, "win-now": 0.1, "this-week": 0.04 },
  },
  {
    key: "next-week",
    label: "Next Game",
    help: "Projected points in the very next game we have a projection for.",
    group: "Outlook",
    scored: true,
    guard: 0.02,
    display: (s, lens) =>
      heldNextGame(s, lens)
        ? NOT_CONFIRMED
        : (idleText(s) ?? fmtPoints(nextGame(s, lens)?.points ?? null)),
    note: (s, lens) => {
      const held = heldNextGame(s, lens);
      const nw = held ?? nextGame(s, lens);
      if (!nw) return undefined;
      const game = nw.opponent ? `Week ${nw.week} vs ${nw.opponent}` : `Week ${nw.week}`;
      if (held) return `${game}, ${fmtPoints(nw.points)} points if active`;
      if (idleText(s)) return `Next game: ${game}, ${fmtPoints(nw.points)} points`;
      return unconfirmed(s, lens) ? `${game}, if active` : game;
    },
    leftOut: (sides, lens) => sides.some((s) => heldNextGame(s, lens) !== undefined),
    share: (a, b, lens) =>
      heldNextGame(a, lens) || heldNextGame(b, lens)
        ? null
        : nextGameShare(a, b, lens, () =>
            shareHigh(nextGame(a, lens)?.points ?? null, nextGame(b, lens)?.points ?? null),
          ),
    scalar: (s, lens) =>
      heldNextGame(s, lens) ? null : idleText(s) ? 0 : (nextGame(s, lens)?.points ?? null),
    weights: { dynasty: 0, "win-now": 0.02, "this-week": 0.34 },
  },
  {
    key: "matchup",
    label: "Next Matchup",
    help: "How generous the next opponent has been to this position, from our own defensive splits.",
    group: "Outlook",
    scored: true,
    guard: 0.01,
    display: (s) => {
      const nw = proj(s)?.nextWeek;
      return idleText(s) ?? (nw ? matchupPhrase(nw.opponentMultiplier) : "-");
    },
    note: (s) => {
      const nw = proj(s)?.nextWeek;
      if (!nw?.opponent) return undefined;
      return idleText(s)
        ? `Next game: Week ${nw.week} vs ${nw.opponent}`
        : `vs ${nw.opponent}, ${nw.opponentMultiplier.toFixed(2)}x`;
    },
    share: (a, b, lens) =>
      nextGameShare(a, b, lens, () =>
        shareHigh(
          proj(a)?.nextWeek?.opponentMultiplier ?? null,
          proj(b)?.nextWeek?.opponentMultiplier ?? null,
        ),
      ),
    scalar: (s) => (idleText(s) ? 0 : (proj(s)?.nextWeek?.opponentMultiplier ?? null)),
    weights: { dynasty: 0, "win-now": 0.02, "this-week": 0.16 },
  },
  {
    key: "schedule",
    label: "Remaining Schedule",
    help: "Average matchup difficulty across every game left, from our own defensive splits.",
    group: "Outlook",
    scored: true,
    guard: 0.01,
    display: (s) => schedulePhrase(proj(s)?.scheduleMultiplier ?? null),
    note: (s) => {
      const m = proj(s)?.scheduleMultiplier;
      return m != null ? `${m.toFixed(2)}x average` : undefined;
    },
    share: (a, b) =>
      shareHigh(proj(a)?.scheduleMultiplier ?? null, proj(b)?.scheduleMultiplier ?? null),
    scalar: (s) => proj(s)?.scheduleMultiplier ?? null,
    weights: { dynasty: 0, "win-now": 0.06, "this-week": 0 },
  },

  /* ---------------------------------------------------------------- */
  /* Reliability (measured against their own projections)               */
  /* ---------------------------------------------------------------- */
  {
    key: "beat-rate",
    label: "Beat Rate",
    help: "How often he meets or beats his own weekly projection. Finished weeks he was projected for and sat out count against him. Weeks not yet played do not count.",
    group: "Reliability",
    scored: true,
    guard: 0.02,
    display: (s) => fmtPct(gradedRel(s)?.beatRate ?? null),
    note: (s) => {
      const r = gradedRel(s);
      return r ? `${r.weeksPlayed} graded game${r.weeksPlayed === 1 ? "" : "s"}` : undefined;
    },
    share: (a, b) => shareHigh(gradedRel(a)?.beatRate ?? null, gradedRel(b)?.beatRate ?? null),
    scalar: (s) => gradedRel(s)?.beatRate ?? null,
    weights: { dynasty: 0.02, "win-now": 0.1, "this-week": 0.14 },
  },
  {
    key: "availability",
    label: "Share of weeks played",
    help: "Of the finished weeks he was projected for, or ruled out of from the 2026 season on, the share he played. Recent weeks count for more. Weeks not yet played do not count.",
    group: "Reliability",
    scored: true,
    guard: 0.02,
    display: (s) => fmtPct(gradedRel(s)?.availabilityRate ?? null),
    share: (a, b) =>
      shareHigh(gradedRel(a)?.availabilityRate ?? null, gradedRel(b)?.availabilityRate ?? null),
    scalar: (s) => gradedRel(s)?.availabilityRate ?? null,
    weights: { dynasty: 0.02, "win-now": 0.08, "this-week": 0 },
  },
  {
    key: "consistency",
    label: "Week-to-Week Consistency",
    help: "How much his weekly score bounces around his projection. Steadier is better for setting a lineup.",
    group: "Reliability",
    scored: true,
    guard: 0.02,
    display: (s) => riskPhrase(s.player, gradedRel(s)?.ratioStdev ?? null),
    note: (s) => {
      const r = gradedRel(s);
      return r?.ratioStdev != null ? `Spread ${r.ratioStdev.toFixed(2)}` : undefined;
    },
    share: (a, b) => shareLow(gradedRel(a)?.ratioStdev ?? null, gradedRel(b)?.ratioStdev ?? null),
    scalar: (s) => {
      const stdev = gradedRel(s)?.ratioStdev ?? null;
      return stdev != null ? -stdev : null;
    },
    weights: { dynasty: 0.02, "win-now": 0.06, "this-week": 0.1 },
  },

  /* ---------------------------------------------------------------- */
  /* Long-term profile                                                  */
  /* ---------------------------------------------------------------- */
  {
    key: "age",
    label: "Age & Long-Term Appeal",
    help: "Younger players hold value longer in dynasty formats.",
    group: "Outlook",
    scored: true,
    guard: 0.06,
    display: (s) =>
      s.player.ageDecimal != null ? `${s.player.ageDecimal.toFixed(1)} yrs` : "-",
    note: (s) =>
      s.player.yearsExperience != null
        ? `${s.player.yearsExperience === 0 ? "Rookie" : `Year ${s.player.yearsExperience + 1}`}`
        : undefined,
    share: (a, b) => shareHigh(youthScore(a.player.age), youthScore(b.player.age)),
    scalar: (s) => youthScore(s.player.age),
    weights: { dynasty: 0.18, "win-now": 0, "this-week": 0 },
  },
  {
    key: "risk",
    label: "Risk Level",
    help: "Lower-risk profiles combine a steady weekly score, a proven tier, and prime age.",
    group: "Reliability",
    scored: true,
    guard: 0.05,
    display: (s) => riskPhrase(s.player, gradedRel(s)?.ratioStdev ?? null),
    share: (a, b) =>
      shareHigh(
        safetyScore(a.player, gradedRel(a)?.ratioStdev ?? null),
        safetyScore(b.player, gradedRel(b)?.ratioStdev ?? null),
      ),
    scalar: (s) => safetyScore(s.player, gradedRel(s)?.ratioStdev ?? null),
    weights: { dynasty: 0.06, "win-now": 0.02, "this-week": 0 },
  },
  {
    key: "upside",
    label: "Upside",
    help: "Room to climb, blending recent momentum, youth, and tier.",
    group: "Outlook",
    scored: true,
    guard: 0.05,
    display: (s) => upsidePhrase(s.player),
    share: (a, b) => shareHigh(upsideScore(a.player), upsideScore(b.player)),
    scalar: (s) => upsideScore(s.player),
    weights: { dynasty: 0.12, "win-now": 0.02, "this-week": 0 },
  },

  /* ---------------------------------------------------------------- */
  /* Your league (only resolves when a league is connected)             */
  /* ---------------------------------------------------------------- */
  {
    key: "lineup-impact",
    label: "Points Added to Your Lineup",
    help: "What your optimal starting lineup gains each week by adding him, after cutting whoever you would cut.",
    group: "Your league",
    scored: true,
    guard: 0.02,
    display: (s) =>
      s.league ? `${s.league.netPointsPerWeek >= 0 ? "+" : ""}${s.league.netPointsPerWeek.toFixed(1)}/wk` : "-",
    note: (s) => {
      if (!s.league) return undefined;
      if (s.league.onYourRoster) return "Already on your roster";
      if (s.league.isBenchOnly) return "Never cracks your lineup";
      return `Starts ${s.league.weeksStarting} of ${s.league.weeksConsidered} weeks`;
    },
    // Lineup gains are small non-negative numbers, so a plain ratio would call
    // 0.4 against 0.2 a blowout. The shift compresses that into a sane share.
    share: (a, b) =>
      shareSigned(a.league?.netPointsPerWeek ?? null, b.league?.netPointsPerWeek ?? null, 6),
    scalar: (s) => s.league?.netPointsPerWeek ?? null,
    weights: { dynasty: 0.05, "win-now": 0.3, "this-week": 0.22 },
  },
  {
    key: "weeks-starting",
    label: "Weeks He Starts for You",
    help: "How many of your remaining weeks he would actually be in your starting lineup.",
    group: "Your league",
    scored: true,
    guard: 0.03,
    display: (s) =>
      s.league ? `${s.league.weeksStarting} of ${s.league.weeksConsidered}` : "-",
    share: (a, b) =>
      shareSigned(a.league?.weeksStarting ?? null, b.league?.weeksStarting ?? null, 2),
    scalar: (s) => s.league?.weeksStarting ?? null,
    weights: { dynasty: 0, "win-now": 0.1, "this-week": 0.1 },
  },
  {
    key: "playoff-odds",
    label: "Your Playoff Odds With Him",
    help: "Your simulated playoff chance after adding him, against your chance as you stand now.",
    group: "Your league",
    scored: true,
    guard: 0.01,
    display: (s) =>
      s.league?.playoffOddsAfter != null ? fmtPct(s.league.playoffOddsAfter, 1) : "-",
    note: (s) => {
      const l = s.league;
      if (!l || l.playoffOddsBefore == null || l.playoffOddsAfter == null) return undefined;
      const delta = (l.playoffOddsAfter - l.playoffOddsBefore) * 100;
      return `${delta >= 0 ? "+" : ""}${delta.toFixed(1)} points versus now`;
    },
    share: (a, b) =>
      shareSigned(
        a.league?.playoffOddsAfter != null && a.league?.playoffOddsBefore != null
          ? a.league.playoffOddsAfter - a.league.playoffOddsBefore
          : null,
        b.league?.playoffOddsAfter != null && b.league?.playoffOddsBefore != null
          ? b.league.playoffOddsAfter - b.league.playoffOddsBefore
          : null,
        0.25,
      ),
    scalar: (s) =>
      s.league?.playoffOddsAfter != null && s.league?.playoffOddsBefore != null
        ? s.league.playoffOddsAfter - s.league.playoffOddsBefore
        : null,
    weights: { dynasty: 0, "win-now": 0.12, "this-week": 0.04 },
  },

  /* ---------------------------------------------------------------- */
  /* Blended reads. Displayed, never scored (their inputs already are). */
  /* ---------------------------------------------------------------- */
  {
    key: "dynasty",
    label: "Dynasty Outlook",
    help: "A plain-language read blending market value with age. Shown for context; its inputs are already scored above, so it does not count twice.",
    group: "Outlook",
    scored: false,
    guard: 0.04,
    display: (s) => dynastyPhrase(s.player),
    note: (s) => (s.player.ageDecimal != null ? `Age ${s.player.ageDecimal.toFixed(1)}` : undefined),
    share: (a, b) => {
      const vShare = shareHigh(a.player.value, b.player.value);
      const yShare = shareHigh(youthScore(a.player.age), youthScore(b.player.age));
      if (vShare != null && yShare != null) return 0.6 * vShare + 0.4 * yShare;
      return vShare ?? yShare;
    },
    weights: NO_WEIGHT,
  },
  {
    key: "redraft",
    label: "Redraft Outlook",
    help: "A plain-language read blending rank with recent production. Shown for context; its inputs are already scored above.",
    group: "Outlook",
    scored: false,
    guard: 0.04,
    display: (s) => redraftPhrase(s.player),
    share: (a, b) => {
      const rShare = shareLow(a.player.overallRank, b.player.overallRank);
      const pShare = shareHigh(
        productionScore(a.player.latestFinish?.finish ?? null),
        productionScore(b.player.latestFinish?.finish ?? null),
      );
      if (rShare != null && pShare != null) return 0.6 * rShare + 0.4 * pShare;
      return rShare ?? pShare;
    },
    weights: NO_WEIGHT,
  },
];

/** Metric lookup by key, for the takeaway builders. */
export const METRIC_BY_KEY = new Map(METRICS.map((m) => [m.key, m]));
