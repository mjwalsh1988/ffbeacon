/**
 * The grades and lineup ranking of a finished mock draft (plan section 12.7).
 *
 * Owns turning a room's picks and its frozen pool into the inputs of the On The
 * Clock engines, and the shape that is stored with the room. The grades come from
 * gradeDraft in lib/draft-grading/, the same call On The Clock makes, on the same
 * scale. What a mock draft hands it differs:
 *   - Nobody trades, so trades never count.
 *   - Rookie picks count only when somebody drafted one that has a market value.
 *   - With no projections nothing about a lineup is scored, and the reason says so.
 *   - A person is never named, because the stored result outlives an account.
 *
 * The awards are the On The Clock ones, from its own engine, less the ones nobody
 * would share. Three of them are decided here (withOurAwards), because the engine's own
 * price for a slot is a floor, which nearly every pick beats: Best Drafter is the top
 * grade, and the two awards for steals come from pick-value.ts. For the same reason no
 * award here shows a total over that price.
 *
 * Grades are worked out even while On The Clock has them switched off, because the
 * pool they need is deleted afterwards. The switch is applied when they are read.
 *
 * Pure: the caller passes the projections and the settings.
 */

import { gradeDraft } from "@/lib/draft-grading/grade-draft";
import { computeDraftAwards, type AwardId } from "@/lib/on-the-clock/awards";
import type { RankedPlayer } from "@/lib/on-the-clock/board-types";
import {
  GRADE_VERSION,
  type DraftGrade,
  type GradeComponentKey,
} from "@/lib/on-the-clock/draft-grade";
import { shownScore } from "@/lib/draft-grading/scale";
import { ordinal } from "@/lib/league-team-status";
import { computeDraftPulse } from "@/lib/on-the-clock/draft-pulse";
import type { ProjectionBoard } from "@/lib/on-the-clock/projection-board";
import type { TeamRollup } from "@/lib/on-the-clock/rosters";
import type { GradeSettings, OnTheClockSettings, ShapedPick } from "@/lib/on-the-clock/types";
import { LINEUP_PARTS, NO_PROJECTIONS } from "./grade-words";
import { roundForPick } from "./order";
import { adpPlaces, compareSteals, judgePicks } from "./pick-value";
import { numberRookiePicks } from "./rookie-picks";
import { LINEUP_SLOT_KEYS, type LineupSlots, type PoolEntry, type RoomPick } from "./types";

const NO_ROOKIE_VALUE = "These rookie picks have no market value yet.";

/** One team in the starting lineup ranking. */
export interface LineupRank {
  seat: number;
  /** From the engine, which ranks before it rounds. Null with no projection. */
  rank: number | null;
  /** Projected points a week for the best lineup. Null with no projection. */
  points: number | null;
  /** The lineup token of the starting spot that scores least, such as "RB". */
  lowestSpot: string | null;
}

/** The awards a person would be glad to share, in the order they are shown. */
export const SHARED_AWARD_IDS = [
  "best-drafter",
  "steal-of-draft",
  "best-starting-lineup",
  "long-game",
  "round-steals",
  "late-round-haul",
  "scarcity-read",
  "most-reliable",
  "iron-man",
  "most-balanced",
] as const satisfies readonly AwardId[];

/** One award and one team that won it. A tie is stored once for each winner. */
export interface StoredAward {
  id: AwardId;
  seat: number;
  title: string;
  category: string;
  /** What won it, in words. */
  metric: string | null;
}

export interface StoredSteal {
  seat: number;
  pickNo: number;
  playerId: string;
  playerName: string;
  position: string | null;
  /** Players drafted before him, plus one. Rookie picks, kickers and defenses do not count. */
  place: number;
  /** His FF Beacon rank when the draft started. */
  rank: number;
  /**
   * The places he lasted past his rank and past his ADP, the smaller of the two. He is judged
   * by it, and it is never printed: print placesPast, which matches the place and the rank,
   * and timesMark, which is what the order goes by.
   */
  gap: number;
  big: boolean;
  /** Rounded. His value less the engine's price for the pick. Never shown. Null when not known. */
  surplus: number | null;
}

/**
 * The shape of DraftResults. Raise it when a field changes, and teach the reader in
 * server/finish-room.ts the old one: a stored result cannot be worked out again.
 *   1: no awards or steals. Read back with both null.
 *   2: awards, and steals by a price nearly every pick beat. The reader drops those
 *      steals and works them out again from the saved picks, by rank alone.
 *   3: steals by the rule in pick-value.ts, and the awards of withOurAwards.
 */
export const RESULTS_VERSION = 3;

/** The weeks of the projections a lineup was ranked with. */
export interface ProjectionWindow {
  season: number;
  fromWeek: number;
  throughWeek: number;
}

/** What the results were built from, which is gone once the pool is deleted. */
export interface ResultsSources {
  /** The value source's display name when the draft finished. */
  valueSourceName: string;
  formatSlug: string;
  formatName: string;
  poolProjectionSource: string;
  /** ISO time. */
  poolCapturedAt: string;
}

/** Stored in mock_draft_rooms.results. */
export interface DraftResults extends ResultsSources {
  resultsVersion: 1 | 2 | typeof RESULTS_VERSION;
  gradeVersion: number;
  /** ISO time. */
  computedAt: string;
  /** The projection engine behind the lineups. Null when there were no projections. */
  projectionSource: string | null;
  /** Null when there were no projections. */
  projectionWindow: ProjectionWindow | null;
  /** rosterId is the seat number. Null when the draft could not be graded. */
  grades: DraftGrade[] | null;
  /** Null when there were no projections. */
  lineups: LineupRank[] | null;
  /** In the order of SHARED_AWARD_IDS. Null when they could not be worked out. */
  awards: StoredAward[] | null;
  /** The best first (compareSteals), every team together. Empty when there were none. */
  steals: StoredSteal[];
}

export interface DraftResultsInput {
  teams: number;
  lineup: LineupSlots;
  picks: readonly RoomPick[];
  /** The room's frozen pool. */
  pool: readonly PoolEntry[];
  /** Null when no projections are out. A failed read must never arrive as null. */
  board: ProjectionBoard | null;
  /** The last fantasy regular season week to average over. */
  throughWeek: number;
  display: { min: number; max: number; sharpness: number };
  gradeSettings: GradeSettings;
  /** The full On The Clock settings, for the awards. Without them awards are null. */
  awardSettings?: OnTheClockSettings;
  projectionWindow: ProjectionWindow | null;
  builtFrom: ResultsSources;
  now: Date;
}

const EMPTY_BOARD: ProjectionBoard = {
  version: "none",
  scoringSignature: "",
  season: 0,
  fromWeek: 1,
  weeks: [],
  scoringBase: "",
  players: {},
};

function toShapedPick(pick: Extract<RoomPick, { kind: "player" }>): ShapedPick {
  return {
    pickNo: pick.pickNo,
    round: pick.round,
    draftSlot: pick.seat,
    rosterId: pick.seat,
    pickedBy: null,
    sleeperPlayerId: null,
    playerId: pick.playerId,
    isKeeper: false,
    firstName: pick.name,
    lastName: null,
    position: pick.position,
    team: pick.nflTeam,
  };
}

/** The pool's priced players in the shape the market curve reads. */
function toBoard(pool: readonly PoolEntry[]): RankedPlayer[] {
  return pool.flatMap((entry) =>
    entry.kind === "player" && entry.value !== null
      ? [
          {
            playerId: entry.playerId,
            sleeperId: entry.sleeperId,
            name: entry.name,
            position: entry.position,
            team: entry.nflTeam,
            overallRank: entry.overallRank,
            positionRank: entry.positionRank,
            tier: entry.tier,
            value: entry.value,
            isRookie: entry.isRookie,
            adp: entry.adp,
          },
        ]
      : [],
  );
}

/** What each made rookie pick is worth, by overall pick number. */
function rookieValues(
  pool: readonly PoolEntry[],
  picks: readonly RoomPick[],
  teams: number,
): Map<number, number | null> {
  const bySlot = new Map(
    pool.flatMap((entry) =>
      entry.kind === "rookie_pick" ? [[`${entry.round}.${entry.slot}`, entry.estimatedValue] as const] : [],
    ),
  );
  return new Map(
    [...numberRookiePicks(picks, teams)].map(([pickNo, { round, slot }]) => [
      pickNo,
      bySlot.get(`${round}.${slot}`) ?? null,
    ]),
  );
}

/** The engine writes for a league. This is a room. */
function roomWords(text: string): string {
  return text.replaceAll("in the league", "in the room");
}

/** The same value ranks a team the same way as On The Clock: highest total first. */
function withRanks(rollups: TeamRollup[]): TeamRollup[] {
  const order = [...rollups].sort((a, b) => b.totalValue - a.totalValue || a.rosterId - b.rosterId);
  return rollups.map((team) => ({ ...team, rank: order.indexOf(team) + 1 }));
}

/** Every steal in the room, best first. Leave adp out for a draft whose pool is gone. */
export function stealsOf(
  picks: readonly RoomPick[],
  adp?: ReadonlyMap<string, number>,
  surplusByPick: ReadonlyMap<number, number> = new Map(),
): StoredSteal[] {
  const judged = judgePicks(picks, adp);
  return picks
    .flatMap((pick): StoredSteal[] => {
      const found = judged.get(pick.pickNo);
      if (pick.kind !== "player" || !found || (found.kind !== "steal" && found.kind !== "big_steal")) return [];
      const surplus = surplusByPick.get(pick.pickNo);
      return [
        {
          seat: pick.seat,
          pickNo: pick.pickNo,
          playerId: pick.playerId,
          playerName: pick.name,
          position: pick.position,
          place: found.place,
          rank: found.rank,
          gap: found.gap,
          big: found.kind === "big_steal",
          surplus: surplus === undefined ? null : Math.round(surplus),
        },
      ];
    })
    .sort(compareSteals);
}

/** An award's metric with no total over the engine's price, which flatters every team alike. */
function plainMetric({ id, metric }: StoredAward): string | null {
  if (id === "scarcity-read") return "Took players just before the biggest drop-offs";
  const round = id === "late-round-haul" ? /from round (\d+) on/.exec(metric ?? "")?.[1] : undefined;
  return round ? `Most value from round ${round} on` : metric;
}

/** The awards decided here and not by the engine. */
const OUR_AWARDS = ["best-drafter", "steal-of-draft", "round-steals"] as const;
export type OurAwardId = (typeof OUR_AWARDS)[number];

/** One round with the best steal is luck, and most teams would share the award. */
const MIN_ROUNDS_WON = 2;

/** The teams that had the best steal of the most rounds. Steals are best first. */
function roundWinners(steals: readonly StoredSteal[], teams: number): { seats: number[]; rounds: number } {
  const bestOfRound = new Map<number, number>();
  for (const { pickNo, seat } of steals) {
    const round = roundForPick(pickNo, teams);
    if (!bestOfRound.has(round)) bestOfRound.set(round, seat);
  }
  const won = new Map<number, number>();
  for (const seat of bestOfRound.values()) won.set(seat, (won.get(seat) ?? 0) + 1);
  const rounds = Math.max(0, ...won.values());
  const seats = [...won].flatMap(([seat, count]) => (count === rounds ? [seat] : [])).sort((a, b) => a - b);
  return { seats: rounds >= MIN_ROUNDS_WON ? seats : [], rounds };
}

/**
 * The engine's awards with ours in place of its own: Best Drafter to the top grade, and the
 * two for steals by the one steal rule. `gives` is false for an award that is switched
 * off. Safe to run on awards it has already changed.
 */
export function withOurAwards(
  awards: readonly StoredAward[],
  {
    steals,
    grades,
    teams,
    gives,
  }: {
    /** Best first. */
    steals: readonly StoredSteal[];
    /** Null when the draft was not graded, and then nobody is its best drafter. */
    grades: readonly Pick<DraftGrade, "rosterId" | "rank" | "score">[] | null;
    teams: number;
    gives: (id: OurAwardId) => boolean;
  },
): StoredAward[] {
  const all = awards
    .filter((award) => !(OUR_AWARDS as readonly AwardId[]).includes(award.id))
    .map((award) => ({ ...award, metric: plainMetric(award) }));
  // The ranks follow the stored scores, so the first place is the highest score.
  const top = grades?.find((grade) => grade.rank === 1);
  if (top && gives("best-drafter")) {
    const winners = (grades ?? []).filter((grade) => grade.score === top.score);
    for (const { rosterId, score } of winners) {
      all.push({
        id: "best-drafter",
        seat: rosterId,
        title: "The North Star Award",
        category: "Best Drafter",
        metric: `${winners.length > 1 ? "Tied for the highest" : "Highest"} grade in the room, ${shownScore(score)} out of 100`,
      });
    }
  }
  const [best] = steals;
  if (best && gives("steal-of-draft")) {
    all.push({
      id: "steal-of-draft",
      seat: best.seat,
      title: "The Steal of the Draft",
      category: "Best Single Pick",
      metric: `${best.playerName}, ranked ${ordinal(best.rank)}, taken ${ordinal(best.place)}`,
    });
  }
  if (gives("round-steals")) {
    const { seats, rounds } = roundWinners(steals, teams);
    for (const seat of seats) {
      all.push({
        id: "round-steals",
        seat,
        title: "The Bargain Bin Award",
        category: "Most Rounds Won",
        metric: `Best steal of the round ${rounds} times`,
      });
    }
  }
  const place = (id: AwardId) => (SHARED_AWARD_IDS as readonly AwardId[]).indexOf(id);
  return all.sort((a, b) => place(a.id) - place(b.id));
}

/** The awards a reader may see while grades are held back: Best Drafter gives the top grade away. */
export function awardsWithoutGrades(awards: readonly StoredAward[] | null): StoredAward[] | null {
  return awards?.filter((award) => award.id !== "best-drafter") ?? null;
}

export function computeDraftResults(input: DraftResultsInput): DraftResults {
  const { teams, lineup, picks, pool, gradeSettings } = input;
  const seats = Array.from({ length: teams }, (_, i) => i + 1);
  const made = picks.flatMap((pick) => (pick.kind === "player" ? [pick] : []));
  const board = toBoard(pool);

  const pulse = computeDraftPulse({
    teams: seats.map((seat) => ({
      rosterId: seat,
      playerIds: made.filter((pick) => pick.seat === seat).map((pick) => pick.playerId),
    })),
    rosterPositions: LINEUP_SLOT_KEYS.flatMap((slot) => Array<string>(lineup[slot]).fill(slot)),
    fallbackSlots: [],
    board: input.board ?? EMPTY_BOARD,
    display: input.display,
    throughWeek: input.throughWeek,
    // An empty spot is scored as the best player nobody drafted, as On The Clock does.
    rosteredPlayerIds: new Set(made.map((pick) => pick.playerId)),
  });
  // True as well when the weeks that have projections are all behind the draft.
  const noProjections = pulse.teams.every((team) => team.startersFilled === 0);

  const values = rookieValues(pool, picks, teams);
  const rookies = picks.filter((pick) => pick.kind === "rookie_pick");
  const rookiesPriced = rookies.some((pick) => (values.get(pick.pickNo) ?? null) !== null);
  const rollups = withRanks(seats.map((seat): TeamRollup => {
    const own = rookies.filter((pick) => pick.seat === seat);
    const futurePicks = own.map((pick) => ({
      season: pick.kind === "rookie_pick" ? pick.classYear : 0,
      round: pick.round,
      originalRosterId: seat,
      isOwn: true,
      viaTeamName: null,
      value: values.get(pick.pickNo) ?? 0,
    }));
    const futurePicksValue = futurePicks.reduce((sum, pick) => sum + pick.value, 0);
    const players = made.filter((pick) => pick.seat === seat);
    const playersValue = players.reduce((sum, pick) => sum + (pick.value ?? 0), 0);
    return {
      rosterId: seat,
      ownerName: `Team ${seat}`,
      teamName: null,
      isYou: false,
      players: { QB: [], RB: [], WR: [], TE: [] },
      positionTotals: { QB: 0, RB: 0, WR: 0, TE: 0 },
      playersValue,
      playerCount: players.length,
      futurePicks,
      futurePicksValue,
      totalValue: playersValue + futurePicksValue,
      rank: 0,
    };
  }));
  const shaped = made.map(toShapedPick);

  const { grades, surpluses } = gradeDraft({
    rollups,
    pulse: {
      // A kicker scores least on nearly every team, so the review must not call
      // that spot the team's hole.
      teams: pulse.teams.map((team) => ({ ...team, weakestSlot: null })),
      slotCount: pulse.slots.length,
    },
    picks: shaped,
    board,
    tradeMarginByRoster: new Map(),
    isDynasty: true,
    settings: {
      ...gradeSettings,
      weights: {
        ...gradeSettings.weights,
        trades: 0,
        future: rookiesPriced ? gradeSettings.weights.future : 0,
      },
    },
    inProgress: false,
  });

  const reasonFor = (key: GradeComponentKey, why: string): string => {
    if (noProjections && LINEUP_PARTS.includes(key)) return NO_PROJECTIONS;
    if (key === "future" && rookies.length > 0 && !rookiesPriced) return NO_ROOKIE_VALUE;
    return roomWords(why);
  };
  // What a mock draft never offered is not worth a line saying it was left out.
  const offered = (key: GradeComponentKey) => key !== "trades" && (key !== "future" || rookies.length > 0);

  const won =
    input.awardSettings &&
    computeDraftAwards({
      rollups,
      avatarByRosterId: {},
      transactions: [],
      tradeContext: null,
      picks: shaped,
      draftSettings: {
        teams,
        rounds: Math.max(0, ...picks.map((pick) => pick.round)),
        ...Object.fromEntries(LINEUP_SLOT_KEYS.map((slot) => [`slots_${slot.toLowerCase()}`, lineup[slot]])),
      },
      settings: input.awardSettings,
      adpBySleeperId: {},
      board,
      pulseTeams: noProjections ? [] : pulse.teams,
      isDynasty: true,
    });
  const steals = stealsOf(picks, adpPlaces(pool), new Map(surpluses.map((pick) => [pick.pickNo, pick.surplus])));
  const wonAwards = won
    ? SHARED_AWARD_IDS.flatMap((id) =>
        won
          .filter((award) => award.id === id && !award.pending)
          .flatMap((award) =>
            award.claimants.map((team): StoredAward => ({
              id,
              seat: team.rosterId,
              title: award.title,
              category: award.category,
              metric: award.metricLabel,
            })),
          ),
      )
    : null;

  const enabled = input.awardSettings?.awards.enabled;

  return {
    ...input.builtFrom,
    resultsVersion: RESULTS_VERSION,
    gradeVersion: GRADE_VERSION,
    computedAt: input.now.toISOString(),
    projectionSource: noProjections ? null : (input.board?.projectionSource ?? null),
    projectionWindow: noProjections ? null : input.projectionWindow,
    grades:
      grades.length === 0
        ? null
        : grades.map((grade) => ({
            ...grade,
            components: grade.components.map((part) => ({ ...part, evidence: roomWords(part.evidence) })),
            omitted: grade.omitted
              .filter((part) => offered(part.key))
              .map((part) => ({ ...part, why: reasonFor(part.key, part.why) })),
            review: roomWords(grade.review),
          })),
    lineups: noProjections
      ? null
      : pulse.teams.map((team) => {
          const scored = team.startersFilled > 0;
          return {
            seat: team.rosterId,
            rank: scored ? team.rank : null,
            points: scored ? team.meanStartingPoints : null,
            lowestSpot: scored ? team.weakestSlot : null,
          };
        }),
    awards:
      wonAwards &&
      withOurAwards(wonAwards, {
        steals,
        grades: grades.length === 0 ? null : grades,
        teams,
        gives: (id) => enabled?.[id] !== false,
      }),
    steals,
  };
}
