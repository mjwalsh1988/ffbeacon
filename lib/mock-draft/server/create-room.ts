/**
 * Making a mock draft room, and changing it in the lobby (plan sections 6 and 14).
 *
 * Owns the open rooms per member limit, the share code, saving the room with one
 * computer seat per team, and the full settings change before the start. The member
 * who makes a room owns it and takes a team from the lobby like anyone else.
 */

import "server-only";
import { randomInt } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { fillCpuPlans } from "../run-again";
import type { RoomSettings } from "../types";
import { actorName, openOwnRoom, refuseUnless, type RoomCaller } from "./access";
import { claimSlot, ROOM_LIMITS } from "./limits";
import {
  attempt,
  callRoom,
  ok,
  refuse,
  type AdminClient,
  type OpenRoomLink,
  type RoomChange,
  type RoomRefusal,
  type RoomResult,
} from "./results";
import { checkRoomInput, classYearFor } from "./room-input";
import { toSettings } from "./rows";

const CODE_CHARACTERS = "0123456789abcdefghijklmnopqrstuvwxyz";
const CODE_LENGTH = 10;
const CODE_TRIES = 3;
const NOT_CREATED = "The room was not created. Your choices are still here. Try again.";

/** From a secure random source, because the link is what lets someone in. */
export function newShareCode(): string {
  return Array.from({ length: CODE_LENGTH }, () => CODE_CHARACTERS[randomInt(CODE_CHARACTERS.length)]).join("");
}

/** The member's rooms that are neither closed nor finished, up to `limit`. */
export async function readOpenRooms(admin: AdminClient, userId: string, limit: number): Promise<OpenRoomLink[]> {
  const { data, error } = await admin
    .from("mock_draft_rooms")
    .select("share_code, name")
    .eq("owner_id", userId)
    .is("closed_at", null)
    .neq("status", "complete")
    .order("last_activity_at", { ascending: false })
    .order("id", { ascending: true })
    .limit(limit);
  if (error) throw new Error(`mock draft open rooms read failed: ${error.message}`);
  return (data ?? []).map((row) => ({ code: row.share_code, name: row.name }));
}

/**
 * The hourly slot. A spent one has its own answer, because waiting a few seconds does
 * not help. The limiter only says yes or no, so the start of the member's own hour is
 * read from its count, under the key claimSlot counts by.
 */
async function claimHourlySlot(admin: AdminClient, userId: string): Promise<RoomRefusal | null> {
  const refused = await claimSlot("create", userId);
  if (refused?.code !== "rate_limited") return refused;
  const { bucket, windowSeconds } = ROOM_LIMITS.create;
  const { data, error } = await admin
    .from("rate_limit_hits")
    .select("window_started_at")
    .eq("bucket", bucket)
    .eq("key", `user:${userId}`)
    .maybeSingle();
  if (error) console.error("[mock draft] create limit count not read", error.message);
  if (!data) return refuse("create_limit");
  const left = Date.parse(data.window_started_at) + windowSeconds * 1000 - Date.now();
  const minutes = Math.max(1, Math.ceil(left / 60_000));
  return refuse("create_limit", {
    message: `You have reached the hourly limit on new rooms. You can create a room again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
  });
}

/** Every setting mock_draft_create_room reads. Null is a value. Left out is a fault. */
export const SENT_SETTINGS = [
  "roomName", "draftKind", "formatSlug", "teams", "rounds", "lineup", "draftOrder", "seatOrder",
  "pickTimerSeconds", "cpuAutopick", "cpuPickSpeedSeconds", "rookiePicks", "rookieRounds",
  "rookieClassYear", "watch", "chat",
] as const satisfies readonly (keyof RoomSettings | "rookieClassYear")[];

/**
 * Saves the room and its teams in one database call, so there is never a room with no
 * teams (0485). The function counts the open rooms too, one call at a time per member.
 * Null when the member is at the limit.
 */
async function saveRoom(
  admin: AdminClient,
  userId: string,
  settings: RoomSettings,
  more: { rookieClassYear: number | null; cpuPlans: string[]; mostOpen: number },
): Promise<{ code: string } | null> {
  const all = { ...settings, rookieClassYear: more.rookieClassYear };
  // The function saves a setting it was not sent as empty and says nothing (0485).
  const missing = SENT_SETTINGS.filter((key) => all[key] === undefined);
  if (missing.length > 0) throw new Error(`mock draft room was not made: no value for ${missing.join(", ")}`);
  const sent = { ...all, lineup: { ...settings.lineup } };
  for (let attemptNo = 1; ; attemptNo += 1) {
    const code = newShareCode();
    const { data, error } = await admin.rpc("mock_draft_create_room", {
      p_owner_id: userId,
      p_share_code: code,
      p_settings: sent,
      p_cpu_plans: more.cpuPlans,
      p_max_open: more.mostOpen,
    });
    if (error) throw new Error(`mock draft room was not made: ${error.message}`);
    if (data === "ok") return { code };
    if (data === "too_many_rooms") return null;
    if (data !== "code_taken" || attemptNo === CODE_TRIES) {
      throw new Error(`mock draft room was not made: the database answered ${data}`);
    }
  }
}

/**
 * `input` is the untrusted settings object from the setup form. It may also hold
 * cpuPlans, the computer modes of a finished draft by team. One that is not offered
 * now is random.
 */
export async function createRoom(caller: RoomCaller, input: unknown): Promise<RoomResult<{ code: string }>> {
  const result = await attempt("create room", async (): Promise<RoomResult<{ code: string }>> => {
    const { userId, settings } = caller;
    if (!settings.feature.enabled) return refuse("feature_off");
    // The check below reads the account and the formats, so a refused form is counted too.
    const counted = await claimSlot("action", userId);
    if (counted) return counted;
    const admin = createAdminClient();
    const checked = await checkRoomInput(admin, userId, settings, input);
    if (!checked.ok) return checked;

    const limited = (await claimSlot("createBurst", userId)) ?? (await claimHourlySlot(admin, userId));
    if (limited) return limited;
    const most = settings.limits.openRoomsPerMember;
    const room = await saveRoom(admin, userId, checked.data, {
      rookieClassYear: classYearFor(checked.data, settings),
      cpuPlans: fillCpuPlans((input as { cpuPlans?: unknown } | null)?.cpuPlans, checked.data),
      mostOpen: most,
    });
    if (!room) {
      return refuse("too_many_rooms", {
        message: `You already have ${most} open room${most === 1 ? "" : "s"}. Close one to start another.`,
        openRooms: await readOpenRooms(admin, userId, most),
      });
    }
    return ok({ code: room.code });
  });
  return !result.ok && result.code === "failed" ? { ...result, message: NOT_CREATED } : result;
}

/**
 * Changes any room setting in the lobby. `input` is untrusted and may hold only the
 * settings that changed. The draft type is fixed. Fewer teams removes empty teams
 * from the end, and moves a person who had one of them to an open team.
 */
export function editLobby(caller: RoomCaller, code: unknown, input: unknown): Promise<RoomResult<RoomChange>> {
  return attempt("edit lobby", async () => {
    if (typeof input !== "object" || input === null || Array.isArray(input)) return refuse("invalid_input");
    const access = await openOwnRoom(caller, code);
    if (!access.ok) return access;
    const { admin, room } = access.data;
    const early = refuseUnless(room, ["lobby"]) ?? (await claimSlot("action", caller.userId));
    if (early) return early;
    const current = toSettings(room);
    const wanted = { ...current, ...input, draftKind: current.draftKind };
    const checked = await checkRoomInput(admin, caller.userId, caller.settings, wanted, current.roomName);
    if (!checked.ok) return checked;
    const { draftKind: _fixed, ...changes } = checked.data;
    return callRoom(admin, "mock_draft_edit_lobby", {
      p_room_id: room.id,
      p_settings: {
        ...changes,
        lineup: { ...changes.lineup },
        rookieClassYear: classYearFor(checked.data, caller.settings),
      },
      p_actor_id: caller.userId,
      p_actor_name: await actorName(access.data),
    });
  });
}
