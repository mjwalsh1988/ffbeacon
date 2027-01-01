/**
 * The daily cleanup of mock draft rooms (plan sections 13.1, 14, 15, 21.2 and 21.3).
 *
 * Owns every rule about what time takes away from a room:
 *   1. A room that never made a pick, in the lobby or closed, is removed once it
 *      has gone unused for retention.unusedRoomHours (24). Unused means nothing
 *      changed and nobody was seen in it. The record of who was removed goes with it.
 *   2. A lobby nobody used for limits.lobbyIdleHours (24) is closed.
 *   3. A paused room nobody came back to for retention.pausedRoomHours (72) is
 *      closed. Its picks stay.
 *   4. Chat lines go retention.chatDays (30) after the room finished or closed.
 *      Lines sent after the finish go with the rest: chat closes within a day of it.
 *   5. The pool snapshot of a finished or closed room is deleted. A finished room
 *      whose grades are not stored gets them first, and keeps its pool if that fails.
 *      A finished room with neither grades nor pool is counted in every run, and fails
 *      the run only while it is new.
 *
 * Two things never happen here: a room that has a pick is never removed, and no
 * pick is ever deleted. pick_seq only goes up, so 0 means no pick was ever made,
 * and the delete itself asks for that again. The picks foreign key refuses the
 * delete of a room with picks as well.
 *
 * This walks mock draft rooms, never leagues. It checks no person, so only the
 * cleanup cron may call it.
 */

import "server-only";
import { fetchAllRows, fetchAllRowsInChunks } from "@/lib/supabase/fetch-all";
import type { MockDraftSettings } from "../settings-rules";
import type { AdminClient, RoomResult, RoomChange } from "./results";
import { storeResults } from "./finish-room";
import { closeUnattended } from "./room-controls";
import { forgetPool } from "./room-pool";

/** Ids in one delete or one `in` filter, so the request address stays short. */
const CHUNK = 100;
/** Rooms in one chat delete: a room can hold many lines and a statement has 8 seconds. */
const CHAT_CHUNK = 20;
/** Each close is its own database call. The rest wait for the next run. */
export const MAX_CLOSES_PER_RUN = 500;
export const DEFAULT_CLEANUP_BUDGET_MS = 240_000;

const HOUR_MS = 3_600_000;
/**
 * A pool put off for a draft finished longer ago than this is a failed step. A draft with
 * lost results is one only until then: nothing can bring them back.
 */
const LATE_POOL_HOURS = 48;

export interface CleanupSummary {
  roomsRemoved: number;
  lobbiesClosed: number;
  pausedClosed: number;
  /** Someone used the room between the read and the close. */
  stillInUse: number;
  /** Left for the next run by the bounds. */
  closesDeferred: number;
  /** Rooms, rooms with old chat and pools not deleted before the time ran out. */
  deletesDeferred: number;
  /** Finished rooms whose pool the time ran out before reaching. */
  poolsDeferred: number;
  /** Finished rooms with no stored results and no pool to work them out from. */
  resultsLost: number;
  chatLinesDeleted: number;
  poolsDeleted: number;
  failedSteps: string[];
}

export interface CleanupOptions {
  now?: number;
  budgetMs?: number;
  maxCloses?: number;
}

interface Run {
  admin: AdminClient;
  settings: MockDraftSettings;
  now: number;
  stopAt: number;
  closesLeft: number;
  summary: CleanupSummary;
}

function chunksOf(ids: string[], size: number): string[][] {
  return Array.from({ length: Math.ceil(ids.length / size) }, (_, i) => ids.slice(i * size, (i + 1) * size));
}

function before(run: Run, hours: number): string {
  return new Date(run.now - hours * HOUR_MS).toISOString();
}

function fail(what: string, error: { message: string } | null): void {
  if (error) throw new Error(`${what}: ${error.message}`);
}

/** Deletes a chunk at a time, and starts none after the time bound. */
async function inChunks(run: Run, ids: string[], size: number, remove: (chunk: string[]) => Promise<void>): Promise<void> {
  for (const [index, chunk] of chunksOf(ids, size).entries()) {
    if (Date.now() >= run.stopAt) {
      run.summary.deletesDeferred += ids.length - index * size;
      return;
    }
    await remove(chunk);
  }
}

/** The rooms among these that nobody was seen in since the cutoff. A heartbeat does not touch the room row. */
async function unvisited(run: Run, ids: string[], cutoff: string): Promise<string[]> {
  const seen = await fetchAllRows<{ room_id: string }>("mock draft recent visitors", (from, to) =>
    run.admin
      .from("mock_draft_member_views")
      .select("room_id")
      .in("room_id", ids)
      .gte("last_seen_at", cutoff)
      .order("room_id", { ascending: true })
      .order("member_id", { ascending: true })
      .range(from, to),
  );
  const visited = new Set(seen.map((view) => view.room_id));
  return ids.filter((id) => !visited.has(id));
}

/** Rooms with no pick ever, unused since the cutoff: waiting in the lobby, or closed. */
async function removeUnusedRooms(run: Run): Promise<void> {
  const cutoff = before(run, run.settings.retention.unusedRoomHours);
  for (const kind of ["lobby", "closed"] as const) {
    const rooms = await fetchAllRows<{ id: string }>("mock draft unused rooms", (from, to) => {
      const query = run.admin.from("mock_draft_rooms").select("id").eq("pick_seq", 0).lt("last_activity_at", cutoff);
      const only = kind === "lobby" ? query.eq("status", "lobby") : query.not("closed_at", "is", null);
      return only.order("id", { ascending: true }).range(from, to);
    });
    await inChunks(run, rooms.map((room) => room.id), CHUNK, async (ids) => {
      const unused = await unvisited(run, ids, cutoff);
      if (unused.length === 0) return;
      // Every condition again: a room may have started since it was read.
      const query = run.admin
        .from("mock_draft_rooms")
        .delete({ count: "exact" })
        .in("id", unused)
        .eq("pick_seq", 0)
        .lt("last_activity_at", cutoff);
      const { count, error } = await (kind === "lobby"
        ? query.eq("status", "lobby")
        : query.not("closed_at", "is", null));
      fail("mock draft unused rooms delete", error);
      run.summary.roomsRemoved += count ?? 0;
    });
  }
}

async function closeIdle(run: Run, status: "lobby" | "paused", hours: number): Promise<void> {
  const cutoff = before(run, hours);
  const rooms = await fetchAllRows<{ id: string }>(`mock draft idle ${status} rooms`, (from, to) =>
    run.admin
      .from("mock_draft_rooms")
      .select("id")
      .eq("status", status)
      .is("closed_at", null)
      .lt("last_activity_at", cutoff)
      // Longest left first, so rooms that keep refusing are not always at the front.
      .order("last_activity_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  let failed = 0;
  for (const [index, room] of rooms.entries()) {
    if (run.closesLeft <= 0 || Date.now() >= run.stopAt) {
      run.summary.closesDeferred += rooms.length - index;
      break;
    }
    const result: RoomResult<RoomChange> = await closeUnattended(room.id, hours * 3600);
    // Only a close or a failure uses up one of the run's closes.
    if (result.ok || result.code === "failed") run.closesLeft -= 1;
    if (result.ok) {
      if (status === "lobby") run.summary.lobbiesClosed += 1;
      else run.summary.pausedClosed += 1;
    } else if (result.code === "not_due") run.summary.stillInUse += 1;
    else if (result.code === "failed") failed += 1;
    // Any other refusal means the room was closed or finished meanwhile.
  }
  if (failed > 0) throw new Error(`${failed} ${status} rooms could not be closed`);
}

interface EndedRow {
  id: string;
  status: string;
  completed_at: string | null;
  closed_at: string | null;
}

function readRooms(run: Run, ids: string[]): Promise<EndedRow[]> {
  return fetchAllRowsInChunks<EndedRow, string>(
    "mock draft finished rooms",
    ids,
    (chunk, from, to) =>
      run.admin
        .from("mock_draft_rooms")
        .select("id, status, completed_at, closed_at")
        .in("id", chunk)
        .order("id", { ascending: true })
        .range(from, to),
    CHUNK,
  );
}

/** Lines of rooms that finished or closed long enough ago (plan 21.2). */
async function deleteOldChat(run: Run): Promise<void> {
  const cutoff = before(run, run.settings.retention.chatDays * 24);
  // Old lines only lead to the rooms. Which rooms are due goes by their own end, and a
  // due room loses every line. One with nothing but late lines is found a day later.
  const lines = await fetchAllRows<{ room_id: string }>("mock draft old chat", (from, to) =>
    run.admin
      .from("mock_draft_messages")
      .select("room_id")
      .lt("created_at", cutoff)
      .order("room_id", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  const rooms = await readRooms(run, [...new Set(lines.map((line) => line.room_id))]);
  const ended = rooms.filter((room) => {
    const at = room.completed_at ?? room.closed_at;
    return at !== null && Date.parse(at) < Date.parse(cutoff);
  });
  await inChunks(run, ended.map((room) => room.id), CHAT_CHUNK, async (ids) => {
    const { count, error } = await run.admin
      .from("mock_draft_messages")
      .delete({ count: "exact" })
      .in("room_id", ids);
    fail("mock draft old chat delete", error);
    run.summary.chatLinesDeleted += count ?? 0;
  });
}

/**
 * A pool is deleted when its draft ends, and a failure there is only logged. The
 * grades need the pool, so one is never deleted before they are stored.
 */
async function deleteFinishedPools(run: Run): Promise<void> {
  const pools = await fetchAllRows<{ room_id: string }>("mock draft pools", (from, to) =>
    run.admin.from("mock_draft_room_pools").select("room_id").order("room_id", { ascending: true }).range(from, to),
  );
  const rooms = await readRooms(run, pools.map((pool) => pool.room_id));
  const done: string[] = [];
  let ungraded = 0;
  let late = 0;
  for (const room of rooms) {
    if (room.status !== "complete") {
      if (room.closed_at !== null) done.push(room.id);
    } else if (Date.now() >= run.stopAt) {
      run.summary.poolsDeferred += 1;
      if (room.completed_at !== null && room.completed_at < before(run, LATE_POOL_HOURS)) late += 1;
    } else if ((await storeResults(run.admin, room.id)).results) done.push(room.id);
    else ungraded += 1;
  }
  await inChunks(run, done, CHUNK, async (ids) => {
    const { count, error } = await run.admin
      .from("mock_draft_room_pools")
      .delete({ count: "exact" })
      .in("room_id", ids);
    fail("mock draft finished pool delete", error);
    ids.forEach(forgetPool);
    run.summary.poolsDeleted += count ?? 0;
  });
  const problems: string[] = [];
  if (ungraded > 0) problems.push(`${ungraded} finished drafts have no stored results, so their pools are kept`);
  if (late > 0) problems.push(`${late} drafts finished more than ${LATE_POOL_HOURS} hours ago were not reached in time`);
  if (problems.length > 0) throw new Error(problems.join("; "));
}

interface UnstoredRow {
  id: string;
  completed_at: string | null;
}

/** Finished rooms with no stored results, among these ids or all. */
async function readUnstored(run: Run, ids?: string[]): Promise<UnstoredRow[]> {
  const page = (chunk: string[] | null, from: number, to: number) => {
    const query = run.admin
      .from("mock_draft_rooms")
      .select("id, completed_at")
      .eq("status", "complete")
      .is("results", null);
    return (chunk ? query.in("id", chunk) : query).order("id", { ascending: true }).range(from, to);
  };
  const what = "mock draft rooms with no results";
  return ids
    ? fetchAllRowsInChunks<UnstoredRow, string>(what, ids, page, CHUNK)
    : fetchAllRows<UnstoredRow>(what, (from, to) => page(null, from, to));
}

/**
 * Nothing can grade these again, and no other rule walks rooms without a pool. All of them
 * are counted. Only a new one fails the step, or one lost draft would fail the job every
 * day for good and hide the next failure.
 */
async function findLostResults(run: Run): Promise<void> {
  const unstored = (await readUnstored(run)).map((room) => room.id);
  const pools = await fetchAllRowsInChunks<{ room_id: string }, string>(
    "mock draft pools of rooms with no results",
    unstored,
    (chunk, from, to) =>
      run.admin
        .from("mock_draft_room_pools")
        .select("room_id")
        .in("room_id", chunk)
        .order("room_id", { ascending: true })
        .range(from, to),
    CHUNK,
  );
  const kept = new Set(pools.map((pool) => pool.room_id));
  const missing = unstored.filter((id) => !kept.has(id));
  // Asked again: a draft finishing just now stores its results, then drops its pool.
  const lost = missing.length > 0 ? await readUnstored(run, missing) : [];
  run.summary.resultsLost = lost.length;
  const since = Date.parse(before(run, LATE_POOL_HOURS));
  const recent = lost.filter((room) => room.completed_at !== null && Date.parse(room.completed_at) >= since);
  if (recent.length > 0) throw new Error(`${recent.length} finished drafts have no stored results and no player pool`);
}

/**
 * Runs every rule. One rule failing does not stop the others: it is listed in
 * failedSteps. Pass settings that were really read, never the defaults that stand
 * in for a failed read, or a longer retention time would be cut short.
 */
export async function runMockDraftCleanup(
  admin: AdminClient,
  settings: MockDraftSettings,
  options: CleanupOptions = {},
): Promise<CleanupSummary> {
  const run: Run = {
    admin,
    settings,
    now: options.now ?? Date.now(),
    stopAt: Date.now() + (options.budgetMs ?? DEFAULT_CLEANUP_BUDGET_MS),
    closesLeft: options.maxCloses ?? MAX_CLOSES_PER_RUN,
    summary: {
      roomsRemoved: 0,
      lobbiesClosed: 0,
      pausedClosed: 0,
      stillInUse: 0,
      closesDeferred: 0,
      deletesDeferred: 0,
      poolsDeferred: 0,
      resultsLost: 0,
      chatLinesDeleted: 0,
      poolsDeleted: 0,
      failedSteps: [],
    },
  };
  // Removing comes first: closing a lobby counts as a use and would put off its removal.
  const steps: [string, () => Promise<void>][] = [
    ["remove unused rooms", () => removeUnusedRooms(run)],
    ["close idle lobbies", () => closeIdle(run, "lobby", settings.limits.lobbyIdleHours)],
    ["close paused rooms", () => closeIdle(run, "paused", settings.retention.pausedRoomHours)],
    ["delete old chat", () => deleteOldChat(run)],
    ["delete finished pools", () => deleteFinishedPools(run)],
    ["check finished drafts", () => findLostResults(run)],
  ];
  for (const [name, step] of steps) {
    try {
      await step();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[mock draft] cleanup, ${name} failed`, message);
      run.summary.failedSteps.push(`${name}: ${message}`);
    }
  }
  return run.summary;
}
