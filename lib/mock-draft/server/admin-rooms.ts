/**
 * The admin list of mock draft rooms, and deleting one (MD-T136).
 *
 * Owns reading every room a page at a time for the admin page, and the one call that
 * deletes a room with everything tied to it. The delete is the database function
 * mock_draft_delete_room (migration 0488), so it is all or nothing.
 *
 * Every function here reads or changes admin-only data with the service role client.
 * The caller has already passed requireAdmin.
 */

import "server-only";
import { mapWithConcurrency } from "@/lib/supabase/fetch-all";
import { scoutFallbackLabel } from "@/lib/user-identity";
import { memberName } from "./names";
import type { AdminClient } from "./results";
import { forgetPool } from "./room-pool";
import { FORMER_MEMBER } from "./rows";

export const ROOMS_PAGE_SIZE = 50;
/** Small reads in flight at once: pick counts and owner names. */
const READS_AT_ONCE = 8;

export type AdminRoomStatus = "lobby" | "drafting" | "paused" | "finished" | "closed";

export interface AdminRoom {
  id: string;
  name: string;
  code: string;
  /** The public name, never an email. */
  ownerName: string;
  status: AdminRoomStatus;
  createdAt: string;
  pickCount: number;
}

export interface AdminRoomPage {
  rooms: AdminRoom[];
  total: number;
  page: number;
  totalPages: number;
}

/** `gone` means there is no such room any more, so nothing is left to delete. */
export type DeleteRoomResult = { ok: true; name: string } | { ok: false; error: string; gone?: true };

function fail(what: string, error: { message: string }): never {
  throw new Error(`mock draft ${what} failed: ${error.message}`);
}

/** A closed room keeps the status it had, so closed_at is asked first. */
function adminStatus(status: string, closedAt: string | null): AdminRoomStatus {
  if (closedAt !== null) return "closed";
  if (status === "live") return "drafting";
  if (status === "complete") return "finished";
  return status === "paused" ? "paused" : "lobby";
}

async function countPicks(admin: AdminClient, roomId: string): Promise<number> {
  const { count, error } = await admin
    .from("mock_draft_picks")
    .select("room_id", { count: "exact", head: true })
    .eq("room_id", roomId);
  if (error) fail("pick count", error);
  return count ?? 0;
}

/** One account that cannot be read does not take the whole list away. */
async function ownerName(admin: AdminClient, ownerId: string): Promise<string> {
  try {
    return (await memberName(admin, ownerId)) ?? scoutFallbackLabel(ownerId);
  } catch (error) {
    console.error("[mock draft] room owner name not read", error);
    return "Name could not be read";
  }
}

/** One page of rooms, newest first. Throws on a failed read. */
export async function listRooms(admin: AdminClient, requested: number): Promise<AdminRoomPage> {
  const counted = await admin.from("mock_draft_rooms").select("id", { count: "exact", head: true });
  if (counted.error) fail("room count", counted.error);
  const total = counted.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / ROOMS_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.trunc(requested) || 1), totalPages);
  if (total === 0) return { rooms: [], total, page, totalPages };

  const from = (page - 1) * ROOMS_PAGE_SIZE;
  const { data, error } = await admin
    .from("mock_draft_rooms")
    .select("id, name, share_code, owner_id, status, closed_at, created_at")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + ROOMS_PAGE_SIZE - 1);
  if (error) fail("room read", error);
  const rows = data ?? [];

  const ownerIds = [...new Set(rows.flatMap((row) => (row.owner_id ? [row.owner_id] : [])))];
  const [names, counts] = await Promise.all([
    mapWithConcurrency(ownerIds, READS_AT_ONCE, (id) => ownerName(admin, id)),
    mapWithConcurrency(rows, READS_AT_ONCE, (row) => countPicks(admin, row.id)),
  ]);
  const nameOf = new Map(ownerIds.map((id, i) => [id, names[i]]));

  const rooms = rows.map(
    (row, i): AdminRoom => ({
      id: row.id,
      name: row.name,
      code: row.share_code,
      ownerName: (row.owner_id && nameOf.get(row.owner_id)) || FORMER_MEMBER,
      status: adminStatus(row.status, row.closed_at),
      createdAt: row.created_at,
      pickCount: counts[i],
    }),
  );
  return { rooms, total, page, totalPages };
}

/**
 * Deletes one room with its picks, teams, chat, reports and every other record.
 * Throws when the database refused, and then nothing was deleted.
 */
export async function deleteRoom(admin: AdminClient, roomId: string, actorId: string): Promise<DeleteRoomResult> {
  const { data, error } = await admin.rpc("mock_draft_delete_room", { p_room_id: roomId });
  if (error) fail("room delete", error);
  forgetPool(roomId);
  const removed = data?.[0];
  if (!removed) return { ok: false, gone: true, error: "That room was already deleted." };
  // No table keeps admin deletes, so the server log is the only record of who did this.
  console.warn("[mock draft] room deleted by an admin", { actorId, roomId, ...removed });
  return { ok: true, name: removed.removed_name };
}
