/**
 * How a mock draft room answers.
 *
 * Owns the result type every room service function returns, the plain sentence
 * for every refusal, and the one place that calls a mock draft database function
 * and reads its answer. A refusal is normal and safe to show. "failed" means a
 * read or write broke: it is logged here and never stands in for an empty answer.
 *
 * Nothing in a result is an account id or an email address.
 */

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { RoomSettingsError } from "../settings";
import { ROOM_STATUSES, type RoomStatus } from "../types";

export type AdminClient = SupabaseClient<Database>;

/** Refusals the database functions answer with. */
const DATABASE_MESSAGES = {
  room_closed: "This room is closed. The room owner closed it, or the link is wrong.",
  room_lobby: "The draft has not started yet.",
  room_live: "The draft has already started.",
  room_paused: "The draft is paused.",
  room_complete: "The draft is finished, so it can no longer change.",
  pick_moved: "The draft has moved on to another pick.",
  not_your_turn: "It is not your turn yet.",
  not_your_seat: "That is not your team.",
  not_owner: "Only the room owner can do that.",
  not_due: "There is still time left on this pick.",
  player_taken: "That player was just taken. Pick someone else.",
  entry_not_in_room: "That player is not in this draft.",
  no_rookie_picks_left: "Every rookie pick has been taken.",
  pick_not_made: "That pick has not been made.",
  unchanged: "That is already how it is set.",
  no_pool: "The draft did not start. Try again.",
  seat_empty: "Nobody has that team.",
  already_seated: "You already have a team in this room.",
  seat_not_found: "This room does not have that team.",
  seat_taken: "Someone just took that team. Pick another.",
  settings_moved: "The room settings changed while the draft was starting. Start it again.",
  seat_moved: "Someone else has that team now. Look again and pick who gets the room.",
  too_many_people: "More people have a team than that. Ask someone to leave their team, or keep more teams.",
  bad_order: "The team order was not complete. Try again.",
  chat_off: "Chat is off in this room.",
  chat_closed: "Chat is closed for this draft. Your message was not sent.",
  not_in_room: "You are not in this room. Open the link again.",
  muted: "You are muted in this room. You can still draft.",
  removed_by_owner: "The room owner removed you from this room.",
  duplicate_message: "That message was already sent.",
  message_not_found: "That message is already gone.",
} as const;

/** Refusals decided in the room service, before the database is asked. */
const SERVICE_MESSAGES = {
  feature_off: "Mock drafts are switched off right now. Check back soon.",
  drafters_only: "This room is for drafters only. The room owner turned off watching.",
  invalid_input: "That request was not in the right form. Refresh the page and try again.",
  too_many_rooms: "You already have too many open rooms. Close one to start another.",
  rate_limited: "You are doing that too quickly. Wait a few seconds and try again.",
  /** create-room.ts puts the minutes in when it can read them. */
  create_limit: "You have reached the hourly limit on new rooms. You can create a room again within an hour.",
  starting: "The draft is already starting.",
  no_choice: "The computer has nobody it may pick for this team. Pick for them yourself.",
  name_needed: "Enter a name.",
  name_not_allowed: "That name cannot be used. Try another.",
  filtered: "That message has a word we do not allow. Change it and send again.",
  boards_members_only: "Your own rankings and staff rankings in a mock draft are part of Beacon Plus.",
  board_not_found: "That ranking board is no longer available. Pick another.",
  failed: "That did not work. Nothing changed. Try again.",
} as const;

export type DatabaseRefusal = keyof typeof DATABASE_MESSAGES;
export type RefusalCode = DatabaseRefusal | keyof typeof SERVICE_MESSAGES;
export type RefusalMessages = Partial<Record<RefusalCode, string>>;

/** The room as it stands after a call, so a browser can catch up at once. */
export interface RoomFigures {
  version: number;
  status: RoomStatus;
  currentPickNo: number | null;
  deadlineAt: string | null;
  pausedRemainingMs: number | null;
}

/** What a change to a room answers. The last five are set only where they apply. */
export interface RoomChange extends RoomFigures {
  pickNo: number | null;
  seq: number | null;
  pickedAt: string | null;
  seat: number | null;
  /** The caller's own key in this room, after taking a seat. */
  memberKey: string | null;
}

export interface OpenRoomLink {
  code: string;
  name: string;
}

export interface RoomRefusal {
  ok: false;
  code: RefusalCode;
  /** Plain words, safe to show the member. */
  message: string;
  /** The room after a refused change, when the database was asked. */
  room: RoomFigures | null;
  /** One entry per setting that was refused. */
  errors?: RoomSettingsError[];
  /** With too_many_rooms: the member's open rooms. */
  openRooms?: OpenRoomLink[];
}

export type RoomResult<T> = { ok: true; data: T } | RoomRefusal;

export function ok<T>(data: T): { ok: true; data: T } {
  return { ok: true, data };
}

export function refuse(
  code: RefusalCode,
  extra: { message?: string; room?: RoomFigures | null; errors?: RoomSettingsError[]; openRooms?: OpenRoomLink[] } = {},
): RoomRefusal {
  const message = extra.message ?? { ...DATABASE_MESSAGES, ...SERVICE_MESSAGES }[code];
  return { ok: false, code, room: null, ...extra, message };
}

/** Runs one service call. Anything thrown becomes "failed" and is logged. */
export async function attempt<T>(label: string, run: () => Promise<RoomResult<T>>): Promise<RoomResult<T>> {
  try {
    return await run();
  } catch (error) {
    console.error(`[mock draft] ${label} failed`, error);
    return refuse("failed");
  }
}

type DatabaseResult = Database["public"]["CompositeTypes"]["mock_draft_result"];
type Functions = Database["public"]["Functions"];

/** The functions that answer with one mock_draft_result. */
export type RoomFunction =
  | "mock_draft_commit_pick"
  | "mock_draft_change_pick"
  | "mock_draft_remove_picks"
  | "mock_draft_set_state"
  | "mock_draft_claim_seat"
  | "mock_draft_vacate_seat"
  | "mock_draft_set_autopick"
  | "mock_draft_edit_seat"
  | "mock_draft_order_seats"
  | "mock_draft_edit_lobby"
  | "mock_draft_post_message"
  | "mock_draft_remove_message"
  | "mock_draft_set_mute"
  | "mock_draft_heartbeat";

type ArgsOf<Name extends RoomFunction> = Functions[Name]["Args"];

/** Rare: this call and the deletion of a member's account waited for each other. */
function isDeadlock(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "40P01";
}

function isDatabaseRefusal(status: string): status is DatabaseRefusal {
  return Object.hasOwn(DATABASE_MESSAGES, status);
}

function toFigures(row: DatabaseResult): RoomFigures | null {
  const status = ROOM_STATUSES.find((known) => known === row.room_status);
  // Null when there is no such room.
  if (!status || row.version === null) return null;
  return {
    version: row.version,
    status,
    currentPickNo: row.current_pick_no,
    deadlineAt: row.deadline_at,
    pausedRemainingMs: row.paused_remaining_ms,
  };
}

/**
 * Calls a room function. An error, an empty answer or a status this file does not
 * know is "failed". `messages` replaces the usual sentence where the action has a
 * better one.
 */
export async function callRoom<Name extends RoomFunction>(
  admin: AdminClient,
  name: Name,
  args: ArgsOf<Name>,
  messages: RefusalMessages = {},
): Promise<RoomResult<RoomChange>> {
  let { data, error } = await admin.rpc(name as never, args as never);
  // Postgres undid everything, so the same call is safe to send again.
  if (isDeadlock(error)) ({ data, error } = await admin.rpc(name as never, args as never));
  if (error) {
    console.error(`[mock draft] ${name} failed`, (error as { code?: string }).code, (error as { message: string }).message);
    return refuse("failed");
  }
  const row = data as DatabaseResult | null;
  const room = row ? toFigures(row) : null;
  if (row?.status === "ok" && room) {
    return ok({
      ...room,
      pickNo: row.pick_no,
      seq: row.seq,
      pickedAt: row.picked_at,
      seat: row.seat,
      memberKey: row.member_key,
    });
  }
  // One answer for a closed room and one that never was, so a guessed code learns nothing.
  if (row?.status === "room_not_found" || row?.status === "room_closed") return refuse("room_closed");
  if (row?.status && isDatabaseRefusal(row.status)) {
    return refuse(row.status, { room, message: messages[row.status] });
  }
  console.error(`[mock draft] ${name} gave an answer that is not known`, row?.status);
  return refuse("failed", { room });
}
