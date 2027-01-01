/**
 * Whether the room owner removed a member from a mock draft room.
 *
 * A removal is for good, in that one room. The database writes the row when the owner
 * opens a person's team, and its own functions refuse that person: no team, no chat
 * line, no heartbeat and no live channel. openRoom asks here, so every route refuses
 * them too. The row goes only with the room or with the account.
 */

import "server-only";
import type { AdminClient } from "./results";

/** Throws on a failed read: "could not tell" must never let a removed person in. */
export async function isRemovedFromRoom(admin: AdminClient, roomId: string, userId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("mock_draft_removals")
    .select("member_id")
    .eq("room_id", roomId)
    .eq("member_id", userId)
    .maybeSingle();
  if (error) throw new Error(`mock draft removal read failed: ${error.message}`);
  return data !== null;
}
