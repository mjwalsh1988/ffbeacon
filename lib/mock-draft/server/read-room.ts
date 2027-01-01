/**
 * What a browser gets when it opens a mock draft room (plan section 7.3).
 *
 * Owns the snapshot: the room, its teams, picks and chat, and the reader's own list
 * order and queue. It never holds an account id, an email address, or anything from
 * another member's view. The player list is a separate read, the same for everyone.
 *
 * The room row, which holds the version, is read first. Anything newer that slips
 * into the later reads also arrives as an event, and applying it twice changes
 * nothing.
 */

import "server-only";
import { hasPermissionForUser } from "@/lib/permissions/check";
import type { FormatChoice, PoolSnapshot, RoomPick, RoomSettings, Seat } from "../types";
import { openRoom, refuseUnless, type RoomAccess, type RoomCaller } from "./access";
import { readRoomChat, type ChatLine } from "./chat";
import { claimSlot } from "./limits";
import { enterRoom, type MemberView } from "./member-view";
import { memberName, shownName } from "./names";
import { attempt, ok, refuse, type RoomFigures, type RoomResult } from "./results";
import { readFrozenPool } from "./room-pool";
import { readPicks, readRoomFormat, statusOf, toSeat, toSettings } from "./rows";

export interface RoomSnapshot {
  /** The server's time, to correct a wrong device clock. */
  serverNow: string;
  room: RoomFigures & {
    code: string;
    settings: RoomSettings;
    format: FormatChoice;
    rookieClassYear: number | null;
    /** In order from 1.01, once the draft has started. A null has no market value. */
    rookiePickValues: (number | null)[] | null;
    /** The pick "Undo" takes back. Null when no pick is made. */
    lastPickNo: number | null;
    startedAt: string | null;
    completedAt: string | null;
    /** How long chat stays open after completedAt. The server decides; this is for the words on screen. */
    chatAfterFinishMinutes: number;
    /** Null when the owner's account is gone or has no name. */
    ownerName: string | null;
    /** Null when the owner is not drafting. */
    ownerSeat: number | null;
  };
  seats: Seat[];
  picks: RoomPick[];
  /** Oldest first. Removed lines are left out. */
  chat: ChatLine[];
  me: {
    seat: number | null;
    isOwner: boolean;
    /** May pause, resume and close: the owner, or staff who manage rooms. */
    canManage: boolean;
    /** May not write in the chat. */
    muted: boolean;
    /** May remove messages and mute: the owner, or staff who moderate chat. */
    canModerate: boolean;
    /** Sender keys. Null unless canModerate. */
    mutedKeys: string[] | null;
    /**
     * The private live channel to join. It holds the room id. Null when this reader
     * may not listen, so they poll and never learn the id.
     */
    channel: string | null;
    view: MemberView;
  };
}

async function readOwner({
  admin,
  room,
  seats,
  settings,
}: RoomAccess): Promise<{ name: string | null; seat: number | null }> {
  if (room.owner_id === null) return { name: null, seat: null };
  const seat = seats.find((s) => s.member_id === room.owner_id);
  if (seat) return { name: seat.display_name, seat: seat.seat };
  return { name: shownName(await memberName(admin, room.owner_id), settings), seat: null };
}

export function readRoom(caller: RoomCaller, code: unknown): Promise<RoomResult<RoomSnapshot>> {
  return attempt("read room", async () => {
    const opened = await openRoom(caller, code);
    if (!opened.ok) return opened;
    const limited = await claimSlot("read", caller.userId);
    if (limited) return limited;

    const { admin, room, seats, mine, isOwner, settings } = opened.data;
    // The same rule as mock_draft_topic_open in the database.
    const mayListen = !opened.data.removed && (room.watch === "anyone" || isOwner || mine !== null);
    const canManage = isOwner || (await hasPermissionForUser(caller.userId, "mock_draft.manage_rooms"));
    const [format, { picks, lastPickNo }, chat, owner, view] = await Promise.all([
      readRoomFormat(admin, room),
      readPicks(admin, room.id),
      // It leaves the lines out for a reader who may not listen live.
      readRoomChat(opened.data),
      readOwner(opened.data),
      enterRoom(admin, room, caller.userId),
    ]);
    return ok({
      serverNow: new Date().toISOString(),
      room: {
        code: room.share_code,
        version: room.version,
        status: statusOf(room),
        currentPickNo: room.current_pick_no,
        deadlineAt: room.pick_deadline_at,
        pausedRemainingMs: room.paused_remaining_ms,
        settings: toSettings(room),
        format,
        rookieClassYear: room.rookie_class_year,
        rookiePickValues: room.rookie_pick_values,
        lastPickNo,
        startedAt: room.started_at,
        completedAt: room.completed_at,
        chatAfterFinishMinutes: settings.chat.chatAfterFinishMinutes,
        ownerName: owner.name,
        ownerSeat: owner.seat,
      },
      seats: seats.map(toSeat),
      picks,
      chat: chat.lines,
      me: {
        seat: mine?.seat ?? null,
        isOwner,
        canManage,
        muted: chat.muted,
        canModerate: chat.canModerate,
        mutedKeys: chat.mutedKeys,
        channel: mayListen ? `mock-draft:${room.id}` : null,
        view,
      },
    });
  });
}

/** The frozen player list. The same for everyone in the room, and only while a draft is on. */
export function readRoomPool(caller: RoomCaller, code: unknown): Promise<RoomResult<PoolSnapshot>> {
  return attempt("read pool", async () => {
    const access = await openRoom(caller, code);
    if (!access.ok) return access;
    const { admin, room } = access.data;
    const refusal =
      refuseUnless(room, ["live", "paused"], {
        room_complete: "The draft is finished, so there is no player list.",
      }) ?? (await claimSlot("pool", caller.userId));
    if (refusal) return refusal;
    const pool =await readFrozenPool(admin, room.id);
    // The draft may have ended since the room row was read.
    return pool ? ok({ formatSlug: room.format_slug, ...pool }) : refuse("failed");
  });
}
