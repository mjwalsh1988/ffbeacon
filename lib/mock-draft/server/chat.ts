/**
 * Chat in a mock draft room (plan section 13.1).
 *
 * Owns cleaning and checking a message before it is saved, reading the lines a
 * browser may see, and reporting, removing and muting. The database function that
 * saves a line also sends its event, in one transaction.
 *
 * A person is known by senderKey, their random key in this one room, never by an
 * account id. Report and remove name a message. Mute names a message or that key. The
 * server works out who it is.
 *
 * There is one kind of mute: the room owner or a moderator stops a person writing in
 * the room, for everyone. Nobody has a private one. Lines already sent stay readable,
 * and the owner and moderators get the muted keys so their screens can fold those
 * lines and offer to undo it.
 *
 * Chat is open from the lobby until a while after the finish (chatAfterFinishMinutes).
 * The database decides when it closes, by its own clock. Reading, reporting, removing
 * and muting still work after that.
 *
 * Blocked words are literal text, never a pattern. No answer or log says which word
 * matched.
 */

import "server-only";
import { hasPermissionForUser, resolveMemberBadge } from "@/lib/permissions/check";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { scoutFallbackLabel } from "@/lib/user-identity";
import type { MemberBadge } from "@/lib/permissions/badge-styles";
import { chatClosesAt } from "../chat-window";
import type { RoomEventPayloads } from "../types";
import { mayModerate, openRoom, type RoomAccess, type RoomCaller } from "./access";
import { claimSlot } from "./limits";
import { markBack } from "./member-view";
import { isMutedInRoom } from "./mutes";
import { hasBlockedWord, memberName } from "./names";
import {
  attempt,
  callRoom,
  ok,
  refuse,
  type RoomChange,
  type RoomRefusal,
  type RoomResult,
} from "./results";
import { FORMER_MEMBER, toBadge } from "./rows";

/** In UTF-16 units, the way a text field counts. */
export const CHAT_MAX_LENGTH = 280;
export const REPORT_REASON_MAX_LENGTH = 200;
const CHAT_LINES = 100;
const MAX_MUTES = 500;
/** This server and the database may disagree by this much. Inside it the database decides. */
const CLOCK_SLACK_MS = 5000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const LINE_COLUMNS =
  "id, is_system, sender_id, sender_key, sender_seat, sender_name, badge_style, badge_label, body, created_at";

/** A chat line as the live event sends it, plus whether the reader wrote it. */
export type ChatLine = Omit<RoomEventPayloads["chat"], "v"> & { own: boolean };

export interface RoomChat {
  /** Oldest first. Removed lines are left out. */
  lines: ChatLine[];
  /** The reader may not write. */
  muted: boolean;
  /** The room owner, or staff who moderate chat. */
  canModerate: boolean;
  /** Null unless the reader may moderate: nobody else is told who is muted. */
  mutedKeys: string[] | null;
}

interface LineRow {
  id: string;
  is_system: boolean;
  sender_id: string | null;
  sender_key: string | null;
  sender_seat: number | null;
  sender_name: string | null;
  badge_style: string | null;
  badge_label: string | null;
  body: string;
  created_at: string;
}

function toLine(row: LineRow, userId: string): ChatLine {
  return {
    messageId: row.id,
    seat: row.sender_seat,
    senderKey: row.sender_key,
    // A null name means a system line, so a deleted account needs words.
    name: row.is_system ? null : (row.sender_name ?? FORMER_MEMBER),
    badge: toBadge(row.badge_style, row.badge_label),
    text: row.body,
    sentAt: row.created_at,
    own: row.sender_id === userId,
  };
}

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

/** Group 1 is a joiner or selector inside an emoji, which stays. */
const HIDDEN =
  /((?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{FE0F}])\u{200D}(?=\p{Extended_Pictographic})|(?<=\p{Extended_Pictographic})\u{FE0F}|(?<=[0-9#*])\u{FE0F}(?=\u{20E3}))|[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\p{Cs}\p{Co}\u{2800}]/gu;
/** Marks stacked on one letter would draw over the lines near it. */
const EXTRA_MARKS = /(\p{M}{4})\p{M}+/gu;
const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

/**
 * One line of plain text: no control, zero width or text direction characters, and
 * line breaks turned into spaces. "" when nothing readable is left.
 */
export function cleanChatText(input: unknown): string {
  if (typeof input !== "string") return "";
  const text = input
    .normalize("NFC")
    .replace(/[\t\n\v\f\r\u{85}\p{Z}]+/gu, " ")
    .replace(HIDDEN, (_, kept?: string) => kept ?? "")
    .replace(EXTRA_MARKS, "$1")
    .replace(/ {2,}/g, " ")
    .trim();
  return VISIBLE.test(text) ? text : "";
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

/** Whoever may listen to the live channel, and staff. The lobby lets others in to take a team. */
async function mayRead(access: RoomAccess, canModerate: boolean): Promise<boolean> {
  const { room, isOwner, mine, userId } = access;
  if (room.watch === "anyone" || isOwner || mine !== null || canModerate) return true;
  return hasPermissionForUser(userId, "mock_draft.manage_rooms");
}

async function claimChatSlot({ settings, room, userId }: RoomAccess): Promise<RoomRefusal | null> {
  const { messagesPerMember, messagesPerRoom, windowSeconds } = settings.chat;
  let broken = false;
  const onFailure = () => (broken = true);
  const no = (message: string) => refuse(broken ? "failed" : "rate_limited", broken ? {} : { message });
  // The member first, so one who writes too much does not use up the room's share.
  const own = { bucket: "mock-draft-chat", max: messagesPerMember, windowSeconds, sharedKey: `user:${userId}` };
  if (!(await claimRateLimitSlot({ ...own, onFailure }))) {
    return no("You are sending messages quickly. Wait a few seconds.");
  }
  const all = { bucket: "mock-draft-chat-room", max: messagesPerRoom, windowSeconds, sharedKey: `room:${room.id}` };
  if (!(await claimRateLimitSlot({ ...all, onFailure }))) {
    return no("The chat is very busy. Wait a few seconds and send it again.");
  }
  return null;
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

/**
 * The answer for a message id that is already stored, or null when it is free. The
 * sender gets their own line back, so a retry is safe. Anyone else learns nothing.
 */
async function readStored({ admin, room, userId }: RoomAccess, messageId: string): Promise<RoomResult<ChatLine> | null> {
  const { data, error } = await admin
    .from("mock_draft_messages")
    .select(`${LINE_COLUMNS}, room_id, removed_at`)
    .eq("id", messageId)
    .maybeSingle();
  if (error) throw new Error(`mock draft message read failed: ${error.message}`);
  if (!data) return null;
  if (data.room_id !== room.id || data.sender_id !== userId) return refuse("failed");
  if (data.removed_at !== null) return refuse("message_not_found", { message: "That message was removed." });
  return ok(toLine(data, userId));
}

/** The name and badge the room already shows for the sender, or a watcher's own. */
async function readSender(access: RoomAccess): Promise<{ name: string; badge: MemberBadge | null }> {
  const { admin, userId, settings, mine } = access;
  if (mine?.display_name) return { name: mine.display_name, badge: toBadge(mine.badge_style, mine.badge_label) };
  const [name, badge] = await Promise.all([memberName(admin, userId), resolveMemberBadge(userId)]);
  const allowed = name !== null && !hasBlockedWord(name, settings.blockedWords);
  return { name: allowed ? name : scoutFallbackLabel(userId), badge };
}

/**
 * Saves a message and sends it to the room. The browser makes `messageId`, so sending
 * the same message again saves it once. Answers with the saved line.
 *
 * A message with a blocked word answers "filtered", which the browser reads as "change
 * the words".
 */
export function sendMessage(
  caller: RoomCaller,
  code: unknown,
  input: { messageId: unknown; text: unknown },
): Promise<RoomResult<ChatLine>> {
  return attempt("send message", async () => {
    const { messageId } = input;
    if (typeof messageId !== "string" || !UUID.test(messageId)) return refuse("invalid_input");
    const text = cleanChatText(input.text);
    if (!text) return refuse("invalid_input", { message: "Type a message first." });
    if (text.length > CHAT_MAX_LENGTH) {
      return refuse("invalid_input", { message: `Use ${CHAT_MAX_LENGTH} characters or fewer.` });
    }

    const opened = await openRoom(caller, code);
    if (!opened.ok) return opened;
    const access = opened.data;
    const { admin, room, mine, isOwner, settings } = access;
    // Staff the owner removed can read and moderate. Their page stays open, so no 404.
    if (access.removed) {
      return refuse("muted", { message: "The room owner removed you from this room, so you cannot write here." });
    }
    if (!room.chat) return refuse("chat_off");
    if (room.watch === "seated" && !mine && !isOwner) {
      return refuse("not_in_room", { message: "Only people with a team can write in this room." });
    }
    const mutedWords = mine && room.status !== "complete" ? undefined : "You are muted in this room.";
    if (await isMutedInRoom(admin, room, caller.userId)) return refuse("muted", { message: mutedWords });
    // Without the list nobody can say the words are allowed.
    if (settings.blockedWordsUnreadable) {
      return refuse("failed", { message: "Chat is not working right now. Your message was not sent." });
    }

    const stored = await readStored(access, messageId);
    if (stored) return stored;
    const closesAt = chatClosesAt(room.completed_at, settings.chat.chatAfterFinishMinutes);
    if (closesAt !== null && Date.now() >= closesAt + CLOCK_SLACK_MS) return refuse("chat_closed");
    const limited = await claimChatSlot(access);
    if (limited) return limited;
    if (hasBlockedWord(text, settings.blockedWords)) {
      return refuse("filtered");
    }

    const { name, badge } = await readSender(access);
    const sent = await callRoom(
      admin,
      "mock_draft_post_message",
      {
        p_room_id: room.id,
        p_message_id: messageId,
        p_body: text,
        p_sender_id: caller.userId,
        p_sender_name: name,
        // The table keeps a role name too. Only the public label may be shown, so it
        // stands in for both.
        ...(badge ? { p_badge_style: badge.style, p_badge_label: badge.label, p_badge_role_name: badge.label } : {}),
      },
      {
        muted: mutedWords,
        // A finished room lets a newcomer look around but gives them no place in it.
        not_in_room: room.status === "complete" ? "Only people who were in this draft can write here." : undefined,
      },
    );
    // Two copies sent together: the other one was saved.
    if (!sent.ok && sent.code !== "duplicate_message") return sent;
    if (sent.ok && room.status !== "complete") await markBack(access, "chat");
    return (await readStored(access, messageId)) ?? refuse("failed");
  });
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

async function readLines({ admin, room, userId }: RoomAccess): Promise<ChatLine[]> {
  const { data, error } = await admin
    .from("mock_draft_messages")
    .select(LINE_COLUMNS)
    .eq("room_id", room.id)
    .is("removed_at", null)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(CHAT_LINES);
  if (error) throw new Error(`mock draft chat read failed: ${error.message}`);
  return (data ?? []).reverse().map((row) => toLine(row, userId));
}

async function readMutedKeys({ admin, room }: RoomAccess): Promise<string[]> {
  const { data, error } = await admin
    .from("mock_draft_mutes")
    .select("member_key")
    .eq("room_id", room.id)
    .order("created_at", { ascending: false })
    .limit(MAX_MUTES);
  if (error) throw new Error(`mock draft mutes read failed: ${error.message}`);
  return (data ?? []).map((row) => row.member_key);
}

/** The chat part of the room snapshot. The caller has opened the room. Throws on a failed read. */
export async function readRoomChat(access: RoomAccess): Promise<RoomChat> {
  const { admin, room, userId } = access;
  const canModerate = await mayModerate(access);
  // Who may not listen live may not read the lines here either.
  const readable = room.chat && (await mayRead(access, canModerate));
  const [lines, muted, mutedKeys] = await Promise.all([
    readable ? readLines(access) : [],
    isMutedInRoom(admin, room, userId),
    canModerate ? readMutedKeys(access) : null,
  ]);
  return { lines, muted: muted || access.removed, canModerate, mutedKeys };
}

// ---------------------------------------------------------------------------
// Report, remove and mute
// ---------------------------------------------------------------------------

/** Who wrote a message of this room, removed or not. Null when it is not in this room. */
async function readAuthor(
  { admin, room }: RoomAccess,
  messageId: string,
): Promise<{ isSystem: boolean; senderId: string | null } | null> {
  const { data, error } = await admin
    .from("mock_draft_messages")
    .select("is_system, sender_id")
    .eq("room_id", room.id)
    .eq("id", messageId)
    .maybeSingle();
  if (error) throw new Error(`mock draft message read failed: ${error.message}`);
  return data ? { isSystem: data.is_system, senderId: data.sender_id } : null;
}

const NOT_A_MEMBER = "Nobody wrote that message. It came from the room.";

/**
 * Reports a message to staff, with the reporter's own words if they gave any. A second
 * report of the same message by the same member changes nothing and is fine. A removed
 * message can still be reported, so removing one does not hide it from staff.
 */
export function reportMessage(
  caller: RoomCaller,
  code: unknown,
  input: { messageId: unknown; reason?: unknown },
): Promise<RoomResult<{ reported: true }>> {
  return attempt("report message", async () => {
    const { messageId } = input;
    if (typeof messageId !== "string" || !UUID.test(messageId)) return refuse("invalid_input");
    const reason = cleanChatText(input.reason) || null;
    if (reason && reason.length > REPORT_REASON_MAX_LENGTH) {
      return refuse("invalid_input", { message: `Use ${REPORT_REASON_MAX_LENGTH} characters or fewer.` });
    }

    const opened = await openRoom(caller, code);
    if (!opened.ok) return opened;
    const access = opened.data;
    if (!access.room.chat) return refuse("chat_off");
    if (!(await mayRead(access, await mayModerate(access)))) return refuse("not_in_room");
    const limited = await claimSlot("action", caller.userId);
    if (limited) return limited;

    const author = await readAuthor(access, messageId);
    if (!author) return refuse("message_not_found");
    if (author.isSystem) return refuse("invalid_input", { message: NOT_A_MEMBER });
    if (author.senderId === caller.userId) {
      return refuse("invalid_input", { message: "You cannot report your own message." });
    }
    const { error } = await access.admin
      .from("mock_draft_message_reports")
      .upsert(
        { message_id: messageId, reporter_id: caller.userId, reason },
        { onConflict: "message_id,reporter_id", ignoreDuplicates: true },
      );
    if (error) throw new Error(`mock draft report was not saved: ${error.message}`);
    return ok({ reported: true as const });
  });
}

/** Opens the room for its owner or a moderator, and claims a slot. `id` is a message or a room key. */
async function openToModerate(
  caller: RoomCaller,
  code: unknown,
  id: unknown,
): Promise<RoomResult<{ access: RoomAccess; id: string }>> {
  if (typeof id !== "string" || !UUID.test(id)) return refuse("invalid_input");
  const opened = await openRoom(caller, code);
  if (!opened.ok) return opened;
  if (!(await mayModerate(opened.data))) return refuse("not_owner");
  return (await claimSlot("action", caller.userId)) ?? ok({ access: opened.data, id });
}

/**
 * Takes a member's message out of the room for everyone. Staff can still read it if it
 * was reported. A line from the room itself stays: it is the record of what happened.
 */
export function removeMessage(caller: RoomCaller, code: unknown, messageId: unknown): Promise<RoomResult<RoomChange>> {
  return attempt("remove message", async () => {
    const opened = await openToModerate(caller, code, messageId);
    if (!opened.ok) return opened;
    const { access, id } = opened.data;
    const author = await readAuthor(access, id);
    if (!author) return refuse("message_not_found");
    if (author.isSystem) return refuse("invalid_input", { message: "Messages from the room cannot be removed." });
    return callRoom(access.admin, "mock_draft_remove_message", {
      p_room_id: access.room.id,
      p_message_id: id,
      p_actor_id: caller.userId,
    });
  });
}

/** One of the two: a message the person wrote, or their key in this room. */
export interface MuteTarget {
  messageId?: unknown;
  memberKey?: unknown;
}

const NOT_IN_ROOM = "That person is not in this room.";

/** The account behind a room key, or null when nobody in this room has it. */
async function readKeyHolder({ admin, room }: RoomAccess, memberKey: string): Promise<string | null> {
  const { data, error } = await admin
    .from("mock_draft_member_views")
    .select("member_id")
    .eq("room_id", room.id)
    .eq("member_key", memberKey)
    .maybeSingle();
  if (error) throw new Error(`mock draft member read failed: ${error.message}`);
  return data?.member_id ?? null;
}

/** Who to mute, or why nobody can be. */
async function findMuted(access: RoomAccess, id: string, byKey: boolean): Promise<RoomResult<string>> {
  if (byKey) {
    const holder = await readKeyHolder(access, id);
    return holder ? ok(holder) : refuse("not_in_room", { message: NOT_IN_ROOM });
  }
  const author = await readAuthor(access, id);
  if (!author) return refuse("message_not_found");
  if (author.isSystem) return refuse("invalid_input", { message: NOT_A_MEMBER });
  if (author.senderId === null) {
    return refuse("invalid_input", { message: "The person who wrote that is no longer on FF Beacon." });
  }
  return ok(author.senderId);
}

function setMute(
  caller: RoomCaller,
  code: unknown,
  { messageId, memberKey }: MuteTarget,
  muted: boolean,
): Promise<RoomResult<{ muted: boolean }>> {
  return attempt(muted ? "mute member" : "unmute member", async () => {
    const byKey = memberKey !== undefined;
    if (byKey && messageId !== undefined) return refuse("invalid_input");
    const opened = await openToModerate(caller, code, byKey ? memberKey : messageId);
    if (!opened.ok) return opened;
    const { access, id } = opened.data;
    const person = await findMuted(access, id, byKey);
    if (!person.ok) return person;
    if (person.data === caller.userId) {
      return refuse("invalid_input", {
        message: muted ? "You cannot mute yourself." : "You cannot unmute yourself. Ask the room owner.",
      });
    }
    const result = await callRoom(
      access.admin,
      "mock_draft_set_mute",
      {
        p_room_id: access.room.id,
        // Null with a key. Generated types never say that an argument may be null.
        p_message_id: (byKey ? null : id) as string,
        p_muted: muted,
        p_actor_id: caller.userId,
        ...(byKey ? { p_member_key: id } : {}),
      },
      { not_owner: "The room owner cannot be muted.", not_in_room: NOT_IN_ROOM },
    );
    // Already how it is set, which is what was asked for.
    return result.ok || result.code === "unchanged" ? ok({ muted }) : result;
  });
}

/** Stops a person from writing in the room. They can still draft. */
export function muteSender(caller: RoomCaller, code: unknown, target: MuteTarget) {
  return setMute(caller, code, target, true);
}

export function unmuteSender(caller: RoomCaller, code: unknown, target: MuteTarget) {
  return setMute(caller, code, target, false);
}
