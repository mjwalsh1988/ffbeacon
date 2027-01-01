/**
 * The room as one browser holds it (plan 7.2 and 7.3).
 *
 * Owns the rules for changing that copy: a state read replaces it, a live event
 * moves it on by exactly one version, and nothing ever moves it back. An event
 * that cannot be applied on its own asks for a state read instead of guessing.
 * Also owns the figures the screens work out from the room. Pure: no React, no
 * fetch and no timers. room-session.ts does the reading and the waiting.
 */

import type { AnnounceReads, AnnounceRoom } from "./announce-lines";
import type { AnnounceSettings } from "./announce-settings";
import { picksUntilSeat, roundForPick, seatForRoomPick, totalPicks } from "./order";
import type { RoomSnapshot } from "./server/read-room";
import {
  parseEntryId,
  savedPickFields,
  type PoolEntry,
  type RoomEvent,
  type RoomEventPayloads,
  type RoomPick,
  type Seat,
} from "./types";

/** A chat line as the room holds it, whether an event or a state read brought it. */
export type HeldChatLine = RoomSnapshot["chat"][number];

/** What a state read says about the reader, without their own view. */
export type HeldMe = Omit<RoomSnapshot["me"], "view"> & {
  /** A live event said that the room owner removed the reader, which is for good. */
  removed?: true;
};

export interface RoomState {
  room: RoomSnapshot["room"];
  seats: readonly Seat[];
  picks: readonly RoomPick[];
  chat: readonly HeldChatLine[];
  me: HeldMe;
}

/** An event's chat line in the shape the room holds. */
export function holdChatLine(
  line: Omit<RoomEventPayloads["chat"], "v">,
  myKey: string | null,
  sentHere: boolean,
): HeldChatLine {
  const { messageId, seat, senderKey, name, badge, text, sentAt } = line;
  const own = sentHere || (senderKey !== null && senderKey === myKey);
  return { messageId, seat, senderKey, name, badge, text, sentAt, own };
}

export function stateFromSnapshot(snapshot: RoomSnapshot): RoomState {
  const { view: _view, ...me } = snapshot.me;
  return {
    room: snapshot.room,
    seats: snapshot.seats,
    picks: [...snapshot.picks].sort((a, b) => a.pickNo - b.pickNo),
    chat: snapshot.chat,
    me,
  };
}

/** Whether the server sends this reader the chat. Without it an empty list means unknown. */
export const canReadChat = ({ room, me }: Pick<RoomState, "room" | "me">) =>
  room.settings.chat && (me.channel !== null || me.canManage || me.canModerate);

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** Whether two plain values say the same. A missing field counts as undefined. */
function sameContent(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!isObject(a) || !isObject(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) => sameContent(a[key], b[key]));
}

/**
 * `next`, with every part that says the same as before kept as the object it was. A state
 * read comes as all new objects, and a screen part is drawn again for each new one.
 */
export function keepSame<T>(held: T, next: T): T {
  if (sameContent(held, next)) return held;
  if (!isObject(held) || !isObject(next) || Array.isArray(held) || Array.isArray(next)) return next;
  const before: Record<string, unknown> = held;
  return Object.fromEntries(Object.entries(next).map(([key, value]) => [key, keepSame(before[key], value)])) as T;
}

/** The held room after a state read. An older answer changes nothing. */
export function applySnapshot(held: RoomState | null, snapshot: RoomSnapshot): RoomState | null {
  if (held && snapshot.room.version < held.room.version) return null;
  const next = stateFromSnapshot(snapshot);
  return held ? keepSame(held, next) : next;
}

/** Entries by entry id. Every rookie pick shares one id, and the first is enough. */
export function indexEntries(entries: readonly PoolEntry[]): ReadonlyMap<string, PoolEntry> {
  const map = new Map<string, PoolEntry>();
  for (const entry of entries) if (!map.has(entry.entryId)) map.set(entry.entryId, entry);
  return map;
}

export type EventResult =
  /** Seen already. Nothing to do. */
  | { kind: "stale" }
  /** An event is missing, or this one needs data only the server has. Read the room. */
  | { kind: "read" }
  /** Applied. `read` asks for a state read as well, for the parts it cannot tell. */
  | { kind: "applied"; state: RoomState; read: boolean };

export interface EventContext {
  /** Null while the player list is not loaded. */
  entries: ReadonlyMap<string, PoolEntry> | null;
  /** The reader's own key in this room. */
  myKey: string | null;
  /** Messages this browser sent. */
  ownMessageIds: ReadonlySet<string>;
}

const READ: EventResult = { kind: "read" };

function savedFields(entryId: string, entries: EventContext["entries"]) {
  const entry = entries?.get(entryId);
  if (entry) return savedPickFields(entry);
  const parsed = parseEntryId(entryId);
  // A rookie pick keeps only its class, which the id already holds.
  return parsed?.kind === "rookie_pick"
    ? { kind: "rookie_pick" as const, entryId, classYear: parsed.classYear }
    : null;
}

/**
 * The room after one live event. `held` is never changed. Picks, seats and chat
 * apply here; a start, a lobby change and anything incomplete ask for a read.
 */
export function applyEvent(held: RoomState, event: RoomEvent, context: EventContext): EventResult {
  const { room } = held;
  const { v } = event.payload;
  if (!(v > room.version)) return { kind: "stale" };
  // A closed room has nothing left to read, so this one never waits for a gap.
  if (event.event === "state" && event.payload.status === "closed") {
    return {
      kind: "applied",
      read: false,
      state: {
        ...held,
        room: { ...room, version: v, status: "closed", deadlineAt: null, pausedRemainingMs: null },
      },
    };
  }
  if (v !== room.version + 1) return READ;
  const next = (over: Partial<RoomState>, roomOver: Partial<RoomState["room"]> = {}, read = false): EventResult => ({
    kind: "applied",
    read,
    state: { ...held, ...over, room: { ...room, ...roomOver, version: v } },
  });

  switch (event.event) {
    case "pick": {
      const p = event.payload;
      const saved = savedFields(p.entryId, context.entries);
      if (!saved || room.status === "lobby") return READ;
      const pick: RoomPick = {
        ...saved,
        pickNo: p.pickNo,
        round: roundForPick(p.pickNo, room.settings.teams),
        seat: p.seat,
        seq: p.seq,
        pickedAt: p.pickedAt,
        madeBy: p.madeBy,
        changed: false,
      };
      const finished = p.nextPickNo === null;
      return next(
        { picks: [...held.picks.filter((x) => x.pickNo !== p.pickNo), pick].sort((a, b) => a.pickNo - b.pickNo) },
        {
          currentPickNo: p.nextPickNo,
          deadlineAt: p.deadlineAt,
          lastPickNo: p.pickNo,
          ...(finished
            ? { status: "complete" as const, completedAt: p.pickedAt, deadlineAt: null, pausedRemainingMs: null }
            : {}),
        },
      );
    }
    case "pick_changed": {
      const p = event.payload;
      const saved = savedFields(p.newEntryId, context.entries);
      const old = held.picks.find((x) => x.pickNo === p.pickNo);
      if (!saved || !old) return READ;
      const pick: RoomPick = {
        ...saved,
        pickNo: old.pickNo,
        round: old.round,
        seat: old.seat,
        seq: p.seq,
        pickedAt: p.pickedAt,
        madeBy: p.madeBy,
        changed: true,
      };
      return next({ picks: held.picks.map((x) => (x.pickNo === p.pickNo ? pick : x)) });
    }
    case "pick_removed": {
      const p = event.payload;
      if (p.lastPickNo === undefined) return READ;
      const gone = new Set(p.pickNos);
      // When another pick is now on the clock, a state event with its time follows.
      return next(
        { picks: held.picks.filter((x) => !gone.has(x.pickNo)) },
        { currentPickNo: p.currentPickNo, lastPickNo: p.lastPickNo, deadlineAt: p.deadlineAt },
      );
    }
    case "state": {
      const p = event.payload;
      const changesLobby = room.status === "lobby" && (p.status !== "lobby" || Object.keys(p.settings).length > 0);
      if (changesLobby || p.lastPickNo === undefined) return READ;
      const { rookieClassYear, ...settings } = p.settings;
      const handedOver = p.newOwnerSeat !== null;
      // Chat that opens to this reader comes with its history, which only a read has.
      // Applied here, the empty list would stand for it and the history would look new.
      if (!canReadChat(held) && canReadChat({ room: { ...room, settings: { ...room.settings, ...settings } }, me: held.me })) {
        return READ;
      }
      return next(
        handedOver
          ? {
              me: {
                ...held.me,
                isOwner: p.newOwnerSeat === held.me.seat,
                // The read that follows says whether staff rights remain.
                canManage: p.newOwnerSeat === held.me.seat,
                canModerate: p.newOwnerSeat === held.me.seat,
              },
            }
          : {},
        {
          status: p.status,
          deadlineAt: p.deadlineAt,
          pausedRemainingMs: p.pausedRemainingMs,
          lastPickNo: p.lastPickNo,
          settings: { ...room.settings, ...settings },
          ...(rookieClassYear === undefined ? {} : { rookieClassYear }),
          ...(handedOver
            ? {
                ownerSeat: p.newOwnerSeat,
                ownerName: held.seats.find((s) => s.seat === p.newOwnerSeat)?.displayName ?? null,
              }
            : {}),
        },
        handedOver,
      );
    }
    case "seat": {
      const { v: _v, actorName: _actor, action, ...seat } = event.payload;
      // An order change in the lobby moves teams, which one event cannot tell apart
      // from a new name.
      if (action === "edit" && room.status === "lobby") return READ;
      const old = held.seats.find((s) => s.seat === seat.seat);
      if (!old) return READ;
      const lostMine = held.me.seat === seat.seat && seat.occupant === "computer";
      // The owner opening their own team is not a removal.
      const removed = lostMine && action === "open" && !held.me.isOwner;
      // It may be the reader's own, taken in another tab. Only a read can tell.
      const maybeMine = action === "take" && held.me.seat === null;
      return next(
        {
          seats: held.seats.map((s) => (s.seat === seat.seat ? { ...seat, lastSeenAt: old.lastSeenAt } : s)),
          ...(lostMine ? { me: { ...held.me, seat: null, ...(removed ? { removed: true as const } : {}) } } : {}),
        },
        room.ownerSeat === seat.seat ? { ownerSeat: seat.occupant === "member" ? seat.seat : null } : {},
        // Losing the team can take the live channel and the queue away too.
        lostMine || maybeMine,
      );
    }
    case "chat": {
      const { v: _v, ...line } = event.payload;
      if (held.chat.some((x) => x.messageId === line.messageId)) return next({});
      return next({
        chat: [...held.chat, holdChatLine(line, context.myKey, context.ownMessageIds.has(line.messageId))],
      });
    }
    case "chat_removed":
      return next({ chat: held.chat.filter((x) => x.messageId !== event.payload.messageId) });
    default:
      return READ;
  }
}

/** Adds a line the server just saved, unless its event came first. */
export function addChatLine(held: RoomState, line: HeldChatLine): RoomState {
  if (held.chat.some((x) => x.messageId === line.messageId)) return held;
  return { ...held, chat: [...held.chat, line] };
}

const EVENT_NAMES: ReadonlySet<string> = new Set<RoomEvent["event"]>([
  "pick",
  "pick_changed",
  "pick_removed",
  "state",
  "seat",
  "chat",
  "chat_removed",
]);

export const ROOM_EVENT_NAMES = [...EVENT_NAMES] as readonly RoomEvent["event"][];

/** Null unless the message is an event of this room with a usable version. */
export function readEvent(name: string, payload: unknown): RoomEvent | null {
  if (!EVENT_NAMES.has(name) || typeof payload !== "object" || payload === null) return null;
  if (!Number.isInteger((payload as { v?: unknown }).v)) return null;
  return { event: name, payload } as unknown as RoomEvent;
}

// ---------------------------------------------------------------------------
// What the screens work out from the room
// ---------------------------------------------------------------------------

export interface RoomTurn {
  /** The pick on the clock. Null in the lobby and once the draft is over. */
  pickNo: number | null;
  /** The team on the clock. Null when no team is. */
  seat: Seat | null;
  totalPicks: number;
  /** Picks before the reader is up, 0 on their turn. Null with no pick left or no team. */
  picksUntilMine: number | null;
}

export function roomTurn(state: RoomState): RoomTurn {
  const { room, seats, picks, me } = state;
  const { teams, rounds, draftOrder } = room.settings;
  const running = room.status === "live" || room.status === "paused";
  const pickNo = running ? room.currentPickNo : null;
  const total = totalPicks(teams, rounds);
  if (pickNo === null) return { pickNo: null, seat: null, totalPicks: total, picksUntilMine: null };
  const onClock = seatForRoomPick(pickNo, teams, draftOrder);
  const made = new Set(picks.map((pick) => pick.pickNo));
  return {
    pickNo,
    seat: seats.find((s) => s.seat === onClock) ?? null,
    totalPicks: total,
    picksUntilMine: me.seat === null ? null : picksUntilSeat(me.seat, pickNo, teams, rounds, draftOrder, made),
  };
}

/** The latest pick by commit order, which undo and a changed pick can move. */
export function latestPick(picks: readonly RoomPick[]): RoomPick | null {
  return picks.reduce<RoomPick | null>((last, pick) => (last && last.seq > pick.seq ? last : pick), null);
}

/** Teams held by a computer, which a person may take while the draft is on. */
export function openTeams(seats: readonly Seat[]): Seat[] {
  return seats.filter((s) => s.occupant === "computer").sort((a, b) => a.seat - b.seat);
}

export function teamNameOf(seats: readonly Seat[], seat: number): string {
  return seats.find((s) => s.seat === seat)?.teamName ?? `Team ${seat}`;
}

export interface AnnounceInput {
  settings: AnnounceSettings;
  chatViewOpen: boolean;
  ownMessageIds: ReadonlySet<string>;
  myKey: string | null;
  mutedKeys: ReadonlySet<string>;
  msLeft: number | null;
  /** Null to say nothing about steals. */
  adp?: ReadonlyMap<string, number> | null;
  /** Null while the pool is not here. */
  reads?: AnnounceReads | null;
}

/** The room as announce-lines.ts reads it. */
export function announceRoom(state: RoomState, input: AnnounceInput): AnnounceRoom {
  const { room } = state;
  return {
    settings: input.settings,
    mySeat: state.me.seat,
    isOwner: state.me.isOwner,
    seats: state.seats,
    picks: state.picks,
    teams: room.settings.teams,
    rounds: room.settings.rounds,
    draftOrder: room.settings.draftOrder,
    pickTimerSeconds: room.settings.pickTimerSeconds,
    msLeft: input.msLeft,
    cpuAutopick: room.settings.cpuAutopick,
    status: room.status,
    chatViewOpen: input.chatViewOpen,
    ownMessageIds: input.ownMessageIds,
    myKey: input.myKey,
    mutedKeys: input.mutedKeys,
    lineup: room.settings.lineup,
    adp: input.adp,
    reads: input.reads,
  };
}

/** Time left on the pick now, by the server's clock. Null with no timer. */
export function msLeftNow(state: RoomState, serverOffsetMs: number, now = Date.now()): number | null {
  const { deadlineAt, pausedRemainingMs, status } = state.room;
  if (status === "paused") return pausedRemainingMs;
  const end = deadlineAt === null ? Number.NaN : Date.parse(deadlineAt);
  return status === "live" && Number.isFinite(end) ? Math.max(0, end - now - serverOffsetMs) : null;
}
