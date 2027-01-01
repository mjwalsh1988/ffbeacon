/**
 * The public draft card: switching it on and off, and the public read (design spec 2,
 * part A).
 *
 * Owns the mock_draft_shares table. A row means the drafter of that team made its card
 * public. Its token is 128 random bits and the only way in: it is not made from the
 * room, the team or the account. Switching off deletes the row, so the old address is
 * dead for good and switching on again makes a new one.
 *
 * The team is always looked up by the verified member id, never taken from the request.
 * To the public there is one kind of "no": readPublicCard answers null for a wrong
 * token, a dead one, a switched off feature, a closed room and a suspended account
 * alike. A read that failed throws, so it is never mistaken for one of those.
 */

import "server-only";
import { randomBytes } from "node:crypto";
import { readAccountSuspended } from "@/lib/account-tracking/suspension";
import { readOnTheClockSettings } from "@/lib/on-the-clock/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildDraftCard, type DraftCardData, type DraftCardInput } from "../draft-card";
import { awardsWithoutGrades } from "../draft-results";
import { readMockDraftSettingsForEdit } from "../settings-store";
import { isRoomCode, openRoom, refuseUnless, type RoomAccess, type RoomCaller } from "./access";
import { finishRoom, readStoredResults } from "./finish-room";
import { claimSlot } from "./limits";
import { loadResultPlayers, type ResultPlayers } from "./load-players";
import { checkName, hasBlockedWord } from "./names";
import { attempt, ok, refuse, type AdminClient, type RoomResult } from "./results";
import { readPicks, readRoomRow, readSeatRows, statusOf, toSettings } from "./rows";

export const SHARE_TOKEN = /^[0-9a-f]{32}$/;

/** What the card's own drafter gets back. */
export interface MyShare {
  token: string;
  shownName: string;
}

const NOT_FINISHED = "The draft is not finished yet.";

/** The caller's own team in a finished room. */
async function openFinishedTeam(
  caller: RoomCaller,
  code: unknown,
): Promise<RoomResult<RoomAccess & { mine: NonNullable<RoomAccess["mine"]> }>> {
  const access = await openRoom(caller, code);
  if (!access.ok) return access;
  const { room, mine } = access.data;
  const refusal = refuseUnless(room, ["complete"], {
    room_lobby: NOT_FINISHED,
    room_live: NOT_FINISHED,
    room_paused: NOT_FINISHED,
  });
  if (refusal) return refusal;
  if (!mine) return refuse("not_your_seat", { message: "You do not have a team in this room." });
  return ok({ ...access.data, mine });
}

async function readOwnRow(admin: AdminClient, roomId: string, seat: number, userId: string): Promise<MyShare | null> {
  const { data, error } = await admin
    .from("mock_draft_shares")
    .select("token, shown_name")
    .eq("room_id", roomId)
    .eq("seat", seat)
    .eq("member_id", userId)
    .maybeSingle();
  if (error) throw new Error(`mock draft share read failed: ${error.message}`);
  return data && { token: data.token, shownName: data.shown_name };
}

/** For the results page, which has just claimed a read. Null when the card is off. */
export function readMyShare(caller: RoomCaller, code: unknown): Promise<RoomResult<MyShare | null>> {
  return attempt<MyShare | null>("read share", async () => {
    const team = await openFinishedTeam(caller, code);
    if (!team.ok) return team;
    const { admin, room, mine } = team.data;
    return ok(await readOwnRow(admin, room.id, mine.seat, caller.userId));
  });
}

/** Makes the card public, or saves its name. A card that is on keeps its address. */
export function turnOnShare(caller: RoomCaller, code: unknown, shownName: unknown): Promise<RoomResult<MyShare>> {
  return attempt("turn on share", async () => {
    if (typeof shownName !== "string") return refuse("invalid_input");
    // Checked before the slot, so a refused request uses up none of the member's actions.
    if (!isRoomCode(code)) return refuse("room_closed");
    const name = checkName(shownName, caller.settings);
    if (!name.ok) return name;
    const limited = await claimSlot("action", caller.userId);
    if (limited) return limited;
    const team = await openFinishedTeam(caller, code);
    if (!team.ok) return team;
    const { admin, room, mine } = team.data;
    // Without stored results the address would open nothing.
    if (!(await finishRoom(admin, room.id))) return refuse("failed");

    // Two presses at once: the first row stays, so both get the same address.
    const { error } = await admin.from("mock_draft_shares").upsert(
      {
        room_id: room.id,
        seat: mine.seat,
        member_id: caller.userId,
        token: randomBytes(16).toString("hex"),
        shown_name: name.data,
      },
      { onConflict: "room_id,seat", ignoreDuplicates: true },
    );
    if (error) throw new Error(`mock draft share was not saved: ${error.message}`);
    const saved = await readOwnRow(admin, room.id, mine.seat, caller.userId);
    if (!saved) throw new Error("mock draft share was not there after it was saved");
    if (saved.shownName !== name.data) {
      const renamed = await admin
        .from("mock_draft_shares")
        .update({ shown_name: name.data })
        .eq("room_id", room.id)
        .eq("seat", mine.seat)
        .eq("member_id", caller.userId);
      if (renamed.error) throw new Error(`mock draft share name was not saved: ${renamed.error.message}`);
    }
    return ok({ token: saved.token, shownName: name.data });
  });
}

/** Ends the address. Fine when the card is off already. */
export function turnOffShare(caller: RoomCaller, code: unknown): Promise<RoomResult<null>> {
  return attempt<null>("turn off share", async () => {
    if (!isRoomCode(code)) return refuse("room_closed");
    const limited = await claimSlot("action", caller.userId);
    if (limited) return limited;
    const team = await openFinishedTeam(caller, code);
    if (!team.ok) return team;
    const { admin, room, mine } = team.data;
    const { error } = await admin
      .from("mock_draft_shares")
      .delete()
      .eq("room_id", room.id)
      .eq("seat", mine.seat)
      .eq("member_id", caller.userId);
    if (error) throw new Error(`mock draft share was not removed: ${error.message}`);
    return ok(null);
  });
}

/** What buildDraftCard needs to know about each player, from the shared read. */
export function cardPlayers({ playerSlugs, entries }: ResultPlayers): DraftCardInput["players"] {
  return Object.fromEntries(
    entries.flatMap((entry) =>
      entry.kind === "player"
        ? [[entry.playerId, { slug: playerSlugs[entry.playerId] ?? null, sleeperId: entry.sleeperId }]]
        : [],
    ),
  );
}

/** The card behind a public address, or null. Throws when a read failed. */
export async function readPublicCard(token: string): Promise<DraftCardData | null> {
  if (!SHARE_TOKEN.test(token)) return null;
  const admin = createAdminClient();
  // Not getMockDraftSettings: after a failed read it says the feature is off.
  const stored = await readMockDraftSettingsForEdit(admin);
  if (!stored.ok) throw new Error("mock draft settings read failed");
  const { settings } = stored;
  if (!settings.feature.enabled) return null;

  const { data: share, error } = await admin
    .from("mock_draft_shares")
    .select("room_id, seat, member_id, shown_name")
    .eq("token", token)
    .maybeSingle();
  if (error) throw new Error(`mock draft share read failed: ${error.message}`);
  if (!share) return null;

  const room = await readRoomRow(admin, { id: share.room_id });
  if (!room || statusOf(room) !== "complete") return null;
  const [results, seats] = await Promise.all([readStoredResults(admin, room.id), readSeatRows(admin, room.id)]);
  if (!results) return null;
  if (seats.find((seat) => seat.seat === share.seat)?.member_id !== share.member_id) return null;
  // Read now, and thrown when it cannot be: a list that is unread or old would show the card.
  if (await readAccountSuspended(share.member_id)) return null;

  const [{ picks }, grading] = await Promise.all([readPicks(admin, room.id), readOnTheClockSettings(admin)]);
  // With the switch unread, nobody knows whether the grade may be shown.
  if (!grading.ok) throw new Error("mock draft grade settings read failed");
  const players = await loadResultPlayers(picks.filter((pick) => pick.seat === share.seat));
  // The blocked words can change after the name was saved.
  const mayShowName =
    !settings.blockedWordsUnreadable && !hasBlockedWord(share.shown_name, settings.blockedWords);
  const { teams, rounds, lineup } = toSettings(room);
  const showsGrades = grading.settings.grades.enabled;
  return buildDraftCard({
    name: mayShowName ? share.shown_name : `Team ${share.seat}`,
    seat: share.seat,
    teams,
    rounds,
    lineup,
    formatName: results.formatName,
    valueSourceName: results.valueSourceName,
    finishedAt: room.completed_at ?? results.computedAt,
    picks,
    grades: showsGrades ? results.grades : null,
    lineups: results.lineups,
    awards: showsGrades ? results.awards : awardsWithoutGrades(results.awards),
    steals: results.steals,
    players: cardPlayers(players),
  });
}
