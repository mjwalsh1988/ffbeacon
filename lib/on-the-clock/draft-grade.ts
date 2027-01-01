/**
 * Draft grades: a letter per team, and enough evidence that the letter is
 * arguable rather than mysterious.
 *
 * Six components, each scored 0 to 100 and each carrying one sentence naming the
 * number it came from:
 *
 *   market        value captured against the market price of the slots spent
 *   lineup        projected starting-lineup points per week (Draft Pulse)
 *   construction  did they actually fill the lineup this league requires
 *   reliability   how often their projected starters beat their projections
 *   future        dynasty only: young core plus the picks they still hold
 *   trades        FF Beacon value margin across the deals they made in-draft
 *
 * HOW THE CURVE WORKS, AND WHY IT IS MOSTLY A CURVE
 * Every team in a startup drains the same player pool. Twelve teams cannot all
 * draft well, and an absolute bar would either hand out twelve As in a weak room
 * or twelve Cs in a strong one. So each component is scored against the league,
 * through the same z-to-display mapping Power Pulse uses, which puts an average
 * team at 50 and the clear best in the high 80s.
 *
 * `absoluteBlend` then pulls part of the way back toward an anchored score, so a
 * room where everyone drafted well is not forced to produce an F, and a room
 * where everyone reached is not handed an A for being least bad. The default
 * leans on the curve because the curve is the honest part.
 *
 * A component with no data is DROPPED and its weight redistributed, never scored
 * zero. A dynasty-only component in a redraft league is not a failure, and a team
 * that made no trades has not lost the trade component; it simply does not have
 * one.
 *
 * Deterministic and pure. The written review is built from templates rather than
 * a model, because a grade frozen into a snapshot has to reproduce exactly and
 * because every sentence here has to be traceable to a number above it.
 */

import {
  averageSentence,
  bestPickSentence,
  futurePicksSentence,
  placeContradicts,
  ordinalWord,
  roomSide,
  tradesSentence,
  tradesSide,
  ungradedNoteOf,
  valueSentence,
  withoutRawValue,
  worstPickSentence,
} from "@/lib/draft-grading/room-words";
import { letterFor, gradeText } from "@/lib/draft-grading/scale";
import { OFFENSE_POSITIONS, isDefender, positionNoun, positionNounMap } from "@/lib/site";
import type { ShapedPick } from "./types";
import { round, zScores, zToDisplay } from "@/lib/power-pulse/math";
import type { DraftPulseTeam } from "./draft-pulse";
import type { TeamRollup } from "./rosters";
import { surplusByRoster, type PickSurplus } from "./surplus";
import type { GradeSettings } from "./types";

/**
 * Bump when a change alters what a grade means, so old snapshots stay readable.
 *   1  the first letter scale, where an average team got a D plus
 *   2  the scale in lib/draft-grading/scale.ts, where an average team gets a C
 * Scores mean the same in both, and readers work the letter out from the score.
 */
export const GRADE_VERSION = 2;

export type GradeComponentKey =
  "market" | "lineup" | "construction" | "reliability" | "future" | "trades";

export interface GradeComponent {
  key: GradeComponentKey;
  label: string;
  /** 0 to 100 after curve and anchor are blended. */
  score: number;
  /** Share of the final grade this component carried, after redistribution. */
  weight: number;
  /** One sentence naming the number behind the score. */
  evidence: string;
}

export interface DraftGrade {
  rosterId: number;
  ownerName: string;
  teamName: string | null;
  isYou: boolean;
  /** 0 to 100 composite. */
  score: number;
  letter: string;
  /** 1 = best draft in the league. */
  rank: number;
  components: GradeComponent[];
  /** Components that had no data and were left out of the weighting. */
  omitted: { key: GradeComponentKey; label: string; why: string }[];
  review: string;
  bestPick: { playerName: string; pickNo: number; surplus: number } | null;
  worstPick: { playerName: string; pickNo: number; surplus: number } | null;
  /** The slot still costing them the most, from Draft Pulse. Null when unknown. */
  biggestHole: string | null;
}

export interface DraftGradeInput {
  rollups: TeamRollup[];
  pulseTeams: DraftPulseTeam[];
  pickSurpluses: PickSurplus[];
  /** Per roster: net FF Beacon value margin across their completed in-draft trades. */
  tradeMarginByRoster: Map<number, { total: number; trades: number }>;
  /** Draft Pulse's startable slot count, for the construction component. */
  startingSlotCount: number;
  isDynasty: boolean;
  settings: GradeSettings;
  /** True while the draft is still running, which softens the review copy. */
  inProgress: boolean;
  /**
   * Every pick in the draft. Optional: used only to count the picks each
   * roster made that never reached pickSurpluses, defenders (no value source
   * prices them, plan R-11) and offensive picks with no value or no market
   * price. The market evidence names both counts rather than grading on fewer
   * picks without saying so.
   */
  picks?: ShapedPick[];
}

/**
 * All that a list of drafts takes from one team's grade. `mark` goes straight to
 * components/draft-grading/grade-letter.tsx, so the list itself never reads a letter.
 */
export function listedGrade({ letter, rank }: DraftGrade): { mark: { letter: string }; rank: number } {
  return { mark: { letter }, rank };
}

/** Made, non-keeper picks of individual defensive players, per roster. */
export function defensivePickCounts(picks: ShapedPick[] | undefined): Map<number, number> {
  const out = new Map<number, number>();
  for (const pick of picks ?? []) {
    if (pick.rosterId === null || pick.isKeeper) continue;
    if (!isDefender(pick.position)) continue;
    out.set(pick.rosterId, (out.get(pick.rosterId) ?? 0) + 1);
  }
  return out;
}

/** Made, non-keeper picks of any position, per roster: the whole of "M". */
export function madePickCounts(picks: ShapedPick[] | undefined): Map<number, number> {
  const out = new Map<number, number>();
  for (const pick of picks ?? []) {
    if (pick.rosterId === null || pick.isKeeper) continue;
    out.set(pick.rosterId, (out.get(pick.rosterId) ?? 0) + 1);
  }
  return out;
}

/**
 * The note that follows the market evidence when some of a roster's picks were
 * not graded. "N of M" counts EVERY made, non-keeper pick, so an offensive
 * pick that could not be priced (no FF Beacon value, or no market price at
 * that slot) is counted and named rather than silently missing from both
 * numbers. Empty when every pick was graded or the picks were not supplied.
 */
export function ungradedPicksNote(graded: number, made: number | undefined, defensive: number): string {
  if (made === undefined) return "";
  const total = Math.max(made, graded + defensive);
  const other = Math.max(0, total - graded - defensive);
  if (graded >= total) return "";
  const parts: string[] = [];
  if (defensive > 0) {
    parts.push(`${defensive} defensive ${defensive === 1 ? "pick has" : "picks have"} no market value`);
  }
  if (other > 0) {
    parts.push(`${other} other ${other === 1 ? "pick" : "picks"} could not be priced`);
  }
  return ` Graded on ${graded} of ${total} picks; ${parts.join(" and ")}.`;
}

const LABELS: Record<GradeComponentKey, string> = {
  market: "Value vs the market",
  lineup: "Starting lineup",
  construction: "Roster construction",
  reliability: "Starter reliability",
  future: "Future assets",
  trades: "Trades",
};

/**
 * Anchors for the absolute half of each component. These are the only magic
 * numbers in the file and they are all "what a good team looks like":
 *   MARKET_REFERENCE   value points of surplus per pick that reads as excellent
 *   LINEUP_REFERENCE   projected points per starting slot per week
 *   FUTURE_REFERENCE   share of a roster's value held in picks and young players
 */
export const MARKET_REFERENCE = 350;
const LINEUP_REFERENCE = 14;
const FUTURE_REFERENCE = 0.45;

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

/** Within-league score, average team at 50. Everyone equal gives everyone 50. */
function curveScores(values: number[]): number[] {
  // The same z-score and the same display mapping Power Pulse uses. zScores
  // returns 0 for a flat set, and zToDisplay(0) is the midpoint, so the
  // everyone-identical case still lands on 50 without a special branch.
  return zScores(values).map((z) =>
    zToDisplay(z, { min: 0, max: 100, sharpness: 1 }),
  );
}

interface RawComponent {
  key: GradeComponentKey;
  /** Raw value per roster; missing roster means no data for that team. */
  raw: Map<number, number>;
  /** Absolute anchor per roster, 0 to 100. */
  anchor: Map<number, number>;
  /** Evidence sentence per roster. */
  evidence: Map<number, string>;
  /** Why the component is absent, when it is absent for everyone. */
  absentReason: string;
  /** A reason that applies to one team only, ahead of absentReason. */
  absentByRoster?: Map<number, string>;
  /**
   * The smallest spread, in this component's own RAW units, that is worth
   * curving. Below it the curve is skipped and the anchor stands alone.
   *
   * WHY THIS HAD TO EXIST
   * A z-score has no idea whether the differences it is scaling are real. It
   * divides by whatever standard deviation it finds, so a set of values that are
   * all but identical gets stretched across the whole display range exactly as
   * hard as a set that genuinely disagrees. zScores guards only the perfectly
   * flat case, at a tolerance of 1e-9, and a nearly flat case sails straight
   * through it.
   *
   * Roster construction is where that bit. Its raw value is the share of
   * starting slots a team fills in the average week, and in a real twelve-team
   * league every team lands between 0.99 and 1.00. The curve turned that one
   * percent into component scores of 41 and 90, carrying roughly a fifth of each
   * team's grade: the team with the second best starting lineup in the room
   * scored 41 for construction, and the team with the worst scored 90. Nobody in
   * that league had a construction problem. The number was measuring which side
   * of a rounding boundary a bye week fell on.
   *
   * Undefined means always curve, which is right for a component whose raw
   * values genuinely spread out.
   */
  minSpread?: number;
}

/** Spread of a set of raw values. Zero for one value or none. */
function spreadOf(values: number[]): number {
  if (values.length < 2) return 0;
  return Math.max(...values) - Math.min(...values);
}

/**
 * Grade every team. Returns them ranked, best first. Called only by gradeDraft in
 * lib/draft-grading/grade-draft.ts, which puts the inputs together the same way for
 * every feature.
 */
export function computeDraftGrades(input: DraftGradeInput): DraftGrade[] {
  const { rollups, pulseTeams, pickSurpluses, settings } = input;
  if (rollups.length === 0) return [];

  const rosterIds = rollups.map((r) => r.rosterId);
  const pulseById = new Map(pulseTeams.map((t) => [t.rosterId, t]));

  // ---- market ----
  // surplus.ts already rolls these up, and it also computes the average, which
  // this used to do again a few lines later.
  const surplusTotals = surplusByRoster(pickSurpluses);
  const defensiveCounts = defensivePickCounts(input.picks);
  const madeCounts = madePickCounts(input.picks);
  const market: RawComponent = {
    key: "market",
    raw: new Map(),
    anchor: new Map(),
    evidence: new Map(),
    absentReason:
      "Sleeper ADP is not available for this draft, so there is no market to measure against.",
  };
  for (const id of rosterIds) {
    const entry = surplusTotals.get(id);
    if (!entry || entry.count === 0) continue;
    const perPick = entry.average;
    market.raw.set(id, perPick);
    market.anchor.set(
      id,
      50 + 50 * Math.max(-1, Math.min(1, perPick / MARKET_REFERENCE)),
    );
    // Only the note. withRoomWords puts the sentence in front, once every team has a score.
    market.evidence.set(
      id,
      ungradedPicksNote(
        entry.count,
        input.picks ? (madeCounts.get(id) ?? 0) : undefined,
        defensiveCounts.get(id) ?? 0,
      ),
    );
  }

  // ---- lineup ----
  const lineup: RawComponent = {
    key: "lineup",
    raw: new Map(),
    anchor: new Map(),
    evidence: new Map(),
    absentReason:
      "Weekly projections are not available for this league, so lineups could not be scored.",
    // Two points a week. Less than that between the best and worst starting
    // lineup in a room means the draft did not separate anyone, and saying
    // otherwise would be inventing a difference.
    minSpread: 2,
  };
  const noLineup = new Map<number, string>();
  lineup.absentByRoster = noLineup;
  for (const id of rosterIds) {
    const t = pulseById.get(id);
    if (!t) continue;
    if (t.projectedCount === 0) {
      noLineup.set(id, "No drafted player has a projection, so the lineup was not scored.");
      continue;
    }
    // No week left to project: the zero points are not a measurement.
    if (input.startingSlotCount > 0 && t.startersFilled === 0) {
      noLineup.set(
        id,
        "There are no projected starters in the weeks left, so the lineup was not scored.",
      );
      continue;
    }
    lineup.raw.set(id, t.meanStartingPoints);
    const perSlot =
      input.startingSlotCount > 0
        ? t.meanStartingPoints / input.startingSlotCount
        : 0;
    lineup.anchor.set(id, 100 * clamp01(perSlot / LINEUP_REFERENCE));
    lineup.evidence.set(
      id,
      `Projects ${t.meanStartingPoints.toFixed(1)} points a week from their starting lineup, ${ordinalWord(t.rank)} in the league.`,
    );
  }

  // ---- construction ----
  //
  // WHAT THIS MEASURES NOW, AND WHY IT CHANGED
  // It used to count filled starting slots. That asked the wrong question twice
  // over. In a real twelve-team league every team lands between 0.99 and 1.00 of
  // its slots, so the number carried no information and the curve amplified a
  // rounding boundary into a fifth of everyone's grade. And in the leagues where
  // it DID separate teams it was wrong to: a redraft manager who finished
  // without a tight end has a waiver claim to make, not a hole in his roster.
  //
  // So it now measures the COST of depending on the wire rather than the count
  // of holes. A team whose lineup is entirely its own scores 100. A team leaning
  // on replacement-level players for a fifth of its weekly output scores far
  // lower, and the size of the penalty is set by real scarcity: a streamed tight
  // end in a shallow redraft league costs a point or two, an empty superflex
  // slot in a deep dynasty costs the whole slot, and neither is asserted.
  const construction: RawComponent = {
    key: "construction",
    raw: new Map(),
    anchor: new Map(),
    evidence: new Map(),
    absentReason:
      "The league's starting lineup could not be read, so construction was not scored.",
    // Two percent of weekly output. Below that the teams genuinely are the same
    // and the curve would be scaling noise, which is the failure this whole
    // guard exists to prevent.
    minSpread: 0.02,
  };
  const unscored = new Map<number, string>();
  construction.absentByRoster = unscored;
  if (input.startingSlotCount > 0) {
    for (const id of rosterIds) {
      const t = pulseById.get(id);
      if (!t) continue;
      // With nothing projected, or no week left, the waiver share is zero
      // because nothing was measured, not because the draft covered anything.
      if (t.projectedCount === 0) {
        unscored.set(id, "No drafted player has a projection, so construction was not scored.");
        continue;
      }
      if (t.startersFilled === 0) {
        unscored.set(
          id,
          "There are no projected starters in the weeks left, so construction was not scored.",
        );
        continue;
      }
      const ownShare = clamp01(1 - t.waiverPointsShare);
      construction.raw.set(id, ownShare);
      construction.anchor.set(id, ownShare * 100);
      construction.evidence.set(
        id,
        t.waiverFilledSlots < 0.05
          ? `Their own draft covers all ${input.startingSlotCount} starting spots every week.`
          : `Leans on the waiver wire for ${(t.waiverPointsShare * 100).toFixed(0)}% of their weekly points, filling ${t.waiverFilledSlots.toFixed(1)} starting ${t.waiverFilledSlots < 1.05 ? "spot" : "spots"} in the average week.`,
      );
    }
  }

  // ---- reliability ----
  const reliability: RawComponent = {
    key: "reliability",
    raw: new Map(),
    anchor: new Map(),
    evidence: new Map(),
    absentReason:
      "None of these starters have enough projection history to score reliability.",
    // Six points of beat rate. A team's figure is a points-weighted average over
    // about ten starters, each measured across roughly thirty graded weeks, which
    // puts its standard error near 0.03. Anything under two of those is sampling
    // noise, and a 0 to 100 curve over sampling noise is worse than no component.
    minSpread: 0.06,
  };
  for (const id of rosterIds) {
    const t = pulseById.get(id);
    if (!t || t.starterBeatRate == null) continue;
    reliability.raw.set(id, t.starterBeatRate);
    reliability.anchor.set(id, clamp01(t.starterBeatRate) * 100);
    reliability.evidence.set(
      id,
      `Their projected starters have beaten their projections in ${Math.round(t.starterBeatRate * 100)}% of weeks played.`,
    );
  }

  // ---- future (dynasty only) ----
  const future: RawComponent = {
    key: "future",
    raw: new Map(),
    anchor: new Map(),
    evidence: new Map(),
    absentReason: input.isDynasty
      ? "No future pick values are published for this format."
      : "This is a redraft league, so there are no future assets to hold.",
  };
  if (input.isDynasty) {
    for (const r of rollups) {
      if (r.totalValue <= 0) continue;
      const share = r.futurePicksValue / r.totalValue;
      future.raw.set(r.rosterId, share);
      future.anchor.set(r.rosterId, 100 * clamp01(share / FUTURE_REFERENCE));
      future.evidence.set(
        r.rosterId,
        futurePicksSentence(r.futurePicks.length, Math.round(share * 100)),
      );
    }
  }

  // ---- trades ----
  const trades: RawComponent = {
    key: "trades",
    raw: new Map(),
    anchor: new Map(),
    evidence: new Map(),
    absentReason: "Nobody traded during this draft.",
  };
  for (const [rosterId, entry] of input.tradeMarginByRoster) {
    if (entry.trades === 0) continue;
    const perTrade = entry.total / entry.trades;
    trades.raw.set(rosterId, perTrade);
    trades.anchor.set(
      rosterId,
      50 + 50 * Math.max(-1, Math.min(1, perTrade / MARKET_REFERENCE)),
    );
    trades.evidence.set(rosterId, tradesSentence(entry.total, entry.trades));
  }

  const components: RawComponent[] = [
    market,
    lineup,
    construction,
    reliability,
    future,
    trades,
  ];

  // Curve each component across the teams that HAVE it, then blend with its
  // anchor. A team missing a component is not scored on it at all.
  const scored = new Map<GradeComponentKey, Map<number, number>>();
  for (const component of components) {
    const ids = [...component.raw.keys()];
    const values = ids.map((id) => component.raw.get(id) as number);
    // A spread too small to mean anything is not curved. Every team then takes
    // its anchor, which is the honest answer: they really are the same on this
    // component, and a league where they are all genuinely poor still scores
    // them all poorly, because the anchor is absolute.
    const worthCurving =
      component.minSpread === undefined ||
      spreadOf(values) >= component.minSpread;
    const curved = worthCurving ? curveScores(values) : values.map(() => 50);
    const out = new Map<number, number>();
    ids.forEach((id, i) => {
      const anchor = component.anchor.get(id) ?? curved[i];
      out.set(
        id,
        worthCurving
          ? (1 - settings.absoluteBlend) * curved[i] +
              settings.absoluteBlend * anchor
          : anchor,
      );
    });
    scored.set(component.key, out);
  }

  // Redraft grades a different thing, so it weighs the components differently.
  //
  // The guard is for a caller that builds a GradeSettings object by hand, not
  // for stored rows: the validator defaults redraftWeights, so a settings row
  // written before it existed parses with the stock split rather than keeping
  // the dynasty one. That is a real consequence worth knowing. An admin who
  // tuned `weights` and never saw this field gets stock redraft weights on
  // redraft leagues until they tune it too.
  const weights =
    !input.isDynasty && settings.redraftWeights
      ? settings.redraftWeights
      : settings.weights;

  const weightOf: Record<GradeComponentKey, number> = {
    market: weights.market,
    lineup: weights.lineup,
    construction: weights.construction,
    reliability: weights.reliability,
    future: weights.future,
    trades: weights.trades,
  };

  const bestByRoster = new Map<number, PickSurplus>();
  const worstByRoster = new Map<number, PickSurplus>();
  for (const s of pickSurpluses) {
    const best = bestByRoster.get(s.rosterId);
    if (!best || s.surplus > best.surplus) bestByRoster.set(s.rosterId, s);
    const worst = worstByRoster.get(s.rosterId);
    if (!worst || s.surplus < worst.surplus) worstByRoster.set(s.rosterId, s);
  }

  const grades: DraftGrade[] = rollups.map((r) => {
    const present: GradeComponent[] = [];
    const omitted: DraftGrade["omitted"] = [];
    let totalWeight = 0;

    for (const component of components) {
      const score = scored.get(component.key)?.get(r.rosterId);
      const weight = weightOf[component.key];
      if (score === undefined || weight <= 0) {
        omitted.push({
          key: component.key,
          label: LABELS[component.key],
          // A component the admin has zeroed is not a component with no data,
          // and reporting the data reason for it would be untrue.
          why:
            weight <= 0
              ? "Switched off in the grade settings."
              : (component.absentByRoster?.get(r.rosterId) ?? component.absentReason),
        });
        continue;
      }
      totalWeight += weight;
      present.push({
        key: component.key,
        label: LABELS[component.key],
        score: round(score, 1),
        weight,
        evidence: component.evidence.get(r.rosterId) ?? "",
      });
    }

    // Redistribute: the weights that survived are renormalized so a team missing
    // a component is judged on what it does have rather than scored zero on what
    // it does not.
    for (const c of present)
      c.weight = totalWeight > 0 ? round(c.weight / totalWeight, 3) : 0;
    const composite =
      totalWeight > 0
        ? present.reduce((sum, c) => sum + c.score * c.weight, 0)
        : 50;
    // The letter comes from the rounded score, so a stored score always gives
    // back its own letter.
    const score = round(composite, 1);

    const pulse = pulseById.get(r.rosterId) ?? null;
    const best = bestByRoster.get(r.rosterId) ?? null;
    const worst = worstByRoster.get(r.rosterId) ?? null;

    return {
      rosterId: r.rosterId,
      ownerName: r.ownerName,
      teamName: r.teamName,
      isYou: r.isYou,
      score,
      letter: letterFor(score),
      rank: 0,
      components: present,
      omitted,
      review: "",
      bestPick:
        best && best.surplus > 0
          ? {
              playerName: best.playerName,
              pickNo: best.pickNo,
              surplus: Math.round(best.surplus),
            }
          : null,
      worstPick:
        worst && worst.surplus < 0
          ? {
              playerName: worst.playerName,
              pickNo: worst.pickNo,
              surplus: Math.round(worst.surplus),
            }
          : null,
      // Named only when some week was measured.
      biggestHole: pulse && pulse.startersFilled > 0 ? pulse.weakestSlot : null,
    };
  });

  // Nothing measured for anyone: a letter would rest on the 50 fallback alone.
  if (grades.every((g) => g.components.length === 0)) return [];

  grades.sort((a, b) => b.score - a.score || a.rosterId - b.rosterId);
  grades.forEach((g, i) => {
    g.rank = i + 1;
  });
  return withRoomWords(grades, input.inProgress);
}

/** What one team's review is worded against. */
interface Room {
  /** Every team's score, graded or not. */
  allScores: number[];
  /** Only the teams with something graded. The rest hold a placeholder score. */
  scores: number[];
  /** Each part's scores across the teams that have it. */
  partScores: Map<GradeComponentKey, number[]>;
}

/**
 * Every team with its value sentence and its review worded against the room. New grades
 * and stored ones both get their words here. Everything it needs is stored with a grade,
 * so an old draft reads like a new one and its scores never change. `grades` is the whole
 * room. Teams with the same score share one place. A stored grade with no `components`
 * at all is left alone, and one with none graded is not compared with anyone.
 */
export function withRoomWords(grades: DraftGrade[], inProgress = false): DraftGrade[] {
  const room: Room = { allScores: grades.map((grade) => grade.score), scores: [], partScores: new Map() };
  for (const grade of grades) {
    if (!grade.components?.length) continue;
    room.scores.push(grade.score);
    for (const part of grade.components) {
      const list = room.partScores.get(part.key);
      if (list) list.push(part.score);
      else room.partScores.set(part.key, [part.score]);
    }
  }
  return grades.map((grade) => {
    if (!grade.components) return grade;
    const components = grade.components.map((part) =>
      part.key === "market"
        ? {
            ...part,
            evidence: [valueSentence(part.score, room.partScores.get("market")!), ungradedNoteOf(part.evidence)]
              .filter(Boolean)
              .join(" "),
          }
        : { ...part, evidence: withoutRawValue(part.evidence) },
    );
    const rank = 1 + room.allScores.filter((score) => score > grade.score).length;
    const worded = { ...grade, rank, components };
    return { ...worded, review: buildReview(worded, room, inProgress) };
  });
}

const SLOT_WORDS: Record<string, string> = {
  ...positionNounMap(OFFENSE_POSITIONS, { short: true }),
  DST: positionNoun("DEF", "singular", "short"),
  FLEX: "flex",
  REC_FLEX: "receiving flex",
  WR_TE: "receiving flex",
  WRRB_FLEX: "flex",
  WRRB_WRT: "flex",
  SUPER_FLEX: "superflex",
  Q_FLEX: "superflex",
};

/**
 * The written review. Built from templates rather than a model, so a grade
 * frozen into a snapshot reproduces exactly and every sentence traces to a
 * number in the components above it.
 */
function buildReview(
  grade: DraftGrade,
  room: Room,
  inProgress: boolean,
): string {
  const parts: string[] = [];
  const tied = room.allScores.filter((score) => score === grade.score).length > 1;
  const where = `${tied ? "tied for " : ""}${ordinalWord(grade.rank)} of ${room.allScores.length}`;

  // withCurrentLetter in lib/draft-grading/scale.ts reads this opening back.
  const shown = gradeText(grade.letter);
  const opening = inProgress
    ? `${shown} so far, ${where} in the room with the draft still running.`
    : `${shown}, ${where} in the room.`;
  parts.push(opening);
  const graded = grade.components.length > 0;
  if (!graded) parts.push(inProgress ? "Nothing to grade yet." : "Nothing to grade.");
  const average = graded ? averageSentence(grade.score, room.scores) : "";
  if (average) parts.push(average);

  // Lead with whichever component was furthest from average, in either direction,
  // because that is the thing that actually decided the letter.
  // When the whole draft is above or below the room, a part that takes the other side
  // by its own scores, or states a place in the other half, is left to the list of
  // parts. A draft that is close or takes no side leaves nothing out.
  const side = graded ? roomSide(grade.score, room.scores) : null;
  const agrees = (part: GradeComponent) => {
    if (side !== "above" && side !== "below") return true;
    const own =
      part.key === "trades"
        ? tradesSide(part.evidence)
        : roomSide(part.score, room.partScores.get(part.key)!);
    if (own !== null && own !== "close" && own !== side) return false;
    return !placeContradicts(part.evidence, side, room.allScores.length);
  };
  const sorted = grade.components
    .filter(agrees)
    .sort(
      (a, b) =>
        Math.abs(b.score - 50) * b.weight - Math.abs(a.score - 50) * a.weight,
    );
  // With value the only part, its place is the place already said. Only its note is new.
  const onlyValue = average !== "" && grade.components.length === 1;
  for (const part of sorted.slice(0, 2)) {
    const said = onlyValue && part.key === "market" ? ungradedNoteOf(part.evidence) : part.evidence;
    if (said) parts.push(said);
  }

  if (grade.bestPick) {
    parts.push(bestPickSentence(grade.bestPick));
  }
  if (grade.worstPick) {
    parts.push(worstPickSentence(grade.worstPick));
  }

  if (grade.biggestHole) {
    const word = SLOT_WORDS[grade.biggestHole] ?? grade.biggestHole;
    parts.push(
      inProgress
        ? `The ${word} spot is still costing them the most, so that is where the next pick pays.`
        : `The ${word} spot is where this roster loses the most points on an average week.`,
    );
  }

  return parts.join(" ");
}
