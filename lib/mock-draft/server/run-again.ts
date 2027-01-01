/**
 * The read behind "Run it again": the settings of a finished room and the
 * mode of each computer team, by its place in the order only. It is for someone
 * who owned the room or had a team in it. It joins nobody to the room.
 *
 * A wrong code, a closed room, an unfinished one and a room the caller was not
 * part of all get the same answer, room_closed. The slot is claimed before the
 * room is looked up, so a refusal for asking too often says nothing about it.
 */

import "server-only";
import { seatCpuPlans } from "../run-again";
import type { CpuPlan, RoomSettings } from "../types";
import { isRoomCode, openRoom, type RoomCaller } from "./access";
import { claimSlot } from "./limits";
import { attempt, ok, refuse, type RoomResult } from "./results";
import { toSeat, toSettings } from "./rows";

export interface RunAgainRoom {
  settings: RoomSettings;
  cpuPlans: CpuPlan[];
}

/** The results page asks this too, so it offers the button only to someone it works for. */
export function mayRunAgain({ isOwner, mine }: { isOwner: boolean; mine: unknown }): boolean {
  return isOwner || mine !== null;
}

export function readRunAgainRoom(caller: RoomCaller, code: unknown): Promise<RoomResult<RunAgainRoom>> {
  return attempt<RunAgainRoom>("read run again", async () => {
    if (!isRoomCode(code)) return refuse("room_closed");
    const limited = await claimSlot("read", caller.userId);
    if (limited) return limited;
    const access = await openRoom(caller, code);
    if (!access.ok) {
      const hidden = access.code === "drafters_only" || access.code === "removed_by_owner";
      return hidden ? refuse("room_closed") : access;
    }
    const { room, seats } = access.data;
    if (room.status !== "complete" || !mayRunAgain(access.data)) return refuse("room_closed");
    return ok({ settings: toSettings(room), cpuPlans: seatCpuPlans(seats.map(toSeat)) });
  });
}
