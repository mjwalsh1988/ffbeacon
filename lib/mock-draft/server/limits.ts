/**
 * Rate limits for mock draft rooms.
 *
 * Owns the size of every limit. They are counted per member, by the verified user
 * id the caller passed, through the site's one limiter (lib/rate-limit-claim.ts),
 * which refuses when it cannot count. Claim a slot after the request has been
 * checked and before the expensive work.
 */

import "server-only";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { refuse, type RoomRefusal } from "./results";

interface Limit {
  bucket: string;
  max: number;
  windowSeconds: number;
}

export const ROOM_LIMITS = {
  /**
   * One at a time. This is also what makes the open room count safe: two requests
   * sent together cannot both pass it.
   */
  createBurst: { bucket: "mock-draft-create-burst", max: 1, windowSeconds: 5 },
  create: { bucket: "mock-draft-create", max: 20, windowSeconds: 3600 },
  /** Builds a pool, the most expensive thing a room does. */
  start: { bucket: "mock-draft-start", max: 6, windowSeconds: 300 },
  /** Room for an open page that polls every 3 seconds, in a few tabs. */
  read: { bucket: "mock-draft-read", max: 120, windowSeconds: 60 },
  /** An owner may draft for every team by hand. */
  pick: { bucket: "mock-draft-pick", max: 60, windowSeconds: 60 },
  /** Seats, names, pause, undo and the other room controls. */
  action: { bucket: "mock-draft-action", max: 60, windowSeconds: 60 },
  /** Queue moves and list settings. */
  view: { bucket: "mock-draft-view", max: 120, windowSeconds: 60 },
  /** Reads a whole ranking board. */
  board: { bucket: "mock-draft-board", max: 10, windowSeconds: 60 },
  /** Lists every offered board and its publisher. Apart from "board", so opening the picker costs no choice. */
  boards: { bucket: "mock-draft-boards", max: 20, windowSeconds: 60 },
  /** The whole player list, which a browser needs once per visit. */
  pool: { bucket: "mock-draft-pool", max: 20, windowSeconds: 60 },
  /** Normal use is 2 a minute per open tab. */
  heartbeat: { bucket: "mock-draft-heartbeat", max: 30, windowSeconds: 60 },
  tick: { bucket: "mock-draft-tick", max: 60, windowSeconds: 60 },
} as const satisfies Record<string, Limit>;

/** Every member of a room together. High enough that no one member can use it up. */
export const ROOM_TICK_LIMIT: Limit = { bucket: "mock-draft-tick-room", max: 900, windowSeconds: 60 };

async function claim(limit: Limit, sharedKey: string): Promise<RoomRefusal | null> {
  let broken = false;
  const claimed = await claimRateLimitSlot({ ...limit, sharedKey, onFailure: () => (broken = true) });
  if (claimed) return null;
  return refuse(broken ? "failed" : "rate_limited");
}

/** Null when there was a slot, otherwise the refusal to return. */
export function claimSlot(limit: keyof typeof ROOM_LIMITS, userId: string): Promise<RoomRefusal | null> {
  return claim(ROOM_LIMITS[limit], `user:${userId}`);
}

export function claimRoomTickSlot(roomId: string): Promise<RoomRefusal | null> {
  return claim(ROOM_TICK_LIMIT, `room:${roomId}`);
}

/**
 * Taking a team after the start, per member and room. Taking a team restarts its
 * clock, so leaving and coming back over and over would hold up the draft.
 */
export const LIVE_SEAT_LIMIT: Limit = { bucket: "mock-draft-live-seat", max: 3, windowSeconds: 600 };

export function claimLiveSeatSlot(roomId: string, userId: string): Promise<RoomRefusal | null> {
  // The room is in the bucket, so the key is the one account deletion removes.
  return claim({ ...LIVE_SEAT_LIMIT, bucket: `${LIVE_SEAT_LIMIT.bucket}:${roomId}` }, `user:${userId}`);
}

/** Taking a team before the start, per member and room. */
export const LOBBY_SEAT_LIMIT: Limit = { bucket: "mock-draft-lobby-seat", max: 10, windowSeconds: 600 };

export function claimLobbySeatSlot(roomId: string, userId: string): Promise<RoomRefusal | null> {
  return claim({ ...LOBBY_SEAT_LIMIT, bucket: `${LOBBY_SEAT_LIMIT.bucket}:${roomId}` }, `user:${userId}`);
}
