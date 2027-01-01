/**
 * Picks a person makes, and the room owner's changes to them (plan 12.6).
 *
 * Owns checking a pick request and the calls that make, change and remove picks.
 * Every request carries the pick number the browser showed, and it goes to the
 * database as sent. That number, never one read here, is what stops a double press
 * from drafting twice. The player is looked up in the room's frozen pool, so nothing
 * about them comes from the request.
 *
 * Tick the room after makePick, pickForTeam or letComputerPick answers ok: a computer
 * team may be next.
 */

import "server-only";
import { seatForRoomPick } from "../order";
import { parseEntryId, type DraftOrderType, type PoolEntry } from "../types";
import { actorName, openOwnRoom, openRoom, refuseUnless, type RoomAccess, type RoomCaller } from "./access";
import { chooseForTurn } from "./choose-pick";
import { finishRoomAfterResponse } from "./finish-room";
import { claimSlot } from "./limits";
import {
  attempt,
  callRoom,
  refuse,
  type AdminClient,
  type RefusalMessages,
  type RoomChange,
  type RoomRefusal,
  type RoomResult,
} from "./results";
import { pickPayload, readFrozenPool, type FrozenPool } from "./room-pool";
import { readPicks } from "./rows";

const ALREADY_MADE = "That pick was already made. Check the draft and try again.";
const FINISHED: RefusalMessages = { room_complete: "The draft is finished, so its picks can no longer change." };

function isPickNo(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 480;
}

async function readPool(admin: AdminClient, roomId: string): Promise<FrozenPool> {
  const pool = await readFrozenPool(admin, roomId);
  if (!pool) throw new Error("mock draft pool is missing");
  return pool;
}

function pickMessages(entry: PoolEntry): RefusalMessages {
  return {
    pick_moved: ALREADY_MADE,
    ...(entry.kind === "player" ? { player_taken: `${entry.name} was just taken. Pick someone else.` } : {}),
  };
}

/** Checks the request and finds the player. */
async function readRequest(
  { admin, room, userId }: RoomAccess,
  { pickNo, entryId }: { pickNo: unknown; entryId: unknown },
  allowed: readonly string[],
  messages: RefusalMessages = {},
): Promise<RoomRefusal | { ok: true; pickNo: number; entry: PoolEntry; pool: FrozenPool }> {
  if (!isPickNo(pickNo) || parseEntryId(entryId) === null) return refuse("invalid_input");
  const refusal = refuseUnless(room, allowed, messages) ?? (await claimSlot("pick", userId));
  if (refusal) return refusal;
  // Every rookie pick has the same entry id, because only the next one can be taken.
  const pool = await readPool(admin, room.id);
  const entry = pool.entries.find((e) => e.entryId === entryId);
  return entry ? { ok: true, pickNo, entry, pool } : refuse("entry_not_in_room");
}

interface Maker {
  madeBy: "member" | "owner" | "computer";
  seat?: number;
  name: string | undefined;
  force?: boolean;
}

async function commit(
  { admin, room, userId }: RoomAccess,
  { pickNo, entry, pool }: { pickNo: number; entry: PoolEntry; pool: FrozenPool },
  { madeBy, seat, name, force = false }: Maker,
): Promise<RoomResult<RoomChange>> {
  const result = await callRoom(
    admin,
    "mock_draft_commit_pick",
    {
      p_room_id: room.id,
      p_expected_pick_no: pickNo,
      p_entry: pickPayload(entry, pool),
      p_made_by: madeBy,
      p_actor_id: userId,
      p_actor_seat: seat,
      p_actor_name: name,
      p_force: force,
    },
    pickMessages(entry),
  );
  // The last pick ends the draft: store the grades, then the player list can go.
  if (result.ok && result.data.status === "complete") await finishRoomAfterResponse(admin, room.id);
  return result;
}

/** The caller drafts for their own team. */
export function makePick(
  caller: RoomCaller,
  code: unknown,
  input: { pickNo: unknown; entryId: unknown },
): Promise<RoomResult<RoomChange>> {
  return attempt("make pick", async () => {
    const access = await openRoom(caller, code);
    if (!access.ok) return access;
    const { mine } = access.data;
    if (!mine) return refuse("not_your_seat", { message: "You do not have a team in this room." });
    const request = await readRequest(access.data, input, ["live"]);
    if (!request.ok) return request;
    const maker: Maker = { madeBy: "member", seat: mine.seat, name: mine.display_name ?? undefined };
    return commit(access.data, request, maker);
  });
}

/** The room owner picks for whichever team is on the clock, empty or not. */
export function pickForTeam(
  caller: RoomCaller,
  code: unknown,
  input: { pickNo: unknown; entryId: unknown },
): Promise<RoomResult<RoomChange>> {
  return attempt("pick for team", async () => {
    const access = await openOwnRoom(caller, code);
    if (!access.ok) return access;
    const request = await readRequest(access.data, input, ["live"]);
    if (!request.ok) return request;
    const maker: Maker = { madeBy: "owner", name: await actorName(access.data) };
    return commit(access.data, request, maker);
  });
}

/**
 * The room owner has the computer pick now for the team on the clock, even with
 * computer picking off.
 */
export function letComputerPick(
  caller: RoomCaller,
  code: unknown,
  input: { pickNo: unknown },
): Promise<RoomResult<RoomChange>> {
  return attempt("let computer pick", async () => {
    const { pickNo } = input;
    if (!isPickNo(pickNo)) return refuse("invalid_input");
    const access = await openOwnRoom(caller, code);
    if (!access.ok) return access;
    const { admin, room, seats } = access.data;
    const early = refuseUnless(room, ["live"]);
    if (early) return early;
    if (pickNo !== room.current_pick_no) return refuse("pick_moved", { message: ALREADY_MADE });
    const limited = await claimSlot("pick", caller.userId);
    if (limited) return limited;

    const onClock = seatForRoomPick(pickNo, room.teams, room.draft_order as DraftOrderType);
    const seat = seats.find((s) => s.seat === onClock);
    if (!seat) throw new Error(`mock draft seat ${onClock} is missing`);
    const [{ picks }, pool] = await Promise.all([readPicks(admin, room.id), readPool(admin, room.id)]);
    const choice = await chooseForTurn(admin, { room, seat, pickNo, picks, pool: pool.entries });
    if (!choice) return refuse("no_choice");
    const maker: Maker = { madeBy: "computer", name: await actorName(access.data), force: true };
    return commit(access.data, { pickNo, entry: choice.entry, pool }, maker);
  });
}

const EDITABLE = ["live", "paused"];

/** The room owner replaces the player in a made pick. A live room pauses. */
export function changePick(
  caller: RoomCaller,
  code: unknown,
  input: { pickNo: unknown; entryId: unknown },
): Promise<RoomResult<RoomChange>> {
  return attempt("change pick", async () => {
    const access = await openOwnRoom(caller, code);
    if (!access.ok) return access;
    const request = await readRequest(access.data, input, EDITABLE, FINISHED);
    if (!request.ok) return request;
    return callRoom(
      access.data.admin,
      "mock_draft_change_pick",
      {
        p_room_id: access.data.room.id,
        p_pick_no: request.pickNo,
        p_entry: pickPayload(request.entry, request.pool),
        p_actor_id: caller.userId,
        p_actor_name: await actorName(access.data),
      },
      { ...pickMessages(request.entry), ...FINISHED, unchanged: "That player is already in that pick." },
    );
  });
}

function removePicks(
  caller: RoomCaller,
  code: unknown,
  action: "remove" | "undo" | "rewind",
  pickNo: unknown,
): Promise<RoomResult<RoomChange>> {
  return attempt(`${action} pick`, async () => {
    if (!isPickNo(pickNo)) return refuse("invalid_input");
    const access = await openOwnRoom(caller, code);
    if (!access.ok) return access;
    const { admin, room } = access.data;
    const refusal = refuseUnless(room, EDITABLE, FINISHED) ?? (await claimSlot("action", caller.userId));
    if (refusal) return refusal;
    return callRoom(
      admin,
      "mock_draft_remove_picks",
      {
        p_room_id: room.id,
        p_action: action,
        p_pick_no: pickNo,
        p_actor_id: caller.userId,
        p_actor_name: await actorName(access.data),
      },
      { ...FINISHED, pick_moved: "Another pick is the last one now. Check the draft and try again." },
    );
  });
}

/** Takes out one pick. That team goes on the clock for it. A live room pauses. */
export function removePick(caller: RoomCaller, code: unknown, pickNo: unknown): Promise<RoomResult<RoomChange>> {
  return removePicks(caller, code, "remove", pickNo);
}

/** `pickNo` is the lastPickNo the owner's screen showed. */
export function undoLastPick(caller: RoomCaller, code: unknown, pickNo: unknown): Promise<RoomResult<RoomChange>> {
  return removePicks(caller, code, "undo", pickNo);
}

/** Takes out that pick and every pick after it. */
export function rollBackTo(caller: RoomCaller, code: unknown, pickNo: unknown): Promise<RoomResult<RoomChange>> {
  return removePicks(caller, code, "rewind", pickNo);
}
