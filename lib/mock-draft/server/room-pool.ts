/**
 * The frozen player pool of a started mock draft room.
 *
 * Owns saving it, reading it, deleting it, and what a pick keeps from it for good. A pool cannot change once the draft
 * has started (start-room.ts holds the room's lease while it writes), so it is kept
 * in this process for the rooms used last, and a pick does not read it again. Read
 * it only for a live or paused room.
 */

import "server-only";
import type { Json } from "@/lib/database.types";
import { savedPickFields, type PoolEntry, type PoolSnapshot } from "../types";
import type { AdminClient } from "./results";

/** About 2 MB each. */
const KEPT_ROOMS = 12;

export interface FrozenPool {
  entries: PoolEntry[];
  projectionSource: string;
  adpAsOf: string | null;
  capturedAt: string;
}

const kept = new Map<string, FrozenPool>();

export function forgetPool(roomId: string): void {
  kept.delete(roomId);
}

/** Null when the room has no pool. Throws when it could not be read. */
export async function readFrozenPool(admin: AdminClient, roomId: string): Promise<FrozenPool | null> {
  let pool = kept.get(roomId);
  if (!pool) {
    const { data, error } = await admin
      .from("mock_draft_room_pools")
      .select("pool, projection_source, adp_as_of, captured_at")
      .eq("room_id", roomId)
      .maybeSingle();
    if (error) throw new Error(`mock draft pool read failed: ${error.message}`);
    if (!data) return null;
    pool = {
      entries: data.pool as unknown as PoolEntry[],
      projectionSource: data.projection_source,
      adpAsOf: data.adp_as_of,
      capturedAt: data.captured_at,
    };
  }
  // The room used last goes to the end, so the first one is the oldest.
  kept.delete(roomId);
  kept.set(roomId, pool);
  if (kept.size > KEPT_ROOMS) kept.delete(kept.keys().next().value as string);
  return pool;
}

const positive = (value: number | null | undefined) => (typeof value === "number" && value > 0 ? value : null);

/**
 * The p_entry every pick is saved with: the fields the room shows, and for a player the
 * draft position and age the pool had. The pool goes when the draft ends, so these are
 * kept with the pick. Null when the pool has none, never zero. The room itself does not
 * read them back.
 *
 * Two of the saved columns are not what their names suggest, which matters to anything
 * that compares them later. adp_as_of is one date for the whole pool, when the room's
 * ADP list last changed, not when this player's ADP did, and it is null when no change
 * was found even though adp is set. player_age is the age when the draft started, not
 * at the pick. The column comment in migration 0484 reads as if the date were the
 * player's own.
 */
export function pickPayload(entry: PoolEntry, { adpAsOf }: Pick<FrozenPool, "adpAsOf">) {
  const saved = { ...savedPickFields(entry) };
  if (entry.kind === "rookie_pick") return saved;
  const adp = positive(entry.adp);
  return { ...saved, adp, adpAsOf: adp === null ? null : (adpAsOf ?? null), age: positive(entry.ageDecimal) };
}

export async function savePool(admin: AdminClient, roomId: string, snapshot: PoolSnapshot): Promise<void> {
  forgetPool(roomId);
  const { error } = await admin.from("mock_draft_room_pools").upsert(
    {
      room_id: roomId,
      pool: snapshot.entries as unknown as NonNullable<Json>,
      projection_source: snapshot.projectionSource,
      adp_as_of: snapshot.adpAsOf,
      captured_at: snapshot.capturedAt,
    },
    { onConflict: "room_id" },
  );
  if (error) throw new Error(`mock draft pool was not saved: ${error.message}`);
}

/** When a draft ends. A failure is only logged: the draft itself is safe. */
export async function deletePool(admin: AdminClient, roomId: string): Promise<void> {
  forgetPool(roomId);
  const { error } = await admin.from("mock_draft_room_pools").delete().eq("room_id", roomId);
  if (error) console.error("[mock draft] finished pool not deleted", error.message);
}
