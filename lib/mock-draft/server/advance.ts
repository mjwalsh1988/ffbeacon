/**
 * Moving a mock draft forward when no person has to (plan section 8).
 *
 * Owns advanceRoom, the one place that makes a pick because a clock ran out or a
 * computer team is up. Three things call it: a route after a pick, a browser whose
 * countdown reached zero (both through tickRoom), and the worker. The room's lease
 * lets one of them work at a time. The database checks the pick number and the
 * deadline again under its own lock, so a lost lease can waste work but never make a
 * wrong pick.
 *
 * A run that waits for a deadline holds the lease, so it sleeps a second at most
 * and then looks at the room's version: someone may have picked, paused or sat
 * down.
 *
 * It never throws, and each call does a bounded amount of work. When the computer
 * has nobody it may take, the room is paused with a line in the chat: trying the
 * same pick again would give the same answer.
 */

import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { roundForPick, seatForRoomPick } from "../order";
import { savedPickFields, type DraftOrderType, type PoolEntry, type RoomPick } from "../types";
import { openRoom, type RoomCaller } from "./access";
import { chooseForTurn } from "./choose-pick";
import { finishRoom } from "./finish-room";
import { releaseLease, takeLease } from "./lease";
import { claimRoomTickSlot, claimSlot } from "./limits";
import { attempt, callRoom, ok, type AdminClient, type RoomChange, type RoomResult } from "./results";
import { postSystemLine } from "./room-controls";
import { pickPayload, readFrozenPool } from "./room-pool";
import { readPicks, readRoomRow, readSeatRows, type RoomRow, type SeatRow } from "./rows";

export interface AdvanceOptions {
  /** Most picks in one call. */
  maxPicks?: number;
  /** No new pick starts after this long. At most 285 seconds, the longest lease less its spare. */
  budgetMs?: number;
  /** Also wait, inside the budget, for the next deadline. */
  waitForDue?: boolean;
  /**
   * The worker's: when nobody has been in the room for two minutes, stop honoring
   * people's clocks and pick at the computer's speed. Checked again before each pick.
   */
  finishUnattended?: boolean;
}

export type AdvanceOutcome =
  /** No such room, or it is not live. */
  | "not_live"
  /** Someone else is moving or changing it. */
  | "busy"
  /** Nothing is due. See dueAt. */
  | "waiting"
  /** More is due, but this call did its share. Call again. */
  | "more"
  /** The last pick was made. */
  | "complete"
  /** The computer had nobody it may pick, so the room is paused. */
  | "stuck"
  /** A read or write broke. It was logged. */
  | "failed";

export interface AdvanceResult {
  outcome: AdvanceOutcome;
  picksMade: number;
  /** When the next automatic pick is due. Null when nothing is timed, or not known. */
  dueAt: string | null;
}

export const DEFAULT_MAX_PICKS = 60;
export const DEFAULT_BUDGET_MS = 20_000;
/** With the spare below, the longest lease the database gives: 300 seconds. */
const MAX_BUDGET_MS = 285_000;
/** The longest sleep between two looks at the room. */
const LOOK_AGAIN_MS = 1000;
/** Nobody seen for this long means nobody is present (plan 8.4). */
export const UNATTENDED_AFTER_MS = 2 * 60_000;
/** Refusals in a row before leaving the room to whoever is changing it. */
const MAX_REFUSALS = 3;
/** On top of the budget, for the pick being made when it ran out. */
const LEASE_SPARE_SECONDS = 15;
/** The database compares with its own clock, which may be a little behind. */
const CLOCK_SPARE_MS = 100;

interface Turn {
  room: RoomRow;
  seats: SeatRow[];
  picks: RoomPick[];
  /** Nobody is present, and the caller asked to finish the draft. */
  unattended: boolean;
}

async function readUnattended(admin: AdminClient, roomId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("mock_draft_member_views")
    .select("last_seen_at")
    .eq("room_id", roomId)
    .not("last_seen_at", "is", null)
    .order("last_seen_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(`mock draft last seen read failed: ${error.message}`);
  const seen = data?.[0]?.last_seen_at;
  return !seen || Date.parse(seen) < Date.now() - UNATTENDED_AFTER_MS;
}

/** Goes up with every change to the room. Null when the room is gone. */
async function readVersion(admin: AdminClient, roomId: string): Promise<number | null> {
  const { data, error } = await admin.from("mock_draft_rooms").select("version").eq("id", roomId).maybeSingle();
  if (error) throw new Error(`mock draft version read failed: ${error.message}`);
  return data?.version ?? null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Null when there is nothing to move. */
async function readTurn(admin: AdminClient, roomId: string, finishUnattended: boolean): Promise<Turn | null> {
  const room = await readRoomRow(admin, { id: roomId });
  if (!room || room.closed_at !== null || room.status !== "live" || room.current_pick_no === null) return null;
  const [seats, { picks }, unattended] = await Promise.all([
    readSeatRows(admin, roomId),
    readPicks(admin, roomId),
    finishUnattended ? readUnattended(admin, roomId) : false,
  ]);
  return { room, seats, picks, unattended };
}

/** When something is due for this turn, in ms. Null when there is nothing to wait for. */
function dueTime({ room, picks, unattended }: Turn, seat: SeatRow): number | null {
  const deadline = room.pick_deadline_at === null ? null : Date.parse(room.pick_deadline_at);
  if (!room.cpu_autopick) return deadline;
  // A computer team with no deadline had a member whose account was deleted, in a
  // room with no timer. Nothing else would ever pick for it.
  if (deadline === null && (seat.is_computer || seat.autopick)) return 0;
  if (!unattended) return deadline;
  const turnBegan = Math.max(Date.parse(room.started_at ?? "") || 0, ...picks.map((p) => Date.parse(p.pickedAt)));
  return Math.min(deadline ?? Infinity, turnBegan + room.cpu_pick_speed_seconds * 1000);
}

/** The room after a computer team's pick, without reading it again. */
function afterPick(turn: Turn, entry: PoolEntry, pickNo: number, seat: number, change: RoomChange): Turn {
  const { room, picks } = turn;
  const pick: RoomPick = {
    ...savedPickFields(entry),
    pickNo,
    round: roundForPick(pickNo, room.teams),
    seat,
    seq: change.seq ?? 0,
    pickedAt: change.pickedAt ?? new Date().toISOString(),
    madeBy: "computer",
    changed: false,
  };
  return {
    ...turn,
    room: {
      ...room,
      version: change.version,
      current_pick_no: change.currentPickNo,
      pick_deadline_at: change.deadlineAt,
    },
    picks: [...picks, pick],
  };
}

async function pauseStuck(admin: AdminClient, roomId: string, seat: number): Promise<void> {
  console.error(`[mock draft] nobody the computer may pick for team ${seat}, pausing room ${roomId}`);
  const paused = await callRoom(admin, "mock_draft_set_state", {
    p_room_id: roomId,
    p_action: "pause",
    // Without a name the pause would be put down to the room owner.
    p_actor_name: "FF Beacon",
  });
  if (!paused.ok) return;
  const line = `Paused because the computer has nobody it may pick for Team ${seat}. The room owner can set "When time runs out" to Wait, resume, and pick for them.`;
  await postSystemLine(admin, roomId, line);
}

async function run(
  admin: AdminClient,
  roomId: string,
  options: AdvanceOptions,
  budgetMs: number,
): Promise<AdvanceResult> {
  const {
    maxPicks = DEFAULT_MAX_PICKS,
    waitForDue = false,
    finishUnattended = false,
  } = options;
  const stopAt = Date.now() + budgetMs;
  let picksMade = 0;
  let refusals = 0;
  /** Null means read the room again. */
  let turn: Turn | null = null;
  const end = (outcome: AdvanceOutcome, dueAt: string | null = null) => ({ outcome, picksMade, dueAt });

  for (;;) {
    const current: Turn | null = turn ?? (await readTurn(admin, roomId, finishUnattended));
    if (!current) return end("not_live");
    // Typed one by one: the loop feeds them back into turn, which TypeScript cannot follow.
    const room: RoomRow = current.room;
    const seats: SeatRow[] = current.seats;
    const picks: RoomPick[] = current.picks;
    const unattended: boolean = current.unattended;
    const pickNo = room.current_pick_no as number;
    const onClock = seatForRoomPick(pickNo, room.teams, room.draft_order as DraftOrderType);
    const seat: SeatRow | undefined = seats.find((s) => s.seat === onClock);
    if (!seat) throw new Error(`mock draft seat ${onClock} is missing`);

    const due = dueTime(current, seat);
    if (due === null) return end("waiting");
    const dueAt = new Date(due).toISOString();
    const now = Date.now();
    if (due > now) {
      // Unasked, only a deadline about to pass is waited for, so that a small
      // difference between this clock and the database's does not stop a chain.
      const tooFar = !waitForDue && due - now > LOOK_AGAIN_MS;
      if (tooFar || due + CLOCK_SPARE_MS >= stopAt) return end("waiting", dueAt);
      await sleep(Math.min(due - now + CLOCK_SPARE_MS, LOOK_AGAIN_MS));
      // Someone may have picked, paused or sat down. One small read tells. Who is
      // present is read with the whole turn, so finishing reads it all again.
      const same = !finishUnattended && Date.now() < due && (await readVersion(admin, roomId)) === room.version;
      turn = same ? current : null;
      continue;
    }

    if (!room.cpu_autopick) {
      // Nobody is picked for. The passed deadline goes, and the person stays up.
      const expired = await callRoom(admin, "mock_draft_set_state", { p_room_id: roomId, p_action: "expire_clock" });
      // The database's clock is behind this one. Wait a moment and ask again.
      if (!expired.ok && expired.code === "not_due" && ++refusals < MAX_REFUSALS) {
        await sleep(CLOCK_SPARE_MS);
        turn = null;
        continue;
      }
      return end(!expired.ok && expired.code === "failed" ? "failed" : "waiting", expired.ok ? null : dueAt);
    }
    if (picksMade >= maxPicks || now >= stopAt) return end("more", dueAt);

    const pool = await readFrozenPool(admin, roomId);
    if (!pool) throw new Error("mock draft pool is missing");
    const choice = await chooseForTurn(admin, { room, seat, pickNo, picks, pool: pool.entries });
    if (!choice) {
      await pauseStuck(admin, roomId, onClock);
      return end("stuck");
    }

    const timedOut: boolean = !seat.is_computer && !seat.autopick;
    // No actor id: with one, the function takes this for the room owner's own request.
    const result: RoomResult<RoomChange> = await callRoom(admin, "mock_draft_commit_pick", {
      p_room_id: roomId,
      p_expected_pick_no: pickNo,
      p_entry: pickPayload(choice.entry, pool),
      p_made_by: timedOut ? "timer" : "computer",
      p_force: unattended,
    });
    if (!result.ok) {
      if (result.code === "failed") return end("failed");
      refusals += 1;
      if (refusals >= MAX_REFUSALS) return end("busy", result.room?.deadlineAt ?? null);
      if (result.code === "not_due") await sleep(CLOCK_SPARE_MS);
      turn = null;
      continue;
    }

    refusals = 0;
    picksMade += 1;
    if (result.data.status === "complete") {
      await finishRoom(admin, roomId);
      return end("complete");
    }
    // A missed pick can turn autopick on, and an empty room may not stay empty.
    turn = timedOut || unattended ? null : afterPick(current, choice.entry, pickNo, onClock, result.data);
  }
}

/** For the worker. It checks no person, so never pass it an id from a request. */
export async function advanceRoom(roomId: string, options: AdvanceOptions = {}): Promise<AdvanceResult> {
  try {
    const admin = createAdminClient();
    const budgetMs = Math.min(options.budgetMs ?? DEFAULT_BUDGET_MS, MAX_BUDGET_MS);
    const seconds = Math.ceil(budgetMs / 1000) + LEASE_SPARE_SECONDS;
    const lease = await takeLease(admin, roomId, seconds);
    if (!lease) return { outcome: "busy", picksMade: 0, dueAt: null };
    try {
      return await run(admin, roomId, options, budgetMs);
    } finally {
      await releaseLease(admin, roomId, lease);
    }
  } catch (error) {
    console.error("[mock draft] advance failed", error);
    return { outcome: "failed", picksMade: 0, dueAt: null };
  }
}

/**
 * advanceRoom for a route: after a pick, a start or a resume, and when a browser's
 * countdown reaches zero. The caller must be able to open the room. An early call does
 * nothing, because the deadline comes from the database. The route sets `options`,
 * never the request.
 */
export function tickRoom(
  caller: RoomCaller,
  code: unknown,
  { ownChange = false, ...options }: Omit<AdvanceOptions, "finishUnattended"> & { ownChange?: boolean } = {},
): Promise<RoomResult<AdvanceResult>> {
  return attempt("tick room", async () => {
    // The caller's own change may have cost them their place, as leaving a team does.
    const access = await openRoom(caller, code, { toTakeSeat: ownChange });
    if (!access.ok) return access;
    const { room } = access.data;
    if (room.status !== "live") return ok<AdvanceResult>({ outcome: "not_live", picksMade: 0, dueAt: null });
    const limited = (await claimSlot("tick", caller.userId)) ?? (await claimRoomTickSlot(room.id));
    return limited ?? ok(await advanceRoom(room.id, options));
  });
}
