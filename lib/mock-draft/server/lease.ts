/**
 * The lease on a mock draft room: one worker at a time.
 *
 * Owns taking, renewing and giving back the lease. It saves work and stops two
 * starts from writing two pools. It is not what keeps picks correct: the database
 * functions lock the room and refuse a second pick on their own.
 */

import "server-only";
import type { AdminClient } from "./results";

/** The token, or null when another worker holds the lease. Pass a token to renew. */
export async function takeLease(
  admin: AdminClient,
  roomId: string,
  seconds: number,
  token?: string,
): Promise<string | null> {
  const { data, error } = await admin.rpc("try_acquire_mock_draft_lease", {
    p_room_id: roomId,
    p_seconds: seconds,
    ...(token ? { p_token: token } : {}),
  });
  if (error) throw new Error(`mock draft lease failed: ${error.message}`);
  // Typed as text, but null when it was not won.
  return (data as string | null) ?? null;
}

/** Never throws. A lease already lost, or one that cannot be given back, runs out by itself. */
export async function releaseLease(admin: AdminClient, roomId: string, token: string): Promise<void> {
  try {
    const { error } = await admin.rpc("release_mock_draft_lease", { p_room_id: roomId, p_token: token });
    if (error) console.error("[mock draft] lease not released", error.message);
  } catch (error) {
    console.error("[mock draft] lease not released", error);
  }
}
