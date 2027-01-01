/**
 * One member's private side of a mock draft room (plan sections 10 and 12.5).
 *
 * Owns entering a room, the queue, the list order, the announcement settings and
 * the heartbeat. Every read and write is limited to the caller's own row, so nobody
 * can see or change another member's queue or board.
 *
 * Using a ranking board needs the mock-draft-boards membership feature, or a role
 * with mock_draft.publish_board (plan 21.3 item 4). It is checked each time a board
 * is chosen. A board already copied into a room stays when a membership ends.
 */

import "server-only";
import type { Database } from "@/lib/database.types";
import { loadBoardWithPlayers } from "@/lib/ranking-boards/load-board";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  DEFAULT_ANNOUNCE_SETTINGS,
  type AnnounceChat,
  type AnnouncePicks,
  type AnnounceSettings,
} from "../announce-settings";
import { getKind } from "../kinds";
import { createPoolLoaders } from "../pool-loader";
import { ORDERING_IDS, parseEntryId, type OrderingId } from "../types";
import { isRoomCode, openRoom, refuseUnless, type RoomAccess, type RoomCaller } from "./access";
import { readBoardAccess } from "./board-access";
import { claimSlot } from "./limits";
import { isMutedInRoom } from "./mutes";
import { memberName } from "./names";
import {
  attempt,
  callRoom,
  ok,
  refuse,
  type AdminClient,
  type RoomChange,
  type RoomRefusal,
  type RoomResult,
} from "./results";
import { readFrozenPool } from "./room-pool";
import { readRoomRow, type RoomRow } from "./rows";

type ViewTable = Database["public"]["Tables"]["mock_draft_member_views"];

const VIEW_COLUMNS =
  "member_key, order_id, order_format_slug, order_board_id, imported_player_ids, imported_tier_breaks, imported_tier_labels, imported_label, imported_at, queue, announce_picks, announce_clock, announce_chat, announce_shortcut, confirm_draft, tray_stop";

const MAX_QUEUE = 500;
const MAX_BOARD_PLAYERS = 2000;
const MAX_LABEL = 120;
/** Tier names are copied from a column a member can write in any shape. */
const MAX_TIER = 30;
const MAX_TIER_LABEL = 40;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const TRAY_STOPS = ["collapsed", "half", "tall"] as const;
export type TrayStop = (typeof TRAY_STOPS)[number];

/** A ranking board as copied into this room. */
export interface ImportedOrder {
  label: string;
  playerIds: string[];
  tierBreaks: number[];
  /** By tier number, as text. */
  tierLabels: Record<string, string>;
  importedAt: string;
}

export interface MemberView {
  /** This member's own key in the room. Null when they never entered it. */
  memberKey: string | null;
  orderId: OrderingId;
  /** Only with "values". Null is the room's own format. */
  orderFormatSlug: string | null;
  /** Null when no board was copied, or the board has since been deleted. */
  orderBoardId: string | null;
  /** Kept after switching to another order. */
  imported: ImportedOrder | null;
  /** Entry ids, first choice first. */
  queue: string[];
  announce: AnnounceSettings;
  /** Null until the member picks one. */
  trayStop: TrayStop | null;
}

const NEW_VIEW: MemberView = {
  memberKey: null,
  orderId: "values",
  orderFormatSlug: null,
  orderBoardId: null,
  imported: null,
  queue: [],
  announce: DEFAULT_ANNOUNCE_SETTINGS,
  trayStop: null,
};

function toView(
  row: Omit<ViewTable["Row"], "room_id" | "member_id" | "created_at" | "updated_at" | "last_seen_at">,
): MemberView {
  return {
    memberKey: row.member_key,
    orderId: row.order_id as OrderingId,
    orderFormatSlug: row.order_format_slug,
    orderBoardId: row.order_board_id,
    imported:
      row.imported_player_ids && row.imported_at
        ? {
            label: row.imported_label ?? "Imported rankings",
            playerIds: row.imported_player_ids,
            tierBreaks: row.imported_tier_breaks ?? [],
            tierLabels: (row.imported_tier_labels ?? {}) as Record<string, string>,
            importedAt: row.imported_at,
          }
        : null,
    queue: row.queue,
    announce: {
      picks: row.announce_picks as AnnouncePicks,
      clock: row.announce_clock,
      chat: row.announce_chat as AnnounceChat,
      shortcut: row.announce_shortcut,
      confirmDraft: row.confirm_draft,
    },
    trayStop: row.tray_stop as TrayStop | null,
  };
}

/** The member's own view, or null when they have none. Throws on a failed read. */
export async function readView(admin: AdminClient, roomId: string, userId: string): Promise<MemberView | null> {
  const { data, error } = await admin
    .from("mock_draft_member_views")
    .select(VIEW_COLUMNS)
    .eq("room_id", roomId)
    .eq("member_id", userId)
    .maybeSingle();
  if (error) throw new Error(`mock draft view read failed: ${error.message}`);
  return data ? toView(data) : null;
}

/**
 * The member's view, made on their first visit. Reading a finished room makes none.
 * The caller has checked that they may be in the room.
 */
export async function enterRoom(
  admin: AdminClient,
  room: Pick<RoomRow, "id" | "status">,
  userId: string,
): Promise<MemberView> {
  const found = await readView(admin, room.id, userId);
  if (found) return found;
  if (room.status === "complete") return NEW_VIEW;
  const { error } = await admin
    .from("mock_draft_member_views")
    .upsert(
      { room_id: room.id, member_id: userId, last_seen_at: new Date().toISOString() },
      { onConflict: "room_id,member_id", ignoreDuplicates: true },
    );
  if (error) throw new Error(`mock draft view was not made: ${error.message}`);
  const made = await readView(admin, room.id, userId);
  if (!made) throw new Error("mock draft view was not made");
  return made;
}

/** Changes the caller's own row and returns the whole view. */
async function saveView(
  { admin, room, userId }: RoomAccess,
  changes: ViewTable["Update"],
): Promise<RoomResult<MemberView>> {
  await enterRoom(admin, room, userId);
  const { data, error } = await admin
    .from("mock_draft_member_views")
    .update(changes)
    .eq("room_id", room.id)
    .eq("member_id", userId)
    .select(VIEW_COLUMNS)
    .maybeSingle();
  if (error) throw new Error(`mock draft view was not saved: ${error.message}`);
  return data ? ok(toView(data)) : refuse("not_in_room");
}

/**
 * Which of a seated member's actions turn their autopick off. Only making a pick
 * (in the database) and "Take back control" (setAutopick) do. Set one of these to
 * true to have that action turn it off too. None of them ever turns it on.
 */
export const ENDS_AUTOPICK = {
  chat: false,
  queue: false,
  listOrder: false,
  settings: false,
  teamName: false,
};

/**
 * A seated member did something, so they are here: the count of missed picks starts
 * again. Autopick itself changes only when ENDS_AUTOPICK says so for this action.
 * Their action has already worked, so a failure here is only logged.
 */
export async function markBack(
  { admin, room, mine, userId }: RoomAccess,
  action: keyof typeof ENDS_AUTOPICK,
): Promise<void> {
  if (!mine || (!mine.autopick && mine.consecutive_timeouts === 0)) return;
  if (mine.autopick && !ENDS_AUTOPICK[action]) return;
  const result = await callRoom(admin, "mock_draft_set_autopick", {
    p_room_id: room.id,
    p_seat: mine.seat,
    p_autopick: false,
    p_action: "auto",
    p_actor_id: userId,
    p_actor_name: mine.display_name ?? undefined,
  });
  if (!result.ok && result.code !== "unchanged") console.error("[mock draft] member not marked back", result.code);
}

const OPEN = ["lobby", "live", "paused"];

/** Replaces the caller's queue. Sends back what was saved, repeats dropped. */
export function setQueue(caller: RoomCaller, code: unknown, queue: unknown): Promise<RoomResult<{ queue: string[] }>> {
  return attempt("set queue", async () => {
    if (!Array.isArray(queue) || queue.length > MAX_QUEUE || queue.some((id) => parseEntryId(id) === null)) {
      return refuse("invalid_input");
    }
    const access = await openRoom(caller, code);
    if (!access.ok) return access;
    // Staff the owner removed are here to moderate, not to draft.
    if (access.data.removed) return refuse("not_in_room");
    const refusal = refuseUnless(access.data.room, OPEN) ?? (await claimSlot("view", caller.userId));
    if (refusal) return refusal;
    const { admin, room } = access.data;
    // The lobby has no player list yet.
    if (room.status !== "lobby") {
      const pool = await readFrozenPool(admin, room.id);
      // The draft may have ended since the room row was read.
      if (!pool) return refuse("failed");
      const known = new Set(pool.entries.map((entry) => entry.entryId as string));
      if ((queue as string[]).some((id) => !known.has(id))) return refuse("entry_not_in_room");
    }
    const saved = await saveView(access.data, { queue: [...new Set(queue as string[])] });
    if (!saved.ok) return saved;
    await markBack(access.data, "queue");
    return ok({ queue: saved.data.queue });
  });
}

/** Null when this member may draft from a ranking board now. */
async function refuseBoards(userId: string): Promise<RoomRefusal | null> {
  const answer = await readBoardAccess(userId);
  if (answer === "yes") return null;
  // Do not sell a membership to someone who may already have one.
  return refuse(answer === "unknown" ? "failed" : "boards_members_only");
}

/** A staff board carries its publisher's name, so a label cannot pass for someone else's. */
async function staffLabel(admin: AdminClient, boardId: string, label: string): Promise<string> {
  const { data, error } = await admin
    .from("mock_draft_public_boards")
    .select("publisher_id")
    .eq("board_id", boardId)
    .maybeSingle();
  if (error) throw new Error(`mock draft publisher read failed: ${error.message}`);
  const name = data ? await memberName(admin, data.publisher_id) : null;
  return name ? `${label} by ${name}` : label;
}

function cleanTierLabels(labels: unknown): Record<string, string> {
  const source = (typeof labels === "object" && labels !== null ? labels : {}) as Record<string, unknown>;
  const clean: Record<string, string> = {};
  for (let tier = 1; tier <= MAX_TIER; tier += 1) {
    const label = source[tier];
    if (typeof label === "string") clean[tier] = [...label].slice(0, MAX_TIER_LABEL).join("");
  }
  return clean;
}

/** The board copied into the view, or null when the caller may not read that board. */
async function boardChanges(
  admin: AdminClient,
  userId: string,
  id: "my_board" | "staff_board",
  boardId: string,
): Promise<ViewTable["Update"] | null> {
  const loaded = await loadBoardWithPlayers(
    boardId,
    id === "my_board" ? { kind: "owner", userId } : { kind: "published" },
    admin,
  );
  if (loaded.status !== "ok") return null;
  const { board } = loaded;
  const playerIds = loaded.players.slice(0, MAX_BOARD_PLAYERS).map((player) => player.playerId);
  const label = id === "staff_board" ? await staffLabel(admin, boardId, board.name) : board.name;
  return {
    order_id: id,
    order_format_slug: null,
    order_board_id: boardId,
    imported_player_ids: playerIds,
    imported_tier_breaks: board.tiersEnabled ? board.tierBreaks.filter((rank) => rank < playerIds.length) : [],
    imported_tier_labels: board.tiersEnabled ? cleanTierLabels(board.tierLabels) : {},
    imported_label: [...label].slice(0, MAX_LABEL).join("").trim() || "Imported rankings",
    imported_at: new Date().toISOString(),
  };
}

/**
 * Changes the caller's list order. `selection` is an untrusted OrderingSelection.
 * Choosing a board copies it into this room, so choosing the same one again
 * refreshes the copy. Another order keeps the copy.
 */
export function setOrder(caller: RoomCaller, code: unknown, selection: unknown): Promise<RoomResult<MemberView>> {
  return attempt("set order", async () => {
    const wanted = (selection ?? {}) as { id?: unknown; formatSlug?: unknown; boardId?: unknown };
    const id = ORDERING_IDS.find((known) => known === wanted.id);
    const isBoard = id === "my_board" || id === "staff_board";
    const boardId = typeof wanted.boardId === "string" && UUID.test(wanted.boardId) ? wanted.boardId : null;
    const formatSlug = id === "values" ? (wanted.formatSlug ?? null) : null;
    if (!id || (isBoard && !boardId) || (formatSlug !== null && typeof formatSlug !== "string")) {
      return refuse("invalid_input");
    }

    const access = await openRoom(caller, code);
    if (!access.ok) return access;
    if (access.data.removed) return refuse("not_in_room");
    const { admin, room } = access.data;
    const early = refuseUnless(room, OPEN) ?? (await claimSlot(isBoard ? "board" : "view", caller.userId));
    if (early) return early;
    // After the slot: these reads are not free.
    const locked = isBoard ? await refuseBoards(caller.userId) : null;
    if (locked) return locked;

    let changes: ViewTable["Update"] = { order_id: id, order_format_slug: null };
    if (isBoard) {
      const board = await boardChanges(admin, caller.userId, id, boardId as string);
      if (!board) return refuse("board_not_found");
      changes = board;
    } else if (formatSlug !== null && formatSlug !== room.format_slug) {
      const formats = await getKind(room.draft_kind)?.formats(createPoolLoaders(admin));
      if (!formats?.some((format) => format.slug === formatSlug)) {
        return refuse("invalid_input", { message: "Pick a format from the list." });
      }
      changes.order_format_slug = formatSlug;
    }
    const saved = await saveView(access.data, changes);
    if (saved.ok) await markBack(access.data, "listOrder");
    return saved;
  });
}

/**
 * Saves the caller's announcement settings and tray size. `patch` is untrusted and
 * may hold any part of AnnounceSettings plus trayStop. One bad value refuses it all.
 * A finished room takes them too, because its chat is still read aloud. Someone who
 * was never in it has no row, and saveView makes none there.
 */
export function setViewSettings(caller: RoomCaller, code: unknown, patch: unknown): Promise<RoomResult<MemberView>> {
  return attempt("set view settings", async () => {
    const source = (typeof patch === "object" && patch !== null ? patch : {}) as Record<string, unknown>;
    const changes: ViewTable["Update"] = {};
    let bad = false;
    function oneOf<T extends string | boolean>(allowed: readonly T[], value: unknown): T | undefined {
      const known = allowed.find((option) => option === value);
      if (known === undefined) bad = true;
      return known;
    }
    const onOff = [true, false];
    if (source.picks !== undefined) changes.announce_picks = oneOf(["all", "before_mine", "off"], source.picks);
    if (source.chat !== undefined) changes.announce_chat = oneOf(["all", "when_closed", "off"], source.chat);
    if (source.clock !== undefined) changes.announce_clock = oneOf(onOff, source.clock);
    if (source.shortcut !== undefined) changes.announce_shortcut = oneOf(onOff, source.shortcut);
    if (source.confirmDraft !== undefined) changes.confirm_draft = oneOf(onOff, source.confirmDraft);
    if (source.trayStop !== undefined) changes.tray_stop = oneOf(TRAY_STOPS, source.trayStop);
    if (bad || Object.keys(changes).length === 0) return refuse("invalid_input");

    const access = await openRoom(caller, code);
    if (!access.ok) return access;
    const refusal =
      refuseUnless(access.data.room, [...OPEN, "complete"]) ?? (await claimSlot("view", caller.userId));
    if (refusal) return refusal;
    const saved = await saveView(access.data, changes);
    // Autopick cannot be changed once the draft is over.
    if (saved.ok && access.data.room.status !== "complete") await markBack(access.data, "settings");
    return saved;
  });
}

/**
 * Marks the caller as here. The answer carries the room's version: when it is higher
 * than the browser's own, an event was lost and the browser reads the room again. It
 * works only for someone already in the room. It also says whether they are muted, since
 * muting sends no event.
 */
export function heartbeat(
  caller: RoomCaller,
  code: unknown,
): Promise<RoomResult<RoomChange & { muted: boolean }>> {
  return attempt("heartbeat", async () => {
    if (!caller.settings.feature.enabled) return refuse("feature_off");
    if (!isRoomCode(code)) return refuse("room_closed");
    // Every beat writes two rows, so a loop of them is bounded. Before the room is looked
    // up, so a removed person gets the same answers as for a room that does not exist.
    const limited = await claimSlot("heartbeat", caller.userId);
    if (limited) return limited;
    const admin = createAdminClient();
    const room = await readRoomRow(admin, { code });
    if (!room) return refuse("room_closed");
    // A lobby visitor who never took a team must not stay once a drafters-only
    // draft starts: they would see it move, and count as someone present.
    if (room.watch === "seated" && room.status !== "lobby" && room.owner_id !== caller.userId) {
      const access = await openRoom(caller, code);
      if (!access.ok) return access;
    }
    const beat = await callRoom(admin, "mock_draft_heartbeat", { p_room_id: room.id, p_member_id: caller.userId });
    if (!beat.ok) {
      // Staff the owner removed keep their page, to moderate. They are never marked here.
      const staff = beat.code === "removed_by_owner" && beat.room && (await openRoom(caller, code)).ok;
      if (!staff || !beat.room) return beat;
      return ok({ ...beat.room, pickNo: null, seq: null, pickedAt: null, seat: null, memberKey: null, muted: true });
    }
    return ok({ ...beat.data, muted: await isMutedInRoom(admin, room, caller.userId) });
  });
}
