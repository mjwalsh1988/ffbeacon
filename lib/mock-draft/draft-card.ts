/**
 * The public draft card of one team (design spec 2, part A).
 *
 * Owns DraftCardData, the whole of what the public page and the pictures may show,
 * how it is built from a finished draft, and the words they share. It is a new shape
 * with every field named, so nothing else about the room can reach a reader: no room
 * name or code, no seat number, no account, and nothing about another team.
 *
 * Every figure is one that was stored when the draft finished. Pure.
 */

import { rookieNumbers, shortPickNumber } from "@/components/mock-draft/board/board-helpers";
import { spokenGrade } from "@/lib/draft-grading/scale";
import { ordinal } from "@/lib/league-team-status";
import type { DraftGrade } from "@/lib/on-the-clock/draft-grade";
import type { SlotLabel } from "@/lib/on-the-clock/recommend";
import type { LineupRank, StoredAward, StoredSteal } from "./draft-results";
import { isTied, placeOf } from "./grade-words";
import { bestPicks, judgePicks, placesPast, timesMark } from "./pick-value";
import { buildTeamRoster } from "./roster";
import type { LineupSlots, PlayerRoomPick, RookieRoomPick, RoomPick } from "./types";

export interface CardPlayer {
  playerId: string;
  name: string;
  position: string;
  /** Null for a free agent. */
  nflTeam: string | null;
  /** "1.04" */
  pick: string;
  /** Saved with the pick. Null with no market value. */
  value: number | null;
  /** For the photo. */
  sleeperId: string | null;
  /** For the link to the player page. */
  slug: string | null;
}

export interface CardAward {
  title: string;
  category: string;
  metric: string | null;
}

export interface CardSteal {
  playerId: string;
  /** "6.09" */
  pick: string;
  name: string;
  position: string | null;
  /** His rank when the draft started, and how many players were drafted before him, plus one. */
  rank: number;
  place: number;
  /** The places between the two, which is what is printed. */
  places: number;
  /** How many times the steal mark, which the steals are in order by. */
  times: number;
  big: boolean;
}

/** One of the team's picks against his rank. */
export interface CardPickValue {
  /** "6.09" */
  pick: string;
  round: number;
  /** "De'Von Achane" or "2027 Rookie Pick 1.01" */
  name: string;
  /** Null for a rookie pick. */
  playerId: string | null;
  place: number | null;
  /** Places after his rank, or before it when below 0. Null for a rookie pick, a kicker or a defense. */
  gap: number | null;
}

export interface DraftCardData {
  name: string;
  teams: number;
  rounds: number;
  formatName: string;
  valueSourceName: string;
  /** ISO time. */
  finishedAt: string;
  /** Null when the team was not graded or grades are switched off. */
  grade: { letter: string; score: number; rank: number; tied: boolean } | null;
  /** Null with no projections. */
  pointsPerWeek: number | null;
  /** Empty when none were won. Null when they could not be worked out. */
  awards: CardAward[] | null;
  /** The best first. Empty when there were none. Null when they could not be read. */
  steals: CardSteal[] | null;
  starters: { slot: SlotLabel; player: CardPlayer | null }[];
  bench: CardPlayer[];
  /** "2027 Rookie Pick 1.01" and the pick it was taken with. */
  rookiePicks: { label: string; pick: string }[];
  /** The four best starters by saved value. */
  featured: CardPlayer[];
  /** Every pick of the team, in order. */
  valueByPick: CardPickValue[];
}

export interface DraftCardInput {
  /** Already checked: what the card may be called. */
  name: string;
  /** Whose card it is. Not carried on. */
  seat: number;
  teams: number;
  rounds: number;
  lineup: LineupSlots;
  formatName: string;
  valueSourceName: string;
  finishedAt: string;
  /** Every pick in the room: rookie pick numbers depend on all of them. */
  picks: readonly RoomPick[];
  grades: readonly DraftGrade[] | null;
  lineups: readonly LineupRank[] | null;
  awards: readonly StoredAward[] | null;
  steals: readonly StoredSteal[] | null;
  /** By players.id. A player not listed has no photo and no link. */
  players: Readonly<Record<string, { slug: string | null; sleeperId: string | null }>>;
}

const FEATURED = 4;

/** The engine names a pick by its overall number. A card says "pick 4.01". */
export function withShortPick(metric: string | null, teams: number): string | null {
  return metric?.replace(/\bpick (\d+)$/, (_, pickNo: string) => `pick ${shortPickNumber(Number(pickNo), teams)}`) ?? null;
}

export function buildDraftCard(input: DraftCardInput): DraftCardData {
  const { seat, teams, picks, players } = input;
  const roster = buildTeamRoster(
    input.lineup,
    picks.filter((pick) => pick.seat === seat),
  );
  const rookies = rookieNumbers(picks, teams);
  const rookieName = (pick: RookieRoomPick) =>
    `${pick.classYear} Rookie Pick ${rookies.get(pick.pickNo) ?? ""}`.trim();
  const toPlayer = (pick: PlayerRoomPick): CardPlayer => {
    const known = Object.hasOwn(players, pick.playerId) ? players[pick.playerId] : null;
    return {
      playerId: pick.playerId,
      name: pick.name,
      position: pick.position,
      nflTeam: pick.nflTeam,
      pick: shortPickNumber(pick.pickNo, teams),
      value: pick.value,
      sleeperId: known?.sleeperId ?? null,
      slug: known?.slug ?? null,
    };
  };
  const best = roster.starters
    .flatMap((spot) => (spot.player ? [spot.player] : []))
    .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.pickNo - b.pickNo);
  const judged = judgePicks(picks);
  const grade = input.grades?.find((row) => row.rosterId === seat);

  return {
    name: input.name,
    teams,
    rounds: input.rounds,
    formatName: input.formatName,
    valueSourceName: input.valueSourceName,
    finishedAt: input.finishedAt,
    grade: grade
      ? { letter: grade.letter, score: grade.score, rank: grade.rank, tied: isTied(grade, input.grades ?? []) }
      : null,
    pointsPerWeek: input.lineups?.find((row) => row.seat === seat)?.points ?? null,
    awards:
      input.awards
        ?.filter((award) => award.seat === seat)
        .map(({ title, category, metric }) => ({ title, category, metric: withShortPick(metric, teams) })) ?? null,
    steals:
      input.steals
        ?.filter((steal) => steal.seat === seat)
        .map((steal) => ({
          playerId: steal.playerId,
          pick: shortPickNumber(steal.pickNo, teams),
          name: steal.playerName,
          position: steal.position,
          rank: steal.rank,
          place: steal.place,
          places: placesPast(steal),
          times: timesMark(steal),
          big: steal.big,
        })) ?? null,
    starters: roster.starters.map(({ slot, player }) => ({ slot, player: player ? toPlayer(player) : null })),
    bench: roster.bench.map(toPlayer),
    rookiePicks: roster.rookiePicks.map((pick) => ({
      label: rookieName(pick),
      pick: shortPickNumber(pick.pickNo, teams),
    })),
    featured: best.slice(0, FEATURED).map(toPlayer),
    valueByPick: picks
      .filter((pick) => pick.seat === seat)
      .sort((a, b) => a.pickNo - b.pickNo)
      .map((pick) => ({
        pick: shortPickNumber(pick.pickNo, teams),
        round: pick.round,
        name: pick.kind === "player" ? pick.name : rookieName(pick),
        playerId: pick.kind === "player" ? pick.playerId : null,
        place: judged.get(pick.pickNo)?.place ?? null,
        gap: judged.get(pick.pickNo)?.rankGap ?? null,
      })),
  };
}

/** Every player on the card, by id. */
export function rosterById(card: DraftCardData): Map<string, CardPlayer> {
  const players = [...card.starters.map((spot) => spot.player), ...card.bench];
  return new Map(players.flatMap((player) => (player ? [[player.playerId, player] as const] : [])));
}

/** The team's best steal and the player behind it, who may be on the bench. Null with none. */
export function bestSteal(card: DraftCardData): { steal: CardSteal; player: CardPlayer } | null {
  const steal = card.steals?.[0];
  const player = steal && rosterById(card).get(steal.playerId);
  return steal && player ? { steal, player } : null;
}

/** The three best picks: steals first, then those that did best against the same bar. */
export function cardBestPicks(
  card: DraftCardData,
): { player: CardPlayer; rank: number; place: number; steal: CardSteal | null }[] {
  const players = rosterById(card);
  return bestPicks(card.valueByPick, card.steals ?? []).flatMap(({ playerId, place, gap }) => {
    const player = playerId === null ? undefined : players.get(playerId);
    if (!player || place === null || gap === null) return [];
    return [{ player, rank: place - gap, place, steal: card.steals?.find((one) => one.playerId === playerId) ?? null }];
  });
}

/** "ranked 44th, taken 121st" */
export function stealFacts({ rank, place }: Pick<CardSteal, "rank" | "place">): string {
  return `ranked ${ordinal(rank)}, taken ${ordinal(place)}`;
}

/** "2nd of 12" or "Tied for 1st of 12" */
export function placeWords(card: Pick<DraftCardData, "grade" | "teams">): string | null {
  return card.grade && placeOf(card.grade.rank, card.teams, card.grade.tied);
}

/** "7,412" */
export function figureWords(figure: number): string {
  return Math.round(figure).toLocaleString("en-US");
}

/**
 * The card page's title. A title is plain text, where a screen reader may drop a
 * lone plus or minus, so the grade is spelled the way it is read aloud.
 */
export function draftCardTitle(name: string, letter: string | null): string {
  return letter ? `${name}: ${spokenGrade(letter)}, mock draft` : `${name}'s mock draft`;
}

/** The most lib/picture-description.ts sends. */
const DESCRIPTION_LENGTH = 500;

/**
 * What the pictures show, in words, cut only between two whole items. It is alt text,
 * so the grade is spoken. A caller whose text is seen passes gradeText.
 */
export function draftCardDescription(card: DraftCardData, grade = spokenGrade): string {
  const sentences = [
    `${card.name}, dynasty startup mock draft.`,
    card.grade ? `Draft grade ${grade(card.grade.letter)}, ${placeWords(card)?.replace("Tied", "tied")}.` : "No grade for this draft.",
  ];
  const lists: [string, string[]][] = [
    ["Awards", card.awards?.map((award) => award.title) ?? []],
    ["Steal", card.steals?.slice(0, 1).map((steal) => `${steal.name}, ${stealFacts(steal)}`) ?? []],
    ["More steals", card.steals?.slice(1, 3).map((steal) => steal.name) ?? []],
    ["Top starters", card.featured.map((player) => player.name)],
  ];
  let said = sentences.join(" ");
  for (const [label, items] of lists) {
    let count = items.length;
    const part = () => ` ${label}: ${items.slice(0, count).join(", ")}.`;
    while (count > 0 && [...(said + part())].length > DESCRIPTION_LENGTH) count -= 1;
    if (count > 0) said += part();
  }
  return said;
}
