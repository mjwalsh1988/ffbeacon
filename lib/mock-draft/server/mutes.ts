/**
 * Whether a member may not write in a mock draft room.
 *
 * Its own file because both the chat and the heartbeat ask, and chat.ts imports
 * member-view.ts, where the heartbeat is.
 */

import "server-only";
import type { AdminClient } from "./results";

async function isMuted(admin: AdminClient, roomId: string, userId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("mock_draft_mutes")
    .select("member_id")
    .eq("room_id", roomId)
    .eq("member_id", userId)
    .maybeSingle();
  if (error) throw new Error(`mock draft mute read failed: ${error.message}`);
  return data !== null;
}

/** For the heartbeat, so a muted member learns it, and learns when it ends. */
export async function isMutedInRoom(
  admin: AdminClient,
  room: { id: string; owner_id: string | null },
  userId: string,
): Promise<boolean> {
  // The database lets the owner write whatever happened before they were the owner.
  return room.owner_id !== userId && (await isMuted(admin, room.id, userId));
}
