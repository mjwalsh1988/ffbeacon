/**
 * "Your mock drafts" on the landing page (design spec section 16).
 *
 * Owns listing the rooms a member owns or has a team in: open ones, then finished
 * ones, the latest ten of each. A closed room is left out, because nobody can open
 * it. It opens no room, so it joins the member to none. The answer has no account
 * id and nobody else's grade, and a failed read is "failed", never an empty list.
 */

import "server-only";
import { readOnTheClockSettings } from "@/lib/on-the-clock/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { seatForRoomPick } from "../order";
import type { DraftOrderType, RoomStatus } from "../types";
import type { RoomCaller } from "./access";
import { readTeamGrades, type TeamGrade } from "./finish-room";
import { claimSlot } from "./limits";
import { attempt, ok, refuse, type AdminClient, type RoomResult } from "./results";
import { readRoomFormat, type RoomRow } from "./rows";

export interface MyRoom {
  code: string;
  name: string;
  status: Exclude<RoomStatus, "closed">;
  teams: number;
  /** Null when the format could not be named. */
  formatName: string | null;
  currentPickNo: number | null;
  /** ISO time: when it finished, or for an open room when it was last used. */
  at: string | null;
  /** True when the draft is live and the member's team is on the clock. */
  myTurn: boolean;
  /**
   * The member's team in a finished room. Null when it has no grade. Left out when there
   * is none to expect or to tell: no team, grades switched off, or a failed read.
   */
  grade?: TeamGrade | null;
}

export interface MyRooms {
  open: MyRoom[];
  finished: MyRoom[];
  /** True when there are older ones that are not listed. */
  moreOpen: boolean;
  moreFinished: boolean;
}

const SHOWN = 10;
const COLUMNS =
  "id, share_code, name, status, teams, draft_kind, format_slug, current_pick_no, draft_order, last_activity_at, completed_at";

type ListedRow = Pick<
  RoomRow,
  "id" | "share_code" | "name" | "status" | "teams" | "draft_kind" | "format_slug" | "current_pick_no" | "draft_order" | "completed_at"
> & { last_activity_at: string; mySeat: number | null };

type Group = "open" | "finished";

const timeOf = (row: ListedRow, group: Group) => (group === "open" ? row.last_activity_at : row.completed_at);

/** One more than is shown, so the answer can say that there are more. */
async function readGroup(admin: AdminClient, userId: string, group: Group, by: "owner" | "seat"): Promise<ListedRow[]> {
  const rooms = admin.from("mock_draft_rooms");
  const mine =
    by === "owner"
      ? rooms.select(COLUMNS).eq("owner_id", userId).is("closed_at", null)
      : rooms
          .select(`${COLUMNS}, mock_draft_seats!inner(seat)`)
          .eq("mock_draft_seats.member_id", userId)
          .is("closed_at", null);
  const wanted = group === "open" ? mine.neq("status", "complete") : mine.eq("status", "complete");
  const { data, error } = await wanted
    .order(group === "open" ? "last_activity_at" : "completed_at", { ascending: false, nullsFirst: false })
    .order("id", { ascending: true })
    .limit(SHOWN + 1);
  if (error) throw new Error(`mock draft own rooms read failed: ${error.message}`);
  return (data ?? []).map((row) => {
    const joined = by === "seat" ? (row as { mock_draft_seats?: { seat: number }[] }).mock_draft_seats : null;
    return { ...row, mySeat: joined?.[0]?.seat ?? null };
  });
}

/**
 * The latest of both reads together, each room once, in the order the reads used. The
 * seat read comes second and wins, because only it knows the member's team. Both reads
 * have the same order and length, so it holds every listed room the member has a team in.
 */
async function readBoth(admin: AdminClient, userId: string, group: Group): Promise<ListedRow[]> {
  const found = await Promise.all([readGroup(admin, userId, group, "owner"), readGroup(admin, userId, group, "seat")]);
  const time = (row: ListedRow) => Date.parse(timeOf(row, group) ?? "") || 0;
  return [...new Map(found.flat().map((row) => [row.id, row])).values()].sort(
    (a, b) => time(b) - time(a) || (a.id < b.id ? -1 : 1),
  );
}

function isMyTurn({ status, current_pick_no, teams, draft_order, mySeat }: ListedRow): boolean {
  if (status !== "live" || current_pick_no === null || mySeat === null) return false;
  return seatForRoomPick(current_pick_no, teams, draft_order as DraftOrderType) === mySeat;
}

/** By room id. A grade that cannot be read must not cost the member the list. */
async function readGrades(admin: AdminClient, rows: ListedRow[]): Promise<Map<string, TeamGrade | null>> {
  const mine = rows.flatMap((row) => (row.mySeat === null ? [] : [{ roomId: row.id, seat: row.mySeat }]));
  if (mine.length === 0) return new Map();
  const switches = await readOnTheClockSettings(admin);
  if (!switches.ok || !switches.settings.grades.enabled) return new Map();
  return readTeamGrades(admin, mine).catch((error: unknown) => {
    console.error("[mock draft] grades not read in own rooms", error);
    return new Map();
  });
}

export function readMyRooms(caller: RoomCaller): Promise<RoomResult<MyRooms>> {
  return attempt("read own rooms", async () => {
    if (!caller.settings.feature.enabled) return refuse("feature_off");
    const limited = await claimSlot("read", caller.userId);
    if (limited) return limited;
    const admin = createAdminClient();
    const [open, finished] = await Promise.all([
      readBoth(admin, caller.userId, "open"),
      readBoth(admin, caller.userId, "finished"),
    ]);
    const grades = await readGrades(admin, finished.slice(0, SHOWN));
    const toList = (rows: ListedRow[], group: Group) =>
      Promise.all(
        rows.slice(0, SHOWN).map(async (row): Promise<MyRoom> => {
          // Remembered per format. A name that is missing must not cost the member the list.
          const format = await readRoomFormat(admin, row).catch((error: unknown) => {
            console.error("[mock draft] format not named in own rooms", error);
            return null;
          });
          return {
            code: row.share_code,
            name: row.name,
            status: row.status as MyRoom["status"],
            teams: row.teams,
            formatName: format?.displayName ?? null,
            currentPickNo: row.current_pick_no,
            at: timeOf(row, group),
            myTurn: isMyTurn(row),
            ...(grades.has(row.id) ? { grade: grades.get(row.id) } : {}),
          };
        }),
      );
    return ok({
      open: await toList(open, "open"),
      finished: await toList(finished, "finished"),
      moreOpen: open.length > SHOWN,
      moreFinished: finished.length > SHOWN,
    });
  });
}
