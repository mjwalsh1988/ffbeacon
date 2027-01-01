/**
 * The admin queue of reported mock draft chat messages (plan section 13.1,
 * design spec 18.4).
 *
 * Owns reading reports for the admin page, dismissing a message's reports,
 * removing a reported message and muting its author in that room. Removal goes
 * through mock_draft_remove_message, which also sends the live event, so it
 * works in a closed room and with the feature off, where the in-room service
 * would refuse. Muting goes through mock_draft_set_mute (migration 0474), which
 * refuses a closed room.
 *
 * Every function here returns or changes admin-only data with the service role
 * client. The caller has already passed requireAdmin.
 */

import "server-only";
import type { MemberBadge } from "@/lib/permissions/badge-styles";
import { scoutFallbackLabel } from "@/lib/user-identity";
import { memberName } from "./names";
import { callRoom, type AdminClient } from "./results";
import { FORMER_MEMBER, toBadge } from "./rows";

export const REPORTS_PAGE_SIZE = 50;
const ROW_CAP = 1000;

export type ReportView = "waiting" | "handled";
export type ReportState = "open" | "dismissed" | "removed" | "muted";

export interface ChatReport {
  id: string;
  messageId: string;
  /** Plain text, exactly as sent. */
  text: string;
  roomName: string;
  roomCode: string;
  senderId: string | null;
  senderName: string;
  /** When the message was sent. */
  sentAt: string;
  /** The room takes no more changes, so nobody can be muted in it. */
  roomClosed: boolean;
  /** Null until somebody handles the report. */
  resolvedAt: string | null;
  badge: MemberBadge | null;
  reporterName: string;
  reason: string | null;
  /** Every report of this message, handled or not. */
  reportCount: number;
  reportedAt: string;
  state: ReportState;
  /** Nobody has handled this report. */
  open: boolean;
  removed: boolean;
}

export interface ReportPage {
  reports: ChatReport[];
  total: number;
  page: number;
  totalPages: number;
}

/** `count` is how many reports a dismissal closed. */
export type ModerationResult = { ok: true; count?: number } | { ok: false; error: string };

type ReportRow = {
  id: string;
  message_id: string;
  reporter_id: string | null;
  created_at: string;
  resolved_at: string | null;
  resolution: string | null;
  reason: string | null;
};

function fail(what: string, error: { message: string }): never {
  throw new Error(`mock draft ${what} failed: ${error.message}`);
}

function unique(values: (string | null)[]): string[] {
  return [...new Set(values.filter((value): value is string => value !== null))];
}

async function countReports(admin: AdminClient, view: ReportView): Promise<number> {
  const query = admin.from("mock_draft_message_reports").select("id", { count: "exact", head: true });
  const { count, error } = await (view === "waiting"
    ? query.is("resolved_at", null)
    : query.not("resolved_at", "is", null));
  if (error) fail("report count", error);
  return count ?? 0;
}

async function readReportRows(admin: AdminClient, view: ReportView, page: number): Promise<ReportRow[]> {
  const from = (page - 1) * REPORTS_PAGE_SIZE;
  const query = admin
    .from("mock_draft_message_reports")
    .select("id, message_id, reporter_id, created_at, resolved_at, resolution, reason");
  const { data, error } = await (view === "waiting"
    ? query.is("resolved_at", null)
    : query.not("resolved_at", "is", null)
  )
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + REPORTS_PAGE_SIZE - 1);
  if (error) fail("report read", error);
  return data ?? [];
}

/** How many reports each message has. One message can pass the row cap, so it is paged. */
async function countPerMessage(admin: AdminClient, messageIds: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (let from = 0; ; from += ROW_CAP) {
    const { data, error } = await admin
      .from("mock_draft_message_reports")
      .select("message_id")
      .in("message_id", messageIds)
      .order("id", { ascending: true })
      .range(from, from + ROW_CAP - 1);
    if (error) fail("report tally", error);
    for (const row of data ?? []) counts.set(row.message_id, (counts.get(row.message_id) ?? 0) + 1);
    if ((data ?? []).length < ROW_CAP) return counts;
  }
}

async function readMessages(admin: AdminClient, ids: string[]) {
  const { data, error } = await admin
    .from("mock_draft_messages")
    .select("id, room_id, body, sender_id, sender_name, badge_style, badge_label, removed_at, created_at")
    .in("id", ids);
  if (error) fail("message read", error);
  return new Map((data ?? []).map((row) => [row.id, row]));
}

async function readRooms(admin: AdminClient, ids: string[]) {
  const { data, error } = await admin.from("mock_draft_rooms").select("id, name, share_code, closed_at").in("id", ids);
  if (error) fail("room read", error);
  return new Map((data ?? []).map((row) => [row.id, row]));
}

async function mapIds<T>(ids: string[], read: (id: string) => Promise<T>): Promise<Map<string, T>> {
  return new Map(await Promise.all(ids.map(async (id) => [id, await read(id)] as const)));
}

function stateOf(row: ReportRow, removed: boolean): ReportState {
  if (removed) return "removed";
  if (row.resolved_at === null) return "open";
  return row.resolution === "muted" ? "muted" : "dismissed";
}

/** One page of reports, newest first. Throws on a failed read. */
export async function listReports(admin: AdminClient, view: ReportView, requested: number): Promise<ReportPage> {
  const total = await countReports(admin, view);
  const totalPages = Math.max(1, Math.ceil(total / REPORTS_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.trunc(requested) || 1), totalPages);
  const rows = total === 0 ? [] : await readReportRows(admin, view, page);
  if (rows.length === 0) return { reports: [], total, page, totalPages };

  const messageIds = unique(rows.map((row) => row.message_id));
  const [messages, counts] = await Promise.all([
    readMessages(admin, messageIds),
    countPerMessage(admin, messageIds),
  ]);
  const found = [...messages.values()];
  const [rooms, reporters] = await Promise.all([
    readRooms(admin, unique(found.map((message) => message.room_id))),
    mapIds(unique(rows.map((row) => row.reporter_id)), async (id) => (await memberName(admin, id)) ?? scoutFallbackLabel(id)),
  ]);

  const reports = rows.flatMap((row): ChatReport[] => {
    // A message deleted between the two reads takes its reports with it.
    const message = messages.get(row.message_id);
    if (!message) return [];
    const room = rooms.get(message.room_id);
    const removed = message.removed_at !== null;
    return [
      {
        id: row.id,
        messageId: row.message_id,
        text: message.body,
        roomName: room?.name ?? "Room no longer saved",
        roomCode: room?.share_code ?? "not saved",
        senderId: message.sender_id,
        senderName: message.sender_name ?? FORMER_MEMBER,
        sentAt: message.created_at,
        // A room that is not saved any more takes no changes either.
        roomClosed: !room || room.closed_at !== null,
        resolvedAt: row.resolved_at,
        badge: toBadge(message.badge_style, message.badge_label),
        reporterName: row.reporter_id ? (reporters.get(row.reporter_id) ?? FORMER_MEMBER) : FORMER_MEMBER,
        reason: row.reason,
        reportCount: counts.get(row.message_id) ?? 1,
        reportedAt: row.created_at,
        state: stateOf(row, removed),
        open: row.resolved_at === null,
        removed,
      },
    ];
  });
  return { reports, total, page, totalPages };
}

const GONE = "That report is no longer there. Reload the page.";

/** Closes every open report of one message with one outcome. Answers how many. */
async function closeReports(
  admin: AdminClient,
  messageId: string,
  actorId: string,
  resolution: "no_action" | "removed" | "muted",
): Promise<{ count: number; error: { message: string } | null }> {
  const { data, error } = await admin
    .from("mock_draft_message_reports")
    .update({ resolved_at: new Date().toISOString(), resolved_by: actorId, resolution })
    .eq("message_id", messageId)
    .is("resolved_at", null)
    .select("id");
  return { count: data?.length ?? 0, error };
}

/** The message a report is about, or null when the report is gone. */
async function reportedMessageId(admin: AdminClient, reportId: string): Promise<string | null> {
  const { data, error } = await admin
    .from("mock_draft_message_reports")
    .select("message_id")
    .eq("id", reportId)
    .maybeSingle();
  if (error) fail("report read", error);
  return data?.message_id ?? null;
}

/** Closes every open report of the reported message without acting on it. */
export async function dismissReport(admin: AdminClient, reportId: string, actorId: string): Promise<ModerationResult> {
  const messageId = await reportedMessageId(admin, reportId);
  if (messageId === null) return { ok: false, error: GONE };
  const { count, error } = await closeReports(admin, messageId, actorId, "no_action");
  if (error) fail("report dismiss", error);
  return count > 0 ? { ok: true, count } : { ok: false, error: "That report was already handled. Reload the page." };
}

/** Removes the reported message for everyone and closes every open report of it. */
export async function removeReportedMessage(
  admin: AdminClient,
  reportId: string,
  actorId: string,
): Promise<ModerationResult> {
  const messageId = await reportedMessageId(admin, reportId);
  if (messageId === null) return { ok: false, error: GONE };

  const message = await admin
    .from("mock_draft_messages")
    .select("room_id, removed_at")
    .eq("id", messageId)
    .maybeSingle();
  if (message.error) fail("message read", message.error);
  if (!message.data) return { ok: false, error: GONE };

  // Already removed, by the room owner or another admin: only the reports are left to close.
  if (message.data.removed_at === null) {
    const removed = await callRoom(admin, "mock_draft_remove_message", {
      p_room_id: message.data.room_id,
      p_message_id: messageId,
      p_actor_id: actorId,
    });
    if (!removed.ok && removed.code !== "message_not_found") {
      return { ok: false, error: "The message was not removed. Try again." };
    }
  }

  const { error } = await closeReports(admin, messageId, actorId, "removed");
  if (error) {
    console.error("[mock draft] reports of a removed message were not closed", error.message);
    return { ok: false, error: "The message was removed, but its reports were not closed. Try again." };
  }
  return { ok: true };
}

/** Stops the author writing in that room and closes the open reports of the message. */
export async function muteReportedSender(
  admin: AdminClient,
  reportId: string,
  actorId: string,
): Promise<ModerationResult> {
  const messageId = await reportedMessageId(admin, reportId);
  if (messageId === null) return { ok: false, error: GONE };

  const message = await admin
    .from("mock_draft_messages")
    .select("room_id, sender_id")
    .eq("id", messageId)
    .maybeSingle();
  if (message.error) fail("message read", message.error);
  if (!message.data) return { ok: false, error: GONE };
  if (message.data.sender_id === null) return { ok: false, error: "This account was deleted." };
  // The database function raises for this, so it is checked first.
  if (message.data.sender_id === actorId) return { ok: false, error: "You cannot mute yourself." };

  const muted = await callRoom(
    admin,
    "mock_draft_set_mute",
    { p_room_id: message.data.room_id, p_message_id: messageId, p_muted: true, p_actor_id: actorId },
    { not_owner: "The room owner cannot be muted." },
  );
  // Already muted is what was asked for.
  if (!muted.ok && muted.code !== "unchanged") return { ok: false, error: muted.message };

  const { error } = await closeReports(admin, messageId, actorId, "muted");
  if (error) {
    console.error("[mock draft] reports of a muted member were not closed", error.message);
    return { ok: false, error: "The member was muted, but the reports were not closed. Try again." };
  }
  return { ok: true };
}
