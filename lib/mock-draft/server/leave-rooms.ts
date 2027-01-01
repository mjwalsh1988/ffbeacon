/**
 * Taking a member out of every open mock draft room before their account is deleted.
 *
 * Owns that one step. Deleting the account by itself also turns their team over to
 * the computer, but it sends no event, so open browsers would not know, and a room
 * they own would have nobody to run it. Finished rooms keep their results.
 *
 * It throws when a read or write fails, so the deletion can stop and be run again.
 * Every part is safe to repeat.
 */

import "server-only";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { callRoom, type AdminClient, type RoomChange, type RoomResult } from "./results";
import { deletePool } from "./room-pool";
import { readSeatRows } from "./rows";

/** Refusals that mean the work is already done, or no longer needed. */
const SETTLED = ["room_closed", "room_complete", "not_owner", "seat_empty", "not_your_seat"];

function check(label: string, result: RoomResult<RoomChange>): void {
  if (!result.ok && !SETTLED.includes(result.code)) {
    throw new Error(`mock draft ${label} failed: ${result.code}`);
  }
}

async function leaveTeams(admin: AdminClient, userId: string): Promise<void> {
  const teams = await fetchAllRows("mock draft teams of a member", (from, to) =>
    admin
      .from("mock_draft_seats")
      .select("room_id, seat, display_name, mock_draft_rooms!inner(status, closed_at)")
      .eq("member_id", userId)
      .is("mock_draft_rooms.closed_at", null)
      .neq("mock_draft_rooms.status", "complete")
      .order("room_id", { ascending: true })
      .range(from, to),
  );
  for (const team of teams) {
    const left = await callRoom(admin, "mock_draft_vacate_seat", {
      p_room_id: team.room_id,
      p_seat: team.seat,
      p_action: "leave",
      p_actor_id: userId,
      p_actor_name: team.display_name ?? undefined,
    });
    check("leave", left);
  }
}

/** Hands the room to the lowest team with a person, or closes it when there is none. */
async function giveUpRoom(admin: AdminClient, roomId: string, userId: string): Promise<void> {
  const people = (await readSeatRows(admin, roomId)).filter((s) => s.member_id !== null && s.member_id !== userId);
  for (const { seat, display_name } of people) {
    const given = await callRoom(admin, "mock_draft_set_state", {
      p_room_id: roomId,
      p_action: "hand_over",
      p_actor_id: userId,
      p_options: { seat, displayName: display_name },
    });
    // That person has just left, so try the next one.
    if (!given.ok && (given.code === "seat_moved" || given.code === "seat_empty")) continue;
    return check("hand over", given);
  }
  const closed = await callRoom(admin, "mock_draft_set_state", {
    p_room_id: roomId,
    p_action: "close",
    p_actor_id: userId,
  });
  check("close", closed);
  if (closed.ok) await deletePool(admin, roomId);
}

export async function leaveAllRooms(admin: AdminClient, userId: string): Promise<void> {
  await leaveTeams(admin, userId);
  const rooms = await fetchAllRows("mock draft rooms of an owner", (from, to) =>
    admin
      .from("mock_draft_rooms")
      .select("id")
      .eq("owner_id", userId)
      .is("closed_at", null)
      .neq("status", "complete")
      .order("id", { ascending: true })
      .range(from, to),
  );
  for (const room of rooms) await giveUpRoom(admin, room.id, userId);
}
