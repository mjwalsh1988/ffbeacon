/**
 * What the results page of a mock draft gets (plan section 12.7).
 *
 * Owns the one read behind it: the room, its teams and picks, and the stored grades
 * and lineup ranking. Who may open it is decided by openRoom, as for the room. It
 * holds no account id and no email address.
 *
 * A finished draft whose grades are not stored yet gets them here. When that fails
 * the rest still comes back, with gradesFailed true, so the page can say the grades
 * could not be loaded and not that there are none. While On The Clock has grades
 * switched off they are held back with gradesOff true. They stay stored.
 */

import "server-only";
import { readOnTheClockSettings } from "@/lib/on-the-clock/settings";
import { awardsWithoutGrades, type DraftResults } from "../draft-results";
import type { RoomPick, RoomSettings, Seat } from "../types";
import { openRoom, type RoomCaller } from "./access";
import { finishRoom } from "./finish-room";
import { claimSlot } from "./limits";
import { attempt, ok, type RoomResult } from "./results";
import { readPicks, readRoomFormat, toSeat, toSettings } from "./rows";
import { mayRunAgain } from "./run-again";

export type RoomResults =
  | { finished: false; code: string; roomName: string }
  | {
      finished: true;
      code: string;
      roomName: string;
      settings: RoomSettings;
      /** The format's name when the draft finished, or its name now when no results are stored. */
      formatName: string;
      /** ISO time of the last pick. */
      finishedAt: string | null;
      seats: Seat[];
      picks: RoomPick[];
      /** The reader's team. Null for a watcher. */
      mySeat: number | null;
      /** The reader owned the room or had a team, so "Run it again" can fill the form. */
      canRunAgain: boolean;
      /** Null when the draft could not be graded, or with gradesFailed or gradesOff. */
      grades: DraftResults["grades"];
      /** Null when there were no projections, or with gradesFailed. */
      lineups: DraftResults["lineups"];
      /** Null when they could not be worked out. With no grades to show, without the one that says a grade. */
      awards: DraftResults["awards"];
      /** Empty when there were none. Null with gradesFailed. */
      steals: DraftResults["steals"] | null;
      gradesFailed: boolean;
      /** Grading is switched off. Not a failure. */
      gradesOff: boolean;
      /** The value source the results were built with. Null with no stored results. */
      valueSourceName: string | null;
    };

export function readRoomResults(caller: RoomCaller, code: unknown): Promise<RoomResult<RoomResults>> {
  return attempt<RoomResults>("read results", async () => {
    const access = await openRoom(caller, code);
    if (!access.ok) return access;
    const limited = await claimSlot("read", caller.userId);
    if (limited) return limited;
    const { admin, room, seats, mine } = access.data;
    if (room.status !== "complete") return ok({ finished: false, code: room.share_code, roomName: room.name });
    const [{ picks }, format, results, settings] = await Promise.all([
      readPicks(admin, room.id),
      // A format can be removed later. The stored name then still opens the page.
      readRoomFormat(admin, room).catch((error: unknown) => ({ error })),
      finishRoom(admin, room.id),
      readOnTheClockSettings(admin),
    ]);
    if (!results && "error" in format) throw format.error;
    const formatName = results?.formatName ?? ("error" in format ? "" : format.displayName);
    const gradesOff = settings.ok && !settings.settings.grades.enabled;
    // With the switch unread, nobody knows whether they may be shown.
    const showsGrades = settings.ok && !gradesOff;
    const awards = results?.awards ?? null;
    return ok({
      finished: true,
      code: room.share_code,
      roomName: room.name,
      settings: toSettings(room),
      formatName,
      finishedAt: room.completed_at,
      seats: seats.map(toSeat),
      picks,
      mySeat: mine?.seat ?? null,
      canRunAgain: mayRunAgain(access.data),
      grades: showsGrades ? (results?.grades ?? null) : null,
      lineups: results?.lineups ?? null,
      awards: showsGrades ? awards : awardsWithoutGrades(awards),
      steals: results?.steals ?? null,
      gradesFailed: results === null || !settings.ok,
      gradesOff,
      valueSourceName: results?.valueSourceName ?? null,
    });
  });
}
