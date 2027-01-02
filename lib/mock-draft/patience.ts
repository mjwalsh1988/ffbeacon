/**
 * Waiting on a quarterback or a tight end, the way people do (plan 21.4, MD-T138).
 *
 * A lineup starts one or two of them and five or more backs and receivers, so a person
 * takes a star when he is there and otherwise puts the position off. Owns how much of a
 * player's worth a team holds back while it waits. It holds back nothing for a star
 * the team still has a spot for, and less and less as:
 *  - few good enough ones look likely to be left at the team's next pick,
 *  - the back and receiver spots fill, which are the reason to wait,
 *  - a run on the position is on, counted in the picks just made,
 *  - he falls past his price, so waiting no longer gains anything.
 * A star tight end in tight end premium is the one star marked down, a little. A run also
 * ends: after a few in a row, the next teams take the back or receiver the others left.
 *
 * Every team has its own amount of patience and its own idea of a run, from the room and
 * the seat alone, and a whole room is calmer or more nervous than the next. So one or two
 * teams start a run, others join it, and two drafts are not alike. Positions are never named
 * for a format: the spots the lineup starts decide. Pure.
 */

import { isOutNow } from "./availability";
import type { CpuModeProfile } from "./cpu-modes";
import { nextPickNoForSeat, seatForRoomPick } from "./order";
import type { RosterPosition } from "./roster-shape";
import { textRandom } from "./seed";
import type { CpuWeights, DraftOrderType, PlayerEntry, PoolEntry, RoomPick, RoomSettings } from "./types";

/** A star is measured against the starters of a league this size, so he is one in any league. */
const STAR_LEAGUE = 12;
/** Under the star line by this much, a player is no star at all. Between the two he is partly one. */
const STAR_FADE = 0.25;
/** One worth at least this share of him would do in his place. */
const GOOD_ENOUGH = 0.75;
/** A team's own patience and sense of a run stray this far from its mode's numbers. */
const PATIENCE_SPREAD = 0.8;
const RUN_SPREAD = 1.5;
/** Rounds a whole room starts to take them sooner or later, for each 1 of weights.roomPatienceSpread. */
const ROOM_ROUNDS = 5;
/** What calm takes off a team's worry. Of the usual worry a nervous team has nearly all, a calm one half. */
const CALM_WORRY = 0.3;
/** Picks past the number that makes a run until it pulls as hard as it can (weights.runPull). */
const RUN_FULL = 4;
/** Picks in a row it takes, from the first that is one too many, until a run has lost all its pull. */
const TURN_OVER = 2;
/** What a team that lets a run go by then takes off one who is no star. */
const TURN_OFF = 0.25;
/** The most of his worth a team holds back, however patient it is. */
const MOST_HELD = 0.9;
/** And some when the good ones look gone by its next pick. */
const FEAR = 0.4;
/** With less than this share of its back and receiver spots open, a team begins to look elsewhere. */
const WIDE_ENOUGH = 0.5;

const within = (share: number) => Math.min(1, Math.max(0, share));

/**
 * How calm this team is about a position: 1 on average, 0.2 to 1.8, times how calm its room is.
 * runShift moves its idea of a run, and lateBy is the rounds its room adds to every price.
 */
function calmOf(roomId: string, seat: number, position: string, roomSpread: number) {
  const random = textRandom(`${roomId}:patience:${seat}:${position}`);
  const room = 1 + roomSpread * (2 * textRandom(`${roomId}:room-patience:${position}`)() - 1);
  const late = 2 * textRandom(`${roomId}:room-price:${position}`)() - 1;
  return {
    calm: room * (1 + PATIENCE_SPREAD * (2 * random() - 1)),
    runShift: RUN_SPREAD * (2 * random() - 1),
    lateBy: roomSpread * ROOM_ROUNDS * late,
  };
}

/**
 * How much of the usual worry that a position is running out this team feels while it has
 * nobody there. 1 when its mode never waits. Without it every such team jumps at one pick.
 */
export function worryOf(
  roomId: string,
  seat: number,
  position: "QB" | "TE",
  { patience }: Pick<CpuModeProfile, "patience">,
  { roomPatienceSpread }: Pick<CpuWeights, "roomPatienceSpread">,
): number {
  return patience === 0 ? 1 : 1 - CALM_WORRY * calmOf(roomId, seat, position, roomPatienceSpread).calm;
}

export interface PatienceInput {
  roomId: string;
  seat: number;
  pickNo: number;
  /** The same, rookie picks left out. Rank and ADP count players only. */
  playerPickNo: number;
  settings: Pick<RoomSettings, "teams" | "rounds"> & { draftOrder?: DraftOrderType };
  pool: readonly PoolEntry[];
  /** Players still on the board. */
  board: readonly PoolEntry[];
  picks: readonly RoomPick[];
  /** Starting spots only this position can fill (requiredStarters). */
  need: Record<RosterPosition, number>;
  have: Record<RosterPosition, number>;
  profile: Pick<CpuModeProfile, "patience" | "runTrigger">;
  isTePremium: boolean;
  /** Share of the back, receiver and flex spots still open. They are why anyone waits. */
  wideOpen: number;
  weights: Pick<
    CpuWeights,
    | "tePremiumStarShare" | "starLead" | "waitLeft" | "waitRounds" | "waitRoundsOneSpot"
    | "runPull" | "runTurnsAt" | "roomPatienceSpread"
  >;
}

interface PositionRead {
  /** Worth to hold back before the player himself is looked at, 0 to 1. */
  hold: number;
  /** How far a run has gone past the point where teams let it go by, 0 to 1. */
  turned: number;
  calm: number;
  lateBy: number;
  /** What the middle starter in a league of STAR_LEAGUE teams is worth. */
  typical: number;
  /** Values of the healthy ones left. */
  left: number[];
  /** How many of them should go before the team picks again. */
  gone: number;
}

/** Halfway between his rank and his ADP. */
const priceOf = ({ overallRank, adp }: PlayerEntry) => (overallRank + (adp ?? overallRank)) / 2;

/** The share of a player's worth the team keeps in mind now. 1 holds nothing back. */
export function patienceOf(input: PatienceInput): (entry: PoolEntry) => number {
  const { roomId, seat, pickNo, settings, pool, board, picks, need, have, profile, weights } = input;
  const { teams } = settings;
  const starShare = input.isTePremium ? weights.tePremiumStarShare : 1;
  if (profile.patience === 0 && starShare === 1) return () => 1;

  /** 0 for an ordinary starter, 1 for a star. */
  const starOf = (value: number, typical: number) =>
    typical > 0 ? within((value / typical - (weights.starLead - STAR_FADE)) / STAR_FADE) : 0;

  /** The seats that pick before this team does again. Empty after its last pick. */
  const seatsBetween = () => {
    const order = settings.draftOrder ?? "snake";
    const made = new Set(picks.map((pick) => pick.pickNo));
    const next = nextPickNoForSeat(seat, pickNo + 1, teams, settings.rounds, order, made) ?? pickNo + 1;
    const seats: number[] = [];
    for (let at = pickNo + 1; at < next; at += 1) if (!made.has(at)) seats.push(seatForRoomPick(at, teams, order));
    return seats;
  };

  const read = (position: "QB" | "TE"): PositionRead => {
    const atPosition = (entry: PoolEntry): entry is PlayerEntry => entry.kind === "player" && entry.position === position;
    const values = pool.flatMap((entry) => (atPosition(entry) ? [entry.value ?? 0] : [])).sort((a, b) => b - a);
    const typical = values[(STAR_LEAGUE * need[position]) / 2 - 1] ?? 0;

    const latest = picks.filter((pick) => pick.pickNo < pickNo).sort((a, b) => b.pickNo - a.pickNo);
    const recent = latest
      .slice(0, teams)
      .flatMap((pick) => (pick.kind === "player" && pick.position === position ? [pick.value ?? 0] : []));
    // A star goes early in every draft. That alone starts no run.
    const inRun = recent.reduce((sum, value) => sum + 1 - starOf(value, typical), 0);
    const { calm, runShift, lateBy } = calmOf(roomId, seat, position, weights.roomPatienceSpread);
    const trigger = Math.max(1, profile.runTrigger + runShift);
    const joined = within((inRun - trigger + 1) / RUN_FULL);
    // Left alone, each pick of a run draws in the next team until all of them have one.
    const other = latest.findIndex((pick) => pick.kind !== "player" || pick.position !== position);
    const inARow = other === -1 ? latest.length : other;
    const turned = profile.patience === 0 ? 0 : within((inARow - weights.runTurnsAt + 1) / TURN_OVER);

    const held = Array<number>(teams + 1).fill(0);
    for (const pick of picks) if (pick.kind === "player" && pick.position === position) held[pick.seat] += 1;
    // The teams in between go on as the last round did, those with a spot open at least.
    const pace = Math.max(1, recent.length) / teams;
    const gone = pace * seatsBetween().filter((other) => held[other] < need[position]).length;

    return {
      hold:
        Math.min(MOST_HELD, profile.patience * calm) *
        within(input.wideOpen / WIDE_ENOUGH) *
        (1 - weights.runPull * joined * (1 - turned)),
      turned,
      calm,
      lateBy,
      typical,
      left: board.flatMap((entry) => (atPosition(entry) && !isOutNow(entry) ? [entry.value ?? 0] : [])),
      gone,
    };
  };

  const known = new Map<string, PositionRead>();
  return (entry) => {
    if (entry.kind !== "player" || entry.value === null) return 1;
    const { position, value } = entry;
    if (position !== "QB" && position !== "TE") return 1;
    let at = known.get(position);
    if (!at) known.set(position, (at = read(position)));

    const rounds = need[position] > 1 ? weights.waitRounds : weights.waitRoundsOneSpot;
    const fallen = within((input.playerPickNo - priceOf(entry) - at.lateBy * teams) / (rounds * at.calm * teams));
    const others = at.left.filter((other) => other >= value * GOOD_ENOUGH).length;
    const comfort = 1 - FEAR * (1 - within((others - at.gone) / weights.waitLeft));
    // Nobody needs a second star. A spare waits like the rest, or the teams that have one take
    // those the others leave.
    const star = have[position] < need[position] ? starOf(value, at.typical) : 0;
    const waiting = (1 - at.hold * comfort * (1 - fallen) * (1 - star)) * (1 - TURN_OFF * at.turned * (1 - star));
    return position === "TE" ? waiting * (1 - star * (1 - starShare)) : waiting;
  };
}
