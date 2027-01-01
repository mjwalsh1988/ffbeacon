/**
 * Pausing, resuming, changing and closing a mock draft room (plan sections 8.5,
 * 12.6 and 14).
 *
 * Owns who may use each control. The room owner may use all of them. Staff who hold
 * mock_draft.manage_rooms may pause, resume and close. pauseUnattended and
 * closeUnattended are for the worker and the cleanup job only: they take a room id
 * and check no person, so a route a browser can reach must never call them.
 */

import "server-only";
import { randomUUID } from "node:crypto";
import type { Json } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateLiveSettings } from "../settings";
import {
  actorName,
  isSeatNumber,
  openManagedRoom,
  openOwnRoom,
  refuseUnless,
  type RoomAccess,
  type RoomCaller,
} from "./access";
import { readOpenRooms } from "./create-room";
import { claimSlot } from "./limits";
import {
  attempt,
  callRoom,
  refuse,
  type AdminClient,
  type RefusalMessages,
  type RoomChange,
  type RoomResult,
} from "./results";
import { deletePool } from "./room-pool";

type StateAction = "pause" | "resume" | "close" | "settings" | "reset_clock" | "hand_over";

/** How long nobody has to be there before a room with computer picking off pauses (plan 8.4). */
export const UNATTENDED_PAUSE_SECONDS = 30 * 60;

async function setState(
  opened: RoomResult<RoomAccess>,
  action: StateAction,
  allowed: readonly string[],
  messages: RefusalMessages,
  options: NonNullable<Json> = {},
  /** Set when the caller has checked the status and claimed the slot itself. */
  claimed = false,
): Promise<RoomResult<RoomChange>> {
  if (!opened.ok) return opened;
  const { admin, room, userId } = opened.data;
  const refusal = claimed ? null : (refuseUnless(room, allowed, messages) ?? (await claimSlot("action", userId)));
  if (refusal) return refusal;
  const result = await callRoom(
    admin,
    "mock_draft_set_state",
    {
      p_room_id: room.id,
      p_action: action,
      p_actor_id: userId,
      p_actor_name: await actorName(opened.data),
      p_options: options,
    },
    messages,
  );
  // A closed room never opens again.
  if (result.ok && action === "close") await deletePool(admin, room.id);
  return result;
}

const DONE = "The draft is already finished.";

export function pauseRoom(caller: RoomCaller, code: unknown): Promise<RoomResult<RoomChange>> {
  return attempt("pause room", async () =>
    setState(await openManagedRoom(caller, code), "pause", ["live"], {
      room_paused: "The draft is already paused.",
      room_complete: DONE,
    }),
  );
}

/** Tick the room after an ok answer. */
export function resumeRoom(caller: RoomCaller, code: unknown): Promise<RoomResult<RoomChange>> {
  return attempt("resume room", async () =>
    setState(await openManagedRoom(caller, code), "resume", ["paused"], {
      room_live: "The draft is already running.",
      room_complete: DONE,
    }),
  );
}

export function closeRoom(caller: RoomCaller, code: unknown): Promise<RoomResult<RoomChange>> {
  return attempt("close room", async () =>
    setState(await openManagedRoom(caller, code), "close", ["lobby", "live", "paused"], {
      room_complete: "The draft is finished, so its results stay.",
    }),
  );
}

/**
 * The timer, computer picking and computer speed, in the lobby or while paused.
 * editLobby changes everything else, before the start.
 */
export function changeLiveSettings(
  caller: RoomCaller,
  code: unknown,
  input: unknown,
): Promise<RoomResult<RoomChange>> {
  return attempt("change live settings", async () => {
    const checked = validateLiveSettings(input);
    if (!checked.ok) return refuse("invalid_input", { message: checked.errors[0]?.message, errors: checked.errors });
    const messages = { room_live: "Pause the draft first.", room_complete: DONE };
    return setState(await openOwnRoom(caller, code), "settings", ["lobby", "paused"], messages, {
      ...checked.changes,
    });
  });
}

export function resetClock(caller: RoomCaller, code: unknown): Promise<RoomResult<RoomChange>> {
  return attempt("reset clock", async () =>
    setState(await openOwnRoom(caller, code), "reset_clock", ["live", "paused"], { room_complete: DONE }),
  );
}

/**
 * Makes the member in that seat the room owner. `displayName` is the name the
 * owner's screen showed there, so the room cannot go to someone who just sat down.
 * Refused when that member already has as many open rooms as one member may have,
 * with nothing about which rooms those are. Two hand-overs at the same instant can
 * both pass, because the count is not inside the database function.
 */
export function handOverRoom(
  caller: RoomCaller,
  code: unknown,
  input: { seat: unknown; displayName: unknown },
): Promise<RoomResult<RoomChange>> {
  return attempt("hand over room", async () => {
    const { seat, displayName } = input;
    if (!isSeatNumber(seat)) return refuse("seat_not_found");
    if (typeof displayName !== "string" || !displayName) return refuse("invalid_input");
    const messages = { unchanged: "You are already the room owner.", room_complete: DONE };
    const allowed = ["lobby", "live", "paused"];
    const opened = await openOwnRoom(caller, code);
    if (!opened.ok) return opened;
    const { admin, room, seats, settings } = opened.data;
    const refusal = refuseUnless(room, allowed, messages) ?? (await claimSlot("action", caller.userId));
    if (refusal) return refusal;
    const receiver = seats.find((s) => s.seat === seat)?.member_id;
    if (receiver && receiver !== caller.userId) {
      const most = settings.limits.openRoomsPerMember;
      if ((await readOpenRooms(admin, receiver, most)).length >= most) {
        return refuse("too_many_rooms", {
          message: "That person already has as many open rooms as one member may have.",
        });
      }
    }
    return setState(opened, "hand_over", allowed, messages, { seat, displayName }, true);
  });
}

async function setUnattended(
  roomId: string,
  action: "pause" | "close",
  idleSeconds: number,
): Promise<RoomResult<RoomChange>> {
  const admin = createAdminClient();
  const messages = { not_due: "Someone has been in the room since." };
  const args = { p_room_id: roomId, p_action: action, p_automatic: true, p_options: { idleSeconds } };
  const result = await callRoom(admin, "mock_draft_set_state", args, messages);
  if (result.ok && action === "close") await deletePool(admin, roomId);
  return result;
}

/**
 * Worker only: pauses a live room because nobody is there. not_due means someone was
 * seen inside `idleSeconds`.
 */
export function pauseUnattended(
  roomId: string,
  idleSeconds: number = UNATTENDED_PAUSE_SECONDS,
): Promise<RoomResult<RoomChange>> {
  return attempt("pause unattended room", () => setUnattended(roomId, "pause", idleSeconds));
}

/**
 * Cleanup job only: closes a lobby or paused room nobody came back to. Pass the time
 * from the settings, hours times 3600: retention.pausedRoomHours for a paused room
 * (72 hours by default), limits.lobbyIdleHours for a lobby. not_due means it was used
 * since.
 */
export function closeUnattended(roomId: string, idleSeconds: number): Promise<RoomResult<RoomChange>> {
  return attempt("close unattended room", () => setUnattended(roomId, "close", idleSeconds));
}

/**
 * A system line in the chat. Name a team by its number, never a person, so no name
 * outlives an account. 280 characters at most.
 */
export function postSystemLine(admin: AdminClient, roomId: string, text: string): Promise<RoomResult<RoomChange>> {
  return callRoom(admin, "mock_draft_post_message", { p_room_id: roomId, p_message_id: randomUUID(), p_body: text });
}
