/** Test support for the room store, session and shell (MD-T052). Test files only. */

import { DEFAULT_ANNOUNCE_SETTINGS } from "./announce-settings";
import { RANDOM_CPU_PLAN } from "./cpu-modes";
import { roundForPick, seatForRoomPick } from "./order";
import type { RoomSnapshot } from "./server/read-room";
import { buildSyntheticPool, syntheticFormat } from "./test-fixtures";
import {
  savedPickFields,
  type PlayerEntry,
  type PoolSnapshot,
  type RoomEvent,
  type RoomEventName,
  type RoomEventPayloads,
  type RoomPick,
  type RoomSettings,
  type Seat,
} from "./types";

export const CODE = "abcde12345";
export const TOPIC = "mock-draft:11111111-1111-4111-8111-111111111111";
export const NOW = Date.parse("2027-01-05T18:00:00.000Z");
export const at = (ms: number) => new Date(NOW + ms).toISOString();

export const FORMAT = syntheticFormat(true);

export const SETTINGS: RoomSettings = {
  roomName: "Friday mock",
  draftKind: "dynasty-startup",
  formatSlug: FORMAT.slug,
  teams: 10,
  rounds: 10,
  lineup: { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, SUPER_FLEX: 1, K: 0, DEF: 0 },
  draftOrder: "snake",
  seatOrder: "random",
  pickTimerSeconds: 60,
  cpuAutopick: true,
  cpuPickSpeedSeconds: 3,
  rookiePicks: false,
  rookieRounds: 4,
  watch: "anyone",
  chat: true,
};

export const PLAYERS = buildSyntheticPool().filter((entry): entry is PlayerEntry => entry.kind === "player");

export const POOL_SNAPSHOT: PoolSnapshot = {
  formatSlug: FORMAT.slug,
  projectionSource: "test",
  adpAsOf: "2027-01-04",
  capturedAt: at(0),
  entries: PLAYERS,
};

export function seatRow(seat: number, displayName: string | null = null, over: Partial<Seat> = {}): Seat {
  return {
    seat,
    occupant: displayName ? "member" : "computer",
    displayName,
    teamName: `Team ${seat}`,
    badge: null,
    cpuPlan: displayName ? null : RANDOM_CPU_PLAN,
    resolvedCpuPlan: null,
    autopick: false,
    lastSeenAt: null,
    ...over,
  };
}

/** Jo has team 1 and is the reader, Sam has team 2, the computer has the rest. */
export const seatRows = (): Seat[] =>
  Array.from({ length: 10 }, (_, i) => seatRow(i + 1, i === 0 ? "Jo" : i === 1 ? "Sam" : null));

export function pickRow(pickNo: number, over: Partial<RoomPick> = {}): RoomPick {
  return {
    ...savedPickFields(PLAYERS[pickNo - 1]),
    pickNo,
    round: roundForPick(pickNo, 10),
    seat: seatForRoomPick(pickNo, 10, "snake"),
    seq: pickNo,
    pickedAt: at(0),
    madeBy: "member",
    changed: false,
    ...over,
  } as RoomPick;
}

export interface SnapshotOver {
  room?: Partial<RoomSnapshot["room"]>;
  settings?: Partial<RoomSettings>;
  me?: Partial<RoomSnapshot["me"]>;
  view?: Partial<RoomSnapshot["me"]["view"]>;
  seats?: Seat[];
  picks?: RoomPick[];
  chat?: RoomSnapshot["chat"];
  serverNow?: string;
}

/** A live room at pick 1 and version 5, unless told otherwise. */
export function snapshot(over: SnapshotOver = {}): RoomSnapshot {
  return {
    serverNow: over.serverNow ?? new Date().toISOString(),
    room: {
      code: CODE,
      version: 5,
      status: "live",
      currentPickNo: (over.picks?.length ?? 0) + 1,
      deadlineAt: null,
      pausedRemainingMs: null,
      settings: { ...SETTINGS, ...over.settings },
      format: FORMAT,
      rookieClassYear: null,
      rookiePickValues: null,
      lastPickNo: over.picks?.at(-1)?.pickNo ?? null,
      startedAt: at(0),
      completedAt: null,
      chatAfterFinishMinutes: 30,
      ownerName: "Jo",
      ownerSeat: 1,
      ...over.room,
    },
    seats: over.seats ?? seatRows(),
    picks: over.picks ?? [],
    chat: over.chat ?? [],
    me: {
      seat: 1,
      isOwner: true,
      canManage: true,
      muted: false,
      canModerate: true,
      mutedKeys: [],
      channel: TOPIC,
      ...over.me,
      view: {
        memberKey: "key-jo",
        orderId: "values",
        orderFormatSlug: null,
        orderBoardId: null,
        imported: null,
        queue: [],
        announce: DEFAULT_ANNOUNCE_SETTINGS,
        trayStop: null,
        ...over.view,
      },
    },
  };
}

export function event<Name extends RoomEventName>(
  name: Name,
  v: number,
  payload: Partial<Omit<RoomEventPayloads[Name], "v">> = {},
): RoomEvent {
  return { event: name, payload: { v, ...payload } } as unknown as RoomEvent;
}

/** The event for pick `pickNo` of the player with that rank. */
export const pickEvent = (v: number, pickNo: number, over: Partial<RoomEventPayloads["pick"]> = {}) =>
  event("pick", v, {
    pickNo,
    seat: seatForRoomPick(pickNo, 10, "snake"),
    entryId: PLAYERS[pickNo - 1].entryId,
    seq: pickNo,
    pickedAt: at(1000),
    madeBy: "member",
    nextPickNo: pickNo + 1,
    deadlineAt: at(60_000),
    actorName: null,
    ...over,
  });

export const stateEvent = (v: number, over: Partial<RoomEventPayloads["state"]> = {}) =>
  event("state", v, {
    status: "live",
    automatic: false,
    newOwnerSeat: null,
    deadlineAt: null,
    pausedRemainingMs: null,
    lastPickNo: null,
    settings: {},
    actorName: "Jo",
    ...over,
  });

export const chatEvent = (v: number, messageId: string, over: Partial<RoomEventPayloads["chat"]> = {}) =>
  event("chat", v, {
    messageId,
    seat: 2,
    senderKey: "key-sam",
    name: "Sam",
    badge: null,
    text: "Hello",
    sentAt: at(0),
    ...over,
  });
