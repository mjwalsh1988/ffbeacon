/**
 * Who may do what in a mock draft room.
 *
 * Owns finding a room by its share code and the access rules: the feature switch,
 * closed rooms, rooms for drafters only, the room owner, and staff who hold
 * mock_draft.manage_rooms or mock_draft.moderate_chat.
 *
 * The caller has already checked the session and suspension, and passes the
 * verified user id. It never comes from the request.
 *
 * A wrong code and a closed room get the same answer, room_closed.
 *
 * Drafters only: anyone signed in with the link can open the lobby, because that
 * is where a team is taken. After the start only the drafters, the room owner and
 * staff with either permission can open the room. Opening it is all a chat moderator
 * gains here: running the room still needs mock_draft.manage_rooms.
 *
 * Someone the room owner removed is refused in every state of the room, for good.
 * Staff with either permission can still open it, so an owner cannot shut moderation
 * out by removing them. They may look, moderate, and with mock_draft.manage_rooms pause,
 * resume and close. They get no team, chat line, live channel, queue or list order.
 */

import "server-only";
import { hasPermissionForUser } from "@/lib/permissions/check";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MockDraftSettings } from "../settings-rules";
import { memberName, shownName } from "./names";
import { isRemovedFromRoom } from "./removals";
import { ok, refuse, type AdminClient, type RoomRefusal, type RoomResult } from "./results";
import { readRoomRow, readSeatRows, statusOf, type RoomRow, type SeatRow } from "./rows";

export interface RoomCaller {
  /** From the verified session. */
  userId: string;
  /** From one settings read per request. */
  settings: MockDraftSettings;
}

export interface RoomAccess {
  admin: AdminClient;
  userId: string;
  settings: MockDraftSettings;
  room: RoomRow;
  seats: SeatRow[];
  /** The caller's own seat, or null for a watcher. */
  mine: SeatRow | null;
  isOwner: boolean;
  /** The owner removed them. Only staff get this far: they may look, moderate, and with manage_rooms pause, resume and close. */
  removed: boolean;
}

/** The code in a room link. */
export function isRoomCode(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-z]{10}$/.test(value);
}

export async function openRoom(
  caller: RoomCaller,
  code: unknown,
  { toTakeSeat = false }: { toTakeSeat?: boolean } = {},
): Promise<RoomResult<RoomAccess>> {
  if (!caller.settings.feature.enabled) return refuse("feature_off");
  if (!isRoomCode(code)) return refuse("room_closed");
  const admin = createAdminClient();
  const room = await readRoomRow(admin, { code });
  if (!room || statusOf(room) === "closed") return refuse("room_closed");

  const [seats, removed] = await Promise.all([
    readSeatRows(admin, room.id),
    isRemovedFromRoom(admin, room.id, caller.userId),
  ]);
  const mine = seats.find((seat) => seat.member_id === caller.userId) ?? null;
  const isOwner = room.owner_id === caller.userId;
  const allowed =
    !removed && (room.watch === "anyone" || room.status === "lobby" || toTakeSeat || isOwner || mine !== null);
  if (
    !allowed &&
    !(await hasPermissionForUser(caller.userId, "mock_draft.manage_rooms")) &&
    !(await hasPermissionForUser(caller.userId, "mock_draft.moderate_chat"))
  ) {
    return refuse(removed ? "removed_by_owner" : "drafters_only");
  }
  return ok({ admin, userId: caller.userId, settings: caller.settings, room, seats, mine, isOwner, removed });
}

/** openRoom for the room owner alone. */
export async function openOwnRoom(caller: RoomCaller, code: unknown): Promise<RoomResult<RoomAccess>> {
  const access = await openRoom(caller, code);
  if (access.ok && !access.data.isOwner) return refuse("not_owner");
  return access;
}

/** Pause, resume and close: the room owner, or staff who manage rooms. */
export async function openManagedRoom(caller: RoomCaller, code: unknown): Promise<RoomResult<RoomAccess>> {
  const access = await openRoom(caller, code);
  if (!access.ok || access.data.isOwner) return access;
  return (await hasPermissionForUser(caller.userId, "mock_draft.manage_rooms")) ? access : refuse("not_owner");
}

/** Remove chat messages and mute: the room owner, or staff who moderate chat. */
export async function mayModerate({ userId, isOwner }: RoomAccess): Promise<boolean> {
  return isOwner || (await hasPermissionForUser(userId, "mock_draft.moderate_chat"));
}

/**
 * The refusal when the room is not in one of these statuses, from the row already
 * read. It saves work. The database checks again under its lock.
 */
export function refuseUnless(
  room: RoomRow,
  allowed: readonly string[],
  messages: Partial<Record<string, string>> = {},
): RoomRefusal | null {
  if (allowed.includes(room.status)) return null;
  const code = `room_${room.status}` as "room_lobby" | "room_live" | "room_paused" | "room_complete";
  return refuse(code, { message: messages[code] });
}

/**
 * The name events carry for the person acting. A room owner with no name gives
 * nothing, which is read as "The room owner". Staff always give a name, so their
 * action is not put down to the owner.
 */
export async function actorName({ admin, userId, mine, isOwner, settings }: RoomAccess): Promise<string | undefined> {
  if (mine?.display_name) return mine.display_name;
  const name = shownName(await memberName(admin, userId), settings);
  return name ?? (isOwner ? undefined : "FF Beacon staff");
}

/** 16 is the most teams a room can have. The database checks the room's own count. */
export function isSeatNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 16;
}
