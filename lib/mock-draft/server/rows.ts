/**
 * Reading the mock draft tables and turning rows into the shared types.
 *
 * Owns the column lists and the mapping from room, seat, pick and member view rows
 * to the shapes in types.ts. Rows hold account ids. The mapped shapes never do, so
 * only mapped shapes may leave the server. Every failed read throws.
 */

import "server-only";
import type { Database } from "@/lib/database.types";
import { memoTtl } from "@/lib/memo-ttl";
import type { DraftPosition } from "@/lib/on-the-clock/board-types";
import { isBadgeStyle } from "@/lib/permissions/badge-styles";
import type { MemberBadge } from "@/lib/permissions/badge-styles";
import { getKind } from "../kinds";
import { createPoolLoaders } from "../pool-loader";
import {
  playerEntryId,
  rookiePickEntryId,
  type FormatChoice,
  type LineupSlots,
  type RoomPick,
  type RoomSettings,
  type RoomStatus,
  type Seat,
} from "../types";
import type { AdminClient } from "./results";

type Tables = Database["public"]["Tables"];

const ROOM_COLUMNS =
  "id, share_code, owner_id, name, draft_kind, format_slug, teams, rounds, lineup, draft_order, seat_order, pick_timer_seconds, cpu_autopick, cpu_pick_speed_seconds, rookie_picks, rookie_rounds, rookie_class_year, watch, chat, status, closed_at, current_pick_no, pick_deadline_at, paused_remaining_ms, version, cpu_weights, rookie_pick_values, started_at, completed_at";
const SEAT_COLUMNS =
  "seat, member_id, is_computer, display_name, badge_style, badge_label, team_name, cpu_plan, resolved_cpu_plan, autopick, consecutive_timeouts, last_seen_at";
const PICK_COLUMNS =
  "pick_no, round, seat, seq, picked_at, made_by, player_id, rookie_class_year, player_name, player_position, nfl_team, overall_rank, value, changed, created_at";

export type RoomRow = Pick<
  Tables["mock_draft_rooms"]["Row"],
  | "id" | "share_code" | "owner_id" | "name" | "draft_kind" | "format_slug" | "teams" | "rounds" | "lineup"
  | "draft_order" | "seat_order" | "pick_timer_seconds" | "cpu_autopick" | "cpu_pick_speed_seconds"
  | "rookie_picks" | "rookie_rounds" | "rookie_class_year" | "watch" | "chat" | "status" | "closed_at"
  | "current_pick_no" | "pick_deadline_at" | "paused_remaining_ms" | "version" | "cpu_weights"
  | "rookie_pick_values" | "started_at" | "completed_at"
>;
export type SeatRow = Pick<
  Tables["mock_draft_seats"]["Row"],
  | "seat" | "member_id" | "is_computer" | "display_name" | "badge_style" | "badge_label" | "team_name"
  | "cpu_plan" | "resolved_cpu_plan" | "autopick" | "consecutive_timeouts" | "last_seen_at"
>;
type PickRow = Pick<
  Tables["mock_draft_picks"]["Row"],
  | "pick_no" | "round" | "seat" | "seq" | "picked_at" | "made_by" | "player_id" | "rookie_class_year"
  | "player_name" | "player_position" | "nfl_team" | "overall_rank" | "value" | "changed"
>;

function checked<T>(label: string, result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(`mock draft ${label} read failed: ${result.error.message}`);
  return result.data;
}

/** Null when there is no such room. */
export async function readRoomRow(
  admin: AdminClient,
  by: { code: string } | { id: string },
): Promise<RoomRow | null> {
  const query = admin.from("mock_draft_rooms").select(ROOM_COLUMNS);
  const found = "code" in by ? query.eq("share_code", by.code) : query.eq("id", by.id);
  return checked("room", await found.maybeSingle());
}

/** At most 16 rows, in seat order. */
export async function readSeatRows(admin: AdminClient, roomId: string): Promise<SeatRow[]> {
  const result = await admin
    .from("mock_draft_seats")
    .select(SEAT_COLUMNS)
    .eq("room_id", roomId)
    .order("seat", { ascending: true });
  return checked("seats", result) ?? [];
}

export interface RoomPicks {
  /** In pick order. */
  picks: RoomPick[];
  /** The pick "Undo" takes back: the one made last, whatever was changed since. */
  lastPickNo: number | null;
}

/** At most 480 rows (16 teams, 30 rounds), under the row cap. */
export async function readPicks(admin: AdminClient, roomId: string): Promise<RoomPicks> {
  const result = await admin
    .from("mock_draft_picks")
    .select(PICK_COLUMNS)
    .eq("room_id", roomId)
    .order("pick_no", { ascending: true });
  const rows = checked("picks", result) ?? [];
  // The same rule as mock_draft_int_last_pick. A changed pick keeps its created_at.
  // Postgres writes these in one form, so they compare as text.
  const last = rows.reduce<(typeof rows)[number] | null>(
    (latest, row) => (latest === null || row.created_at >= latest.created_at ? row : latest),
    null,
  );
  return { picks: rows.map(toPick), lastPickNo: last?.pick_no ?? null };
}

export function toPick(row: PickRow): RoomPick {
  const record = {
    pickNo: row.pick_no,
    round: row.round,
    seat: row.seat,
    seq: row.seq,
    pickedAt: row.picked_at,
    madeBy: row.made_by as RoomPick["madeBy"],
    changed: row.changed,
  };
  if (row.player_id === null) {
    const classYear = row.rookie_class_year as number;
    return { ...record, kind: "rookie_pick", entryId: rookiePickEntryId(classYear), classYear };
  }
  // The table refuses a player row without a name, position and rank.
  return {
    ...record,
    kind: "player",
    entryId: playerEntryId(row.player_id),
    playerId: row.player_id,
    name: row.player_name as string,
    position: row.player_position as DraftPosition,
    nflTeam: row.nfl_team,
    overallRank: row.overall_rank as number,
    value: row.value,
  };
}

/** Closed is a time on the row, not a status. */
export function statusOf(room: Pick<RoomRow, "status" | "closed_at">): RoomStatus {
  return room.closed_at !== null ? "closed" : (room.status as RoomStatus);
}

export function toSettings(room: RoomRow): RoomSettings {
  return {
    roomName: room.name,
    draftKind: room.draft_kind as RoomSettings["draftKind"],
    formatSlug: room.format_slug,
    teams: room.teams as RoomSettings["teams"],
    rounds: room.rounds,
    lineup: room.lineup as unknown as LineupSlots,
    draftOrder: room.draft_order as RoomSettings["draftOrder"],
    seatOrder: room.seat_order as RoomSettings["seatOrder"],
    pickTimerSeconds: room.pick_timer_seconds as RoomSettings["pickTimerSeconds"],
    cpuAutopick: room.cpu_autopick,
    cpuPickSpeedSeconds: room.cpu_pick_speed_seconds as RoomSettings["cpuPickSpeedSeconds"],
    rookiePicks: room.rookie_picks,
    rookieRounds: room.rookie_rounds as RoomSettings["rookieRounds"],
    watch: room.watch as RoomSettings["watch"],
    chat: room.chat,
  };
}

export function toBadge(style: string | null, label: string | null): MemberBadge | null {
  return style !== null && label !== null && isBadgeStyle(style) ? { style, label } : null;
}

/** Stands in for a person whose account is gone. */
export const FORMER_MEMBER = "Former member";

/** A seat as anyone in the room may see it. No account id. */
export function toSeat(row: SeatRow): Seat {
  return {
    seat: row.seat,
    occupant: row.is_computer ? "computer" : "member",
    // Only a finished room keeps a person's seat after the account is deleted.
    displayName: row.is_computer ? null : (row.display_name ?? FORMER_MEMBER),
    teamName: row.team_name,
    badge: toBadge(row.badge_style, row.badge_label),
    cpuPlan: row.cpu_plan as Seat["cpuPlan"],
    resolvedCpuPlan: row.resolved_cpu_plan as Seat["resolvedCpuPlan"],
    autopick: row.autopick,
    lastSeenAt: row.last_seen_at,
  };
}

const FORMAT_TTL_MS = 5 * 60_000;

/**
 * The room's format. A format switched off since the room was made still answers,
 * so a draft in progress can finish.
 */
export function readRoomFormat(
  admin: AdminClient,
  room: Pick<RoomRow, "draft_kind" | "format_slug">,
): Promise<FormatChoice> {
  // Both parts come from the room row, so the key is bounded.
  return memoTtl(`mock-draft-format:${room.draft_kind}:${room.format_slug}`, FORMAT_TTL_MS, async () => {
    const loaders = createPoolLoaders(admin);
    const formats = await getKind(room.draft_kind)?.formats({
      loadFormatRows: async () => (await loaders.loadFormatRows()).map((row) => ({ ...row, isActive: true })),
      loadSupportedFormatSlugs: async () => null,
    });
    const format = formats?.find((f) => f.slug === room.format_slug);
    if (!format) throw new Error(`mock draft format not found: ${room.format_slug}`);
    return format;
  });
}
