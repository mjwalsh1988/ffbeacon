/**
 * What a mock draft room says out loud (plan 12.5, design spec 13.2).
 *
 * Owns the wording of every spoken line and the rules for which room event, or
 * which difference between two reads of the room, produces which line under a
 * member's settings. Pure: the caller hands over the event and the room as it
 * stands, and passes the lines to the announcer.
 *
 * Speech comes from room events. A chat line with no name is a system line for
 * the screen only and is never spoken, so nothing is heard twice and a room with
 * chat off sounds the same.
 */

import { positionNounMap } from "@/lib/site";
import { NEAR_PICKS, type AnnounceSettings } from "./announce-settings";
import { pickTimerWords, timeLeftWords } from "./clock-words";
import { goneRead, lostLine, openPositions, queueAtRisk, riskLine, supplyRead, takenFromQueue, type ReadRoom } from "./draft-read";
import { picksUntilSeat, seatForRoomPick, totalPicks } from "./order";
import { chosenByPerson, choseIt, rankWords, stealTitle } from "./pick-moment";
import { judgePicks } from "./pick-value";
import { runJustStarted, runWords } from "./position-run";
import { buildTeamRoster } from "./roster";
import { supplyText, supplyWarning, type SupplyPart } from "./supply-level";
import { numberRookiePicks, rookiePickLabel } from "./rookie-picks";
import type {
  DraftOrderType,
  LineupSlots,
  PickTimerSeconds,
  RoomEvent,
  RoomEventPayloads,
  RoomPick,
  RoomStatus,
  Seat,
} from "./types";
import type { DraftPosition } from "@/lib/on-the-clock/board-types";

export type AnnounceChannel = "polite" | "assertive";

/** The parts of a normal pick line, kept so waiting picks can be summed up. */
export interface SpokenPick {
  pickNo: number;
  who: string;
  what: string;
  /** How many picks this line stands for. Above 1 it is a summary. */
  count: number;
  /** Ends with "You pick next." */
  nextUp: boolean;
  /** Someone else's steal, which is one word more. */
  steal?: boolean;
}

/**
 * What a line is, which decides how it waits (announce-queue.ts).
 * "turn": whose pick it is now. A newer one replaces it.
 * "clock": a time warning.
 * "next": "You pick next." on its own.
 * "notice": an answer or a room change.
 * "pick": a pick, summed up when several wait.
 * "lost": a pick of a queued player by another team. Several that wait are joined by name.
 * "news": follows the picks it is about.
 * "chat": someone's message.
 * "clear": says nothing. It only takes out waiting lines that are out of date.
 */
export type SpokenKind = "turn" | "clock" | "next" | "notice" | "pick" | "lost" | "news" | "chat" | "clear";

export interface SpokenLine {
  channel: AnnounceChannel;
  kind: SpokenKind;
  text: string;
  pick?: SpokenPick;
  /** A line with a key is spoken at most once in a room. */
  once?: string;
  /** The queued players a "lost" line is about. */
  lost?: readonly string[];
  /** The positions a warning is about. Those said before are left out of it. */
  supply?: readonly SupplyPart[];
  /** Kinds of waiting line this one makes out of date. */
  clears?: readonly SpokenKind[];
  /** The messages a chat line stands for, so removed or muted ones can be taken out. */
  chat?: { items: readonly SpokenChatItem[] };
}

export interface SpokenChatItem {
  messageId: string;
  /** The sender's per room key. */
  senderKey: string | null;
}

/** A chat line to be read, as the event or a state read carries it. */
export type SpokenChatSource = Omit<RoomEventPayloads["chat"], "v">;

/** The room as one browser holds it. */
export interface AnnounceRoom {
  settings: AnnounceSettings;
  /** The reader's seat, null for a watcher. */
  mySeat: number | null;
  isOwner: boolean;
  seats: readonly Seat[];
  /** Every made pick. */
  picks: readonly RoomPick[];
  teams: number;
  rounds: number;
  draftOrder: DraftOrderType;
  pickTimerSeconds: PickTimerSeconds;
  /**
   * Time left on the pick now on the clock, by the server's clock. Leave it out
   * or null when unknown or with no timer. A turn message then says the full
   * time.
   */
  msLeft?: number | null;
  /** False means an empty team waits for the owner to pick. */
  cpuAutopick: boolean;
  status: RoomStatus;
  /** True only when Chat is the open view. Chat in the side column is false. */
  chatViewOpen: boolean;
  /**
   * Ids of chat messages the reader sent, which are not read back. The browser
   * makes the id and adds it here before it sends the message.
   */
  ownMessageIds?: ReadonlySet<string>;
  /** The reader's own sender key in this room. */
  myKey?: string | null;
  /** Sender keys whose lines are not read. */
  mutedKeys?: ReadonlySet<string>;
  /** The starting spots. Leave it out to say nothing of a full lineup or a run on a position. */
  lineup?: LineupSlots;
  /**
   * Each player's place by ADP. Null or left out says nothing about steals: the pool is not
   * here yet, or the reader switched pick celebrations off.
   */
  adp?: ReadonlyMap<string, number> | null;
  /** The pool and the reader's queue. Left out or null says nothing of either: the pool is not here yet. */
  reads?: AnnounceReads | null;
}

export interface AnnounceReads extends Pick<ReadRoom, "entries" | "ranked" | "isSuperflex"> {
  /** Entry ids, first pick first. */
  queue: readonly string[];
}

/**
 * The room with one event already applied, and what the event replaced. The one
 * exception is mySeat: for a seat event it is the seat as it was before.
 */
export interface AnnounceContext extends AnnounceRoom {
  previousStatus: RoomStatus;
  previousPicks: readonly RoomPick[];
}

const POSITION_WORDS: Record<DraftPosition, string> = positionNounMap(
  ["QB", "RB", "WR", "TE", "K", "DEF"] as const,
  { short: ["DEF"] },
);

export const FINISHED_LINE = "The draft is finished. Results are ready.";
export const REMOVED_LINE = "The room owner removed you from this room.";

/** Adds the period, unless a name such as "Marvin Harrison Jr." ends with one. */
export function sentence(text: string): string {
  return text.endsWith(".") ? text : `${text}.`;
}

/** A person goes by their name, a computer team by its team name. */
export function seatLabel(seats: readonly Seat[], seat: number): string {
  const found = seats.find((s) => s.seat === seat);
  const name = found?.occupant === "member" ? (found.displayName ?? found.teamName) : found?.teamName;
  return name ?? `Team ${seat}`;
}

/** The lowest pick number with no pick, or null when every pick is made. */
export function currentPickNo(picks: readonly RoomPick[], teams: number, rounds: number): number | null {
  const made = new Set(picks.map((pick) => pick.pickNo));
  for (let pickNo = 1; pickNo <= totalPicks(teams, rounds); pickNo += 1) {
    if (!made.has(pickNo)) return pickNo;
  }
  return null;
}

/** "Ashton Jeanty" or "2027 rookie pick 1.01". */
export function pickedName(pick: RoomPick, picks: readonly RoomPick[], teams: number): string {
  if (pick.kind === "player") return pick.name;
  const number = numberRookiePicks(picks, teams).get(pick.pickNo);
  if (!number) return `${pick.classYear} rookie pick`;
  const [year, label] = rookiePickLabel(pick.classYear, number).split(" ");
  return `${year} rookie pick ${label}`;
}

/** The name, with the position in words for a player, and whether the reader had queued him. */
function pickedWords(pick: RoomPick, room: AnnounceRoom): string {
  const name = pickedName(pick, room.picks, room.teams);
  if (pick.kind !== "player") return name;
  return `${name}, ${POSITION_WORDS[pick.position]}${fromQueue(pick, room) ? ", from your queue" : ""}`;
}

const fromQueue = (pick: RoomPick, room: AnnounceRoom) =>
  takenFromQueue([pick], new Set(room.reads?.queue), room.mySeat).length > 0;

const readRoom = (room: AnnounceRoom, reads: AnnounceReads, picks = room.picks): ReadRoom | null =>
  room.lineup ? { ...reads, picks, teams: room.teams, rounds: room.rounds, draftOrder: room.draftOrder, lineup: room.lineup } : null;

/** Which queued players may not last, for the reader's own turn, when something can be done about it. */
function riskSentence(room: AnnounceRoom): string {
  const { reads, mySeat } = room;
  if (!reads || reads.queue.length === 0 || mySeat === null) return "";
  const read = readRoom(room, reads);
  const names = read ? queueAtRisk(reads.entries, reads.queue, goneRead(read, mySeat).marks).map((entry) => entry.name) : [];
  return names.length > 0 ? ` ${riskLine(names)}` : "";
}

/** A position the reader still needs just got thin. Said once for each position and level. */
function supplyLines(room: AnnounceRoom, before: readonly RoomPick[]): SpokenLine[] {
  const { reads, mySeat } = room;
  const now = reads && readRoom(room, reads);
  if (!now || mySeat === null || room.settings.picks === "off") return [];
  const needed = openPositions(now, mySeat);
  if (needed.size === 0) return [];
  const parts = supplyWarning(supplyRead({ ...now, picks: before }), supplyRead(now), needed);
  return parts.length > 0 ? [{ ...polite(supplyText(parts), "news"), supply: parts }] : [];
}

export function pickLineText({ pickNo, who, what, count, nextUp, steal }: SpokenPick): string {
  const next = `${steal ? " Steal." : ""}${nextUp ? " You pick next." : ""}`;
  const line = sentence(`ick ${pickNo}, ${who}: ${what}`);
  return count > 1 ? `${count} picks made. Latest, p${line}${next}` : `P${line}${next}`;
}

const polite = (text: string, kind: SpokenKind = "notice"): SpokenLine => ({ channel: "polite", kind, text });
const assertive = (text: string, kind: SpokenKind = "notice"): SpokenLine => ({
  channel: "assertive",
  kind,
  text,
});
const finished = (): SpokenLine => ({ ...polite(FINISHED_LINE, "news"), once: "finished" });
const clear = (...clears: SpokenKind[]): SpokenLine => ({ ...polite("", "clear"), clears });
/** Said about a pick that is over once the draft moves or stops. */
const clearTurn = () => clear("turn", "clock", "next");

function picksAway(room: AnnounceRoom, fromPickNo: number): number | null {
  if (room.mySeat === null) return null;
  const made = new Set(room.picks.map((pick) => pick.pickNo));
  return picksUntilSeat(room.mySeat, fromPickNo, room.teams, room.rounds, room.draftOrder, made);
}

function timeSentence({ pickTimerSeconds, msLeft }: AnnounceRoom): string {
  if (pickTimerSeconds === null) return "No time limit.";
  // Zero seconds is never said. The timeout pick is its own line.
  if (msLeft != null && msLeft <= 0) return "";
  // A resumed pick, or one found by a state read, has already used some time.
  const used = msLeft != null && msLeft < (pickTimerSeconds - 2) * 1000;
  return used ? timeLeftWords(msLeft) : `${pickTimerWords(pickTimerSeconds)}.`;
}

/** With picks off, only the reader's own pick is named: nothing else confirms it. */
function lastPickSentence(room: AnnounceRoom, last: RoomPick | undefined): string {
  if (!last || (room.settings.picks === "off" && last.seat !== room.mySeat)) return "";
  return ` ${sentence(`Last pick: ${pickedWords(last, room)}, to ${seatLabel(room.seats, last.seat)}`)}`;
}

/** What more there is to say of a pick on the reader's own team, once, as it is made. */
function ownPickNews(room: AnnounceRoom, pick: RoomPick): string {
  if (pick.seat !== room.mySeat) return "";
  const found = room.adp && choseIt(pick, room.mySeat, room.isOwner) ? judgePicks(room.picks, room.adp).get(pick.pickNo) : undefined;
  const title = stealTitle(found);
  return `${found && title ? ` ${title}. ${rankWords(found)}` : ""}${filledLineup(room, pick) ? " Your starting lineup is full." : ""}`;
}

/** Whether to add the one word to someone else's pick. The strip on screen goes by the same rule. */
const othersSteal = (room: AnnounceRoom, pick: RoomPick): boolean =>
  Boolean(room.adp) &&
  pick.seat !== room.mySeat &&
  chosenByPerson(pick, room.seats) &&
  stealTitle(judgePicks(room.picks, room.adp!).get(pick.pickNo)) !== null;

/** True when this pick took the last open starting spot. */
function filledLineup(room: AnnounceRoom, pick: RoomPick): boolean {
  if (!room.lineup) return false;
  const own = room.picks.filter((p) => p.seat === pick.seat);
  const open = (picks: readonly RoomPick[]) => buildTeamRoster(room.lineup!, picks).openStarterCount;
  return open(own) === 0 && open(own.filter((p) => p !== pick)) > 0;
}

/** The made pick closest before a pick number. */
function pickBefore(room: AnnounceRoom, pickNo: number): RoomPick | undefined {
  return room.picks
    .filter((pick) => pick.pickNo < pickNo)
    .reduce<RoomPick | undefined>((best, pick) => (!best || pick.pickNo > best.pickNo ? pick : best), undefined);
}

/** True while the computer is picking for the reader's own team. */
function onAutopick(room: AnnounceRoom): boolean {
  return room.cpuAutopick && room.seats.some((s) => s.seat === room.mySeat && s.autopick);
}

/** Whether the reader makes this pick: for themselves, or as owner for an empty team. */
function turnFor(room: AnnounceRoom, pickNo: number): "me" | "empty_team" | null {
  const seat = seatForRoomPick(pickNo, room.teams, room.draftOrder);
  if (seat === room.mySeat) return onAutopick(room) ? null : "me";
  const empty = room.seats.find((s) => s.seat === seat)?.occupant === "computer";
  return room.isOwner && !room.cpuAutopick && empty ? "empty_team" : null;
}

/**
 * The turn message for a pick now on the clock, or nothing when the reader does
 * not make that pick.
 */
function turnLine(
  room: AnnounceRoom,
  pickNo: number,
  /** The pick that was made just now, whose own line this message replaces. */
  justMade?: RoomPick,
): SpokenLine | null {
  const last = justMade ?? pickBefore(room, pickNo);
  const turn = turnFor(room, pickNo);
  if (turn === null) return null;
  // Back to back picks: the reader's own first pick is confirmed here, before the next turn.
  const mine = justMade !== undefined && justMade.seat === room.mySeat && pickedByReader(room, justMade);
  const drafted = mine
    ? `${sentence(`You drafted ${pickedName(justMade, room.picks, room.teams)}`)}${ownPickNews(room, justMade)} `
    : "";
  // A warning about the pick is kept as a line of its own, and says the rest there.
  const news = !mine && justMade && justMade.madeBy !== "timer" ? ownPickNews(room, justMade) : "";
  const lastPick = mine ? "" : `${lastPickSentence(room, last)}${news}`;
  if (turn === "me") {
    const time = timeSentence(room);
    return assertive(`${drafted}You are on the clock. Pick ${pickNo}.${time && ` ${time}`}${riskSentence(room)}${lastPick}`, "turn");
  }
  const team = seatLabel(room.seats, seatForRoomPick(pickNo, room.teams, room.draftOrder));
  return assertive(`${drafted}${team} is on the clock. You pick for them. Pick ${pickNo}.${lastPick}`, "turn");
}

/** The turn message for the pick on the clock now, if the draft is running. */
function turnNow(room: AnnounceRoom, justMade?: RoomPick): SpokenLine | null {
  const pickNo = room.status === "live" ? currentPickNo(room.picks, room.teams, room.rounds) : null;
  return pickNo === null ? null : turnLine(room, pickNo, justMade);
}

/** That line counts to the next one. */
const pickedByReader = (room: AnnounceRoom, pick: RoomPick) => choseIt(pick, room.mySeat, room.isOwner);

/** The line for a pick on the reader's own team, by whoever made it. */
function ownPickLine(room: AnnounceRoom, pick: RoomPick, nextPickNo: number | null, actor: string): SpokenLine {
  const name = pickedName(pick, room.picks, room.teams);
  const news = ownPickNews(room, pick);
  if (pick.madeBy === "timer") return assertive(`Time ran out. ${name} was drafted for you.${news}`);
  if (pick.madeBy === "computer") return polite(`${name} was drafted for you.${news}`);
  if (!pickedByReader(room, pick)) return polite(`${actor} picked ${name} for you.${news}`);
  const after = picksAway(room, nextPickNo ?? totalPicks(room.teams, room.rounds) + 1);
  const again =
    after === null ? "That was your last pick." : `You pick again in ${after} ${after === 1 ? "pick" : "picks"}.`;
  return polite(`${sentence(`You drafted ${name}`)}${news} ${again}`);
}

/** Whether "Read picks aloud" lets a pick line through, this many picks away. */
function readsPicks(room: AnnounceRoom, away: number | null): boolean {
  const { picks } = room.settings;
  return picks === "all" || (picks === "before_mine" && away !== null && away <= NEAR_PICKS);
}

/** The one line for the pick itself, when the next turn message does not say it. */
function madePickLine(
  room: AnnounceRoom,
  pick: RoomPick,
  nextPickNo: number | null,
  actor: string,
): { line: SpokenLine | null; nextUp: boolean } {
  const away = nextPickNo === null ? null : picksAway(room, nextPickNo);
  const nextUp = away === 1;
  // On autopick the reader's own pick is read like any other.
  if (pick.seat === room.mySeat && pick.madeBy !== "computer") {
    const line = ownPickLine(room, pick, nextPickNo, actor);
    return { line, nextUp: nextUp && !pickedByReader(room, pick) };
  }
  // A queued player who is gone is worth hearing at any distance, unless picks are off.
  const lost = room.settings.picks !== "off" && fromQueue(pick, room);
  if (!lost && !readsPicks(room, away)) return { line: null, nextUp };

  const steal = othersSteal(room, pick);
  const spoken: SpokenPick = {
    pickNo: pick.pickNo,
    who: seatLabel(room.seats, pick.seat),
    what: pickedWords(pick, room),
    count: 1,
    nextUp,
    steal,
  };
  const text =
    pick.madeBy === "owner"
      ? sentence(`${actor} picked ${pickedName(pick, room.picks, room.teams)}${lost ? ", from your queue," : ""} for ${spoken.who}`) +
        `${steal ? " Steal." : ""}${nextUp ? " You pick next." : ""}`
      : pickLineText(spoken);
  // A kind of its own, because waiting pick lines are summed up and only the last is named.
  if (lost) return { line: { ...polite(text, "lost"), lost: [pickedName(pick, room.picks, room.teams)] }, nextUp: false };
  return { line: { ...polite(text, "pick"), pick: spoken }, nextUp: false };
}

function reversalLine({ teams, seats, draftOrder }: AnnounceRoom): SpokenLine {
  const first = seatForRoomPick(teams * 2 + 1, teams, draftOrder);
  return polite(`Round 3, third round reversal: ${seatLabel(seats, first)} picks first.`, "news");
}

function pickEventLines(context: AnnounceContext, payload: RoomEventPayloads["pick"]): SpokenLine[] {
  const pick = context.picks.find((p) => p.pickNo === payload.pickNo);
  if (!pick) return [];
  const { nextPickNo } = payload;
  const turn = nextPickNo !== null && context.status === "live" ? turnLine(context, nextPickNo, pick) : null;
  const lines = [clearTurn()];

  const { line, nextUp } = madePickLine(context, pick, nextPickNo, actorOf(context, payload));
  // A turn message names the last pick, so only a warning about it is kept.
  if (line && (!turn || line.channel === "assertive")) lines.push(line);
  if (!turn && nextUp) lines.push(polite("You pick next.", "next"));

  const endOfRoundTwo = context.teams * 2;
  if (
    context.draftOrder === "snake_3rr" &&
    payload.pickNo === endOfRoundTwo &&
    nextPickNo === endOfRoundTwo + 1
  ) {
    lines.push(reversalLine(context));
  }
  // Never on the reader's own turn, when the time is theirs.
  const run = context.lineup && context.settings.picks !== "off" && !turn ? runJustStarted(context.picks) : null;
  if (run && nextPickNo !== null) lines.push(polite(runWords(run), "news"));
  if (turn) lines.push(turn);
  if (nextPickNo !== null) lines.push(...supplyLines(context, context.picks.filter((p) => p !== pick)));
  if (nextPickNo === null) lines.push(finished());
  return lines;
}

function startLines(room: AnnounceRoom): SpokenLine[] {
  const pickNo = currentPickNo(room.picks, room.teams, room.rounds);
  if (pickNo === null) return [];
  const turn = turnFor(room, pickNo);
  if (turn === "me") {
    const time = timeSentence(room);
    return [assertive(`The draft has started. You are on the clock. Pick ${pickNo}.${time && ` ${time}`}`)];
  }
  const you = room.mySeat === null ? "You are watching." : `You are team ${room.mySeat}.`;
  const first = seatLabel(room.seats, seatForRoomPick(pickNo, room.teams, room.draftOrder));
  const start = assertive(sentence(`The draft has started. ${you} Pick ${pickNo}, ${first}`));
  const turnMessage = turnLine(room, pickNo);
  return turnMessage ? [start, turnMessage] : [start];
}

/**
 * Who did it. The reader is "You": as the owner, who alone makes these changes,
 * or by name when it is their own team's switch.
 */
function actorOf(room: AnnounceRoom, { actorName }: { actorName: string | null }): string {
  if (actorName === null) return "The room owner";
  const mine = room.seats.find((s) => s.seat === room.mySeat)?.displayName;
  return room.isOwner || actorName === mine ? "You" : actorName;
}

/** Who, for a line about a seat: "you" or their name. */
const personIn = (room: AnnounceRoom, seat: number) =>
  seat === room.mySeat ? "you" : seatLabel(room.seats, seat);

function statusLines(context: AnnounceContext, payload: RoomEventPayloads["state"]): SpokenLine[] {
  const { status, previousStatus } = context;
  if (status === previousStatus) return [];
  const actor = actorOf(context, payload);
  switch (status) {
    case "complete":
      return [clearTurn(), finished()];
    case "closed":
      return [
        clear("turn", "clock", "next", "pick", "lost"),
        assertive(payload.automatic ? "The room is closed." : `${actor} closed the room.`),
      ];
    case "paused":
      return [clearTurn(), polite(payload.automatic ? "The draft is paused." : `${actor} paused the draft.`)];
    case "live": {
      if (previousStatus === "lobby") return startLines(context);
      const turn = turnNow(context);
      return [clearTurn(), polite("The draft is on again."), ...(turn ? [turn] : [])];
    }
    default:
      return [];
  }
}

function ownerChangeLines(context: AnnounceContext, seat: number | null): SpokenLine[] {
  if (seat === null) return [];
  if (seat !== context.mySeat) return [polite(`${seatLabel(context.seats, seat)} is now the room owner.`)];
  // The new owner may already be picking for an empty team. A status change says it itself.
  const pickNo = currentPickNo(context.picks, context.teams, context.rounds);
  const picksNow =
    context.status === "live" &&
    context.previousStatus === "live" &&
    pickNo !== null &&
    turnFor(context, pickNo) === "empty_team";
  const turn = picksNow ? turnNow(context) : null;
  return [polite("You are now the room owner."), ...(turn ? [turn] : [])];
}

function stateLines(context: AnnounceContext, payload: RoomEventPayloads["state"]): SpokenLine[] {
  const lines = statusLines(context, payload);
  const timer = payload.settings.pickTimerSeconds;
  if (timer !== undefined && context.previousStatus !== "lobby") {
    const actor = actorOf(context, payload);
    lines.push(
      polite(timer === null ? `${actor} turned the clock off.` : `${actor} set the clock to ${pickTimerWords(timer)}.`),
    );
  }
  lines.push(...ownerChangeLines(context, payload.newOwnerSeat));
  return lines;
}

function pickRemovedLines(context: AnnounceContext, payload: RoomEventPayloads["pick_removed"]): SpokenLine[] {
  const actor = actorOf(context, payload);
  const first = Math.min(...payload.pickNos);
  const text =
    payload.action === "rewind" ? `${actor} went back to pick ${first}.` : `${actor} removed pick ${first}.`;
  const turn = context.status === "live" ? turnLine(context, payload.currentPickNo) : null;
  // Waiting pick lines may be about the picks that are gone.
  return [clear("pick", "lost", "turn", "clock", "next"), polite(text), ...(turn ? [turn] : [])];
}

function pickChangedLines(context: AnnounceContext, payload: RoomEventPayloads["pick_changed"]): SpokenLine[] {
  const { pickNo } = payload;
  const pick = context.picks.find((p) => p.pickNo === pickNo);
  if (!pick) return [];
  const old = context.previousPicks.find((p) => p.pickNo === pickNo);
  const from = old ? ` from ${pickedName(old, context.previousPicks, context.teams)}` : "";
  const to = pickedName(pick, context.picks, context.teams);
  return [polite(sentence(`${actorOf(context, payload)} changed pick ${pickNo}${from} to ${to}`), "news")];
}

function seatLines(context: AnnounceContext, payload: RoomEventPayloads["seat"]): SpokenLine[] {
  const { seat, action, autopick } = payload;
  // The turn was left unsaid while the computer had it, so it is said now.
  const back = !autopick && seat === context.mySeat && (action === "autopick" || action === "auto");
  const mine = back ? turnNow(context) : null;
  if (action === "autopick") {
    const actor = actorOf(context, payload);
    const whom = actor === "You" && seat === context.mySeat ? "" : ` for ${personIn(context, seat)}`;
    const line = polite(sentence(`${actor} turned ${autopick ? "on" : "off"} autopick${whom}`));
    return mine ? [line, mine] : [line];
  }
  if (action === "auto" && mine) return [mine];
  if (action === "open" && seat === context.mySeat) {
    return [clearTurn(), assertive(context.isOwner ? "You opened your team. You are watching now." : REMOVED_LINE)];
  }
  if ((action !== "open" && action !== "leave") || seat === context.mySeat || context.status !== "live") return [];
  // The team on the clock lost its person, so the owner may have to pick now.
  const pickNo = currentPickNo(context.picks, context.teams, context.rounds);
  if (pickNo === null || seatForRoomPick(pickNo, context.teams, context.draftOrder) !== seat) return [];
  const turn = turnLine(context, pickNo);
  return turn ? [turn] : [];
}

function chatLines(room: AnnounceRoom, message: SpokenChatSource): SpokenLine[] {
  // A system line. The event it is about is what speaks.
  if (message.name === null) return [];
  const { chat } = room.settings;
  const { messageId } = message;
  const senderKey = message.senderKey ?? null;
  // Never by seat: a team can change hands.
  const own = room.ownMessageIds?.has(messageId) || (senderKey !== null && senderKey === room.myKey);
  const muted = senderKey !== null && room.mutedKeys?.has(senderKey);
  if (own || muted || chat === "off" || (chat === "when_closed" && room.chatViewOpen)) return [];
  return [
    {
      ...polite(`${message.name}: ${message.text}`, "chat"),
      once: `chat:${messageId}`,
      chat: { items: [{ messageId, senderKey }] },
    },
  ];
}

/**
 * The chat lines a state read found, while live updates are down. `before` is
 * the lines this browser already held, or null on the first read, which says
 * nothing. A line the event already spoke is not said again.
 */
export function chatLinesForSnapshot(
  before: readonly SpokenChatSource[] | null,
  after: readonly SpokenChatSource[],
  room: AnnounceRoom,
): SpokenLine[] {
  if (before === null) return [];
  const known = new Set(before.map((message) => message.messageId));
  return after.filter((m) => !known.has(m.messageId)).flatMap((m) => chatLines(room, m));
}

/** The lines one live event produces, in the order to say them. */
export function linesForEvent(event: RoomEvent, context: AnnounceContext): SpokenLine[] {
  switch (event.event) {
    case "pick":
      return pickEventLines(context, event.payload);
    case "pick_changed":
      return pickChangedLines(context, event.payload);
    case "pick_removed":
      return pickRemovedLines(context, event.payload);
    case "state":
      return stateLines(context, event.payload);
    case "seat":
      return seatLines(context, event.payload);
    case "chat":
      return chatLines(context, event.payload);
    default:
      return [];
  }
}

/** Status, seat and owner changes between two reads. */
function snapshotStatusLines(before: AnnounceRoom, after: AnnounceRoom): SpokenLine[] {
  const lines: SpokenLine[] = [];
  const running = after.status === "live" || after.status === "paused";
  if (after.status !== before.status && running) {
    if (after.status === "paused") lines.push(polite("The draft is paused."));
    else if (before.status === "lobby") lines.push(...startLines(after));
    else lines.push(polite("The draft is on again."));
  }
  if (running && before.mySeat !== null && after.mySeat === null) {
    lines.push(assertive("You no longer have a team. You are watching now."));
  }
  if (!before.isOwner && after.isOwner) lines.push(polite("You are now the room owner."));
  return lines;
}

/** Picks that were removed or replaced between two reads. */
function snapshotFixLines(before: AnnounceRoom, after: AnnounceRoom, current: number | null): SpokenLine[] {
  const now = new Map(after.picks.map((pick) => [pick.pickNo, pick]));
  const removed = before.picks.filter((pick) => !now.has(pick.pickNo));
  const changed = before.picks.filter((pick) => (now.get(pick.pickNo)?.seq ?? pick.seq) !== pick.seq);
  const lines: SpokenLine[] = [];
  if (removed.length === 1) lines.push(polite(`Pick ${removed[0].pickNo} was removed.`));
  else if (removed.length > 1) lines.push(polite(`The draft went back to pick ${current}.`));
  if (changed.length === 1) {
    const pick = now.get(changed[0].pickNo)!;
    const what = pickedName(pick, after.picks, after.teams);
    lines.push(polite(sentence(`Pick ${pick.pickNo} is now ${what}, to ${seatLabel(after.seats, pick.seat)}`), "news"));
  } else if (changed.length > 1) {
    lines.push(polite(`${changed.length} picks were changed.`, "news"));
  }
  return lines;
}

/** Picks made between two reads: the reader's own, then one line for the rest. */
function snapshotPickLines(
  before: AnnounceRoom,
  after: AnnounceRoom,
  current: number | null,
  turn: SpokenLine | null,
): SpokenLine[] {
  const known = new Set(before.picks.map((pick) => pick.pickNo));
  const made = after.picks.filter((pick) => !known.has(pick.pickNo)).sort((a, b) => a.seq - b.seq);
  if (made.length === 0) return [];
  const own = made.filter((pick) => pick.seat === after.mySeat);
  const others = made.filter((pick) => pick.seat !== after.mySeat);
  const lines: SpokenLine[] = [];
  let nextUp = current !== null && picksAway(after, current) === 1;

  if (own.length > 1) {
    const latest = own[own.length - 1];
    const name = pickedName(latest, after.picks, after.teams);
    lines.push(
      polite(sentence(`${own.length} picks were made for your team. Latest, pick ${latest.pickNo}: ${name}`)),
    );
  } else if (own.length === 1) {
    const line = ownPickLine(after, own[0], current, "The room owner");
    const inTurn = turn !== null && current !== null && pickBefore(after, current) === own[0];
    if (!inTurn || line.channel === "assertive") lines.push(line);
    if (pickedByReader(after, own[0])) nextUp = false;
  }

  // The latest is named with its own words below, or by the turn message.
  const queued = new Set(after.reads?.queue);
  const lost = after.settings.picks === "off" ? [] : takenFromQueue(others.slice(0, -1), queued, after.mySeat);
  if (lost.length > 0) {
    const names = lost.map((pick) => pick.name);
    lines.push({ ...polite(lostLine(names), "lost"), lost: names });
  }

  // A turn message names the last pick, so the summary would only delay it.
  if (turn) return lines;
  const away = current === null ? null : picksAway(after, current);
  const latest = others[others.length - 1];
  const latestLost = latest !== undefined && after.settings.picks !== "off" && fromQueue(latest, after);
  if (latest && (latestLost || readsPicks(after, away))) {
    const spoken: SpokenPick = {
      pickNo: latest.pickNo,
      who: seatLabel(after.seats, latest.seat),
      what: pickedWords(latest, after),
      count: others.length,
      nextUp,
      steal: othersSteal(after, latest),
    };
    lines.push({ ...polite(pickLineText(spoken), "pick"), pick: spoken });
  } else if (nextUp) {
    lines.push(polite("You pick next.", "next"));
  }
  return lines;
}

/**
 * The lines for a state read (plan 7.3): polling when the channel is down, a
 * version gap, a reconnect or a tab waking. It compares the room as this browser
 * held it with the room as read, and catches up in a few lines: a changed status,
 * the reader's own picks, then the turn message, or one line for the other picks.
 *
 * Pass null for `before` on the first read of a page. Only a turn that is
 * already the reader's is said then. Two equal reads say nothing, so it is safe
 * to call after every poll.
 */
export function linesForSnapshot(before: AnnounceRoom | null, after: AnnounceRoom): SpokenLine[] {
  if (before === null) {
    const turn = turnNow(after);
    return turn ? [turn] : [];
  }
  const statusChanged = before.status !== after.status;
  if (after.status === "closed") {
    return statusChanged ? [clear("turn", "clock", "next", "pick", "lost"), assertive("The room is closed.")] : [];
  }
  if (after.status === "lobby") return [];

  const current = currentPickNo(after.picks, after.teams, after.rounds);
  const currentBefore = currentPickNo(before.picks, before.teams, before.rounds);
  const lines: SpokenLine[] = [];
  const made = new Set(after.picks.map((pick) => pick.pickNo));
  if (before.picks.some((pick) => !made.has(pick.pickNo))) lines.push(clear("turn", "clock", "next", "pick", "lost"));
  else if (statusChanged || current !== currentBefore) lines.push(clearTurn());

  const started = before.status === "lobby" && after.status === "live";
  // The reader's own pick just before this turn is named by the turn message alone, so what
  // there is to say of it goes there, as it does for a live event.
  const last = current === null ? undefined : pickBefore(after, current);
  const ownJustMade =
    last?.seat === after.mySeat && !before.picks.some((pick) => pick.pickNo === last?.pickNo) ? last : undefined;
  const turn = turnNow(after, ownJustMade);
  const turnIsNew =
    before.status !== "live" ||
    current !== currentBefore ||
    (current !== null && turnFor(before, current) !== turnFor(after, current));

  lines.push(...snapshotStatusLines(before, after));
  lines.push(...snapshotFixLines(before, after, current));
  lines.push(...snapshotPickLines(before, after, current, turnIsNew ? turn : null));
  const reversalPick = after.teams * 2 + 1;
  const crossed = current === reversalPick && currentBefore !== null && currentBefore < reversalPick;
  if (after.draftOrder === "snake_3rr" && crossed) lines.push(reversalLine(after));
  // The start line already says whose turn it is.
  if (turn && turnIsNew && !started) lines.push(turn);
  if (!started && current !== null && after.picks.length > before.picks.length) lines.push(...supplyLines(after, before.picks));
  if (statusChanged && after.status === "complete") lines.push(finished());
  return lines;
}

const WARNING_SECONDS = [10, 30] as const;

/** One look at the clock. */
export interface ClockReading {
  /** The pick on the clock. */
  pickNo: number;
  msLeft: number | null;
  pickTimerSeconds: PickTimerSeconds;
  myTurn: boolean;
  status: RoomStatus;
  settings: AnnounceSettings;
}

/** A rise larger than any clock correction: the pick was given its time again. */
const NEW_RUN_MS = 5000;

/**
 * Watches the clock and returns the time warning due at each reading, on the
 * reader's own turn only. Make one per room and pass it every tick.
 *
 * Each warning is said once per pick, also when the clock is corrected or the
 * draft is paused and resumed near the mark. It is said again only when the pick
 * gets its time back: the owner restarted the clock, or a later pick was undone.
 * A warning as long as the timer or longer is skipped. When both were passed at
 * once (a sleeping tab), only the later one is said.
 */
export function createClockWarnings(): (reading: ClockReading) => SpokenLine | null {
  let pickNo: number | null = null;
  let previousMsLeft: number | null = null;
  let run = 0;
  return (reading) => {
    const { msLeft, pickTimerSeconds, settings } = reading;
    if (msLeft === null || pickTimerSeconds === null) return null;
    const samePick = reading.pickNo === pickNo;
    // The first reading of a pick never warns.
    const last = samePick ? previousMsLeft : null;
    if (!samePick || (last !== null && msLeft - last > NEW_RUN_MS)) run += 1;
    pickNo = reading.pickNo;
    previousMsLeft = msLeft;
    if (!settings.clock || !reading.myTurn || reading.status !== "live" || last === null || msLeft <= 0) return null;
    const due = WARNING_SECONDS.find(
      (seconds) => pickTimerSeconds > seconds && last > seconds * 1000 && msLeft <= seconds * 1000,
    );
    if (due === undefined) return null;
    return { ...assertive(`${due} seconds left.`, "clock"), once: `clock-${pickNo}-${run}-${due}` };
  };
}
