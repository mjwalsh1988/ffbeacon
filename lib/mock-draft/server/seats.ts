/**
 * Teams in a mock draft room: taking, leaving, naming, ordering and handing one to
 * the computer (plan sections 8.4, 12.2, 12.6 and 12.17).
 *
 * Owns the checks before each seat function in the database. The name and badge are
 * worked out here, once, when a member takes a team, and kept on the seat.
 */

import "server-only";
import { resolveMemberBadge } from "@/lib/permissions/check";
import { offeredCpuModes, RANDOM_CPU_PLAN } from "../cpu-modes";
import type { DraftKindSlug } from "../types";
import { actorName, isSeatNumber, openOwnRoom, openRoom, refuseUnless, type RoomCaller } from "./access";
import { claimLiveSeatSlot, claimLobbySeatSlot, claimSlot } from "./limits";
import { markBack } from "./member-view";
import { isMutedInRoom } from "./mutes";
import { checkName, seatName } from "./names";
import { attempt, callRoom, ok, refuse, type RoomChange, type RoomResult } from "./results";

const OPEN = ["lobby", "live", "paused"];
const NO_TEAM = "You do not have a team in this room.";
const MOVED = "Someone else has that team now. Check the teams and try again.";
const REMOVED_NO_TEAM = "The room owner removed you from this room, so you cannot take a team here.";

/** An empty team name clears it, so it is null and not a refusal. */
function readTeamName(value: unknown, settings: RoomCaller["settings"]): RoomResult<string | null> {
  if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) return ok(null);
  return checkName(value, settings);
}

/**
 * Takes a team, before the start or from the computer after it. `displayName` is
 * used only when the account has no name to show. Without one the answer is
 * name_needed, and the browser asks for it.
 */
export function takeSeat(
  caller: RoomCaller,
  code: unknown,
  input: { seat: unknown; displayName?: unknown; teamName?: unknown },
): Promise<RoomResult<RoomChange>> {
  return attempt("take seat", async () => {
    if (!isSeatNumber(input.seat)) return refuse("seat_not_found");
    const teamName = readTeamName(input.teamName, caller.settings);
    if (!teamName.ok) return teamName;
    const access = await openRoom(caller, code, { toTakeSeat: true });
    if (!access.ok) return access;
    const { admin, room } = access.data;
    // No team can be taken in a finished room, so it opens only to those who may see it.
    if (room.status === "complete") {
      const seen = await openRoom(caller, code);
      if (!seen.ok) return seen;
    }
    // Staff the owner removed can look, and no more. Their page stays open, so no 404.
    if (access.data.removed) return refuse("not_in_room", { message: REMOVED_NO_TEAM });
    const refusal = refuseUnless(room, OPEN) ?? (await claimSlot("action", caller.userId));
    if (refusal) return refusal;

    const [name, badge] = await Promise.all([
      seatName(admin, caller.userId, input.displayName, caller.settings),
      resolveMemberBadge(caller.userId),
    ]);
    if (!name.ok) return name;
    // A claim the database would refuse must not use up one of the few seat slots.
    if (access.data.mine) return refuse("already_seated");
    if (access.data.seats.some((s) => s.seat === input.seat && s.member_id !== null)) return refuse("seat_taken");
    const claimSeat = room.status === "lobby" ? claimLobbySeatSlot : claimLiveSeatSlot;
    const limited = await claimSeat(room.id, caller.userId);
    if (limited) return { ...limited, message: "You have taken teams here too often. Wait a few minutes." };
    // A muted member takes the team without the name they typed.
    const shownTeamName = teamName.data && !(await isMutedInRoom(admin, room, caller.userId)) ? teamName.data : null;
    return callRoom(admin, "mock_draft_claim_seat", {
      p_room_id: room.id,
      p_seat: input.seat,
      p_member_id: caller.userId,
      p_display_name: name.data,
      ...(shownTeamName ? { p_team_name: shownTeamName } : {}),
      // The table keeps a role name too. Only the public label may be shown, so it
      // stands in for both.
      ...(badge ? { p_badge_style: badge.style, p_badge_label: badge.label, p_badge_role_name: badge.label } : {}),
    });
  });
}

/** Gives up the caller's own team. The computer takes it over. */
export function leaveSeat(caller: RoomCaller, code: unknown): Promise<RoomResult<RoomChange>> {
  return attempt("leave seat", async () => {
    const access = await openRoom(caller, code);
    if (!access.ok) return access;
    const { admin, room, mine } = access.data;
    if (!mine) return refuse("not_your_seat", { message: NO_TEAM });
    const refusal = refuseUnless(room, OPEN) ?? (await claimSlot("action", caller.userId));
    if (refusal) return refusal;
    return callRoom(admin, "mock_draft_vacate_seat", {
      p_room_id: room.id,
      p_seat: mine.seat,
      p_action: "leave",
      p_actor_id: caller.userId,
      p_actor_name: mine.display_name ?? undefined,
    });
  });
}

/**
 * "Remove from room": the owner gives a person's team to the computer. The database also
 * keeps that person out of this room for good, in the same transaction (removals.ts).
 * `displayName` is the name the owner's screen showed. The database is told which
 * account that is, and refuses when someone else has the team by then.
 */
export function openSeat(
  caller: RoomCaller,
  code: unknown,
  input: { seat: unknown; displayName: unknown },
): Promise<RoomResult<RoomChange>> {
  return attempt("open seat", async () => {
    const { seat, displayName } = input;
    if (!isSeatNumber(seat)) return refuse("seat_not_found");
    if (typeof displayName !== "string" || !displayName) return refuse("invalid_input");
    const access = await openOwnRoom(caller, code);
    if (!access.ok) return access;
    const { admin, room, seats } = access.data;
    const refusal = refuseUnless(room, OPEN) ?? (await claimSlot("action", caller.userId));
    if (refusal) return refusal;
    const holder = seats.find((s) => s.seat === seat);
    if (!holder) return refuse("seat_not_found");
    if (holder.member_id === null) return refuse("seat_empty");
    if (holder.display_name !== displayName) return refuse("seat_moved", { message: MOVED });
    return callRoom(
      admin,
      "mock_draft_vacate_seat",
      {
        p_room_id: room.id,
        p_seat: seat,
        p_action: "open",
        p_actor_id: caller.userId,
        p_actor_name: await actorName(access.data),
        p_expected_member_id: holder.member_id,
      },
      { seat_moved: MOVED },
    );
  });
}

/**
 * Changes the caller's own team name (an empty one clears it), the name they draft
 * under, or both. As in takeSeat, a typed name counts only when the account has
 * none, so nobody can pose as the room owner or staff.
 */
export function renameSeat(
  caller: RoomCaller,
  code: unknown,
  input: { teamName?: unknown; displayName?: unknown },
): Promise<RoomResult<RoomChange>> {
  return attempt("rename seat", async () => {
    const changes: { teamName?: string | null; displayName?: string } = {};
    if (input.teamName !== undefined) {
      const teamName = readTeamName(input.teamName, caller.settings);
      if (!teamName.ok) return teamName;
      changes.teamName = teamName.data;
    }
    if (input.teamName === undefined && input.displayName === undefined) return refuse("invalid_input");

    const access = await openRoom(caller, code);
    if (!access.ok) return access;
    const { admin, room, mine } = access.data;
    if (!mine) return refuse("not_your_seat", { message: NO_TEAM });
    const refusal = refuseUnless(room, OPEN) ?? (await claimSlot("action", caller.userId));
    if (refusal) return refusal;
    if (input.displayName !== undefined) {
      const name = await seatName(admin, caller.userId, input.displayName, caller.settings);
      if (!name.ok) return name;
      changes.displayName = name.data;
    }
    // Both names are text every screen shows. Clearing the team name stays allowed.
    const writes = Boolean(changes.teamName) || (changes.displayName ?? mine.display_name) !== mine.display_name;
    if (writes && (await isMutedInRoom(admin, room, caller.userId))) {
      return refuse("muted", { message: "You are muted in this room, so you cannot change your team name." });
    }
    const result = await callRoom(admin, "mock_draft_edit_seat", {
      p_room_id: room.id,
      p_seat: mine.seat,
      p_changes: changes,
      p_actor_id: caller.userId,
      p_actor_name: changes.displayName ?? mine.display_name ?? undefined,
    });
    if (result.ok) await markBack(access.data, "teamName");
    return result;
  });
}

const NOT_A_MODE = { message: "Pick a mode from the list." };

/** The owner sets a computer team's mode, in the lobby. */
export function setSeatPlan(
  caller: RoomCaller,
  code: unknown,
  input: { seat: unknown; plan: unknown },
): Promise<RoomResult<RoomChange>> {
  return attempt("set seat plan", async () => {
    if (!isSeatNumber(input.seat)) return refuse("seat_not_found");
    const { plan } = input;
    if (typeof plan !== "string") return refuse("invalid_input", NOT_A_MODE);
    const access = await openOwnRoom(caller, code);
    if (!access.ok) return access;
    const { admin, room } = access.data;
    const offered = offeredCpuModes(room.draft_kind as DraftKindSlug, room.format_slug);
    if (plan !== RANDOM_CPU_PLAN && !offered.some((mode) => mode.slug === plan)) {
      return refuse("invalid_input", NOT_A_MODE);
    }
    const refusal = refuseUnless(room, ["lobby"]) ?? (await claimSlot("action", caller.userId));
    if (refusal) return refusal;
    return callRoom(
      admin,
      "mock_draft_edit_seat",
      {
        p_room_id: room.id,
        p_seat: input.seat,
        p_changes: { cpuPlan: plan },
        p_actor_id: caller.userId,
        p_actor_name: await actorName(access.data),
      },
      { seat_taken: "Someone has that team, so it has no mode." },
    );
  });
}

/** The owner's order set by hand, in the lobby. Team i becomes the one that was in seat from[i]. */
export function orderSeats(caller: RoomCaller, code: unknown, from: unknown): Promise<RoomResult<RoomChange>> {
  return attempt("order seats", async () => {
    if (!Array.isArray(from) || !from.every(isSeatNumber)) return refuse("bad_order");
    const access = await openOwnRoom(caller, code);
    if (!access.ok) return access;
    const { admin, room } = access.data;
    const refusal = refuseUnless(room, ["lobby"]) ?? (await claimSlot("action", caller.userId));
    if (refusal) return refusal;
    return callRoom(admin, "mock_draft_order_seats", {
      p_room_id: room.id,
      p_from: from,
      p_actor_id: caller.userId,
      p_actor_name: await actorName(access.data),
    });
  });
}

/**
 * Autopick for one team. The room owner may switch it either way. A member may only
 * take their own team back from it.
 */
export function setAutopick(
  caller: RoomCaller,
  code: unknown,
  input: { seat: unknown; autopick: unknown },
): Promise<RoomResult<RoomChange>> {
  return attempt("set autopick", async () => {
    const { seat, autopick } = input;
    if (!isSeatNumber(seat)) return refuse("seat_not_found");
    if (typeof autopick !== "boolean") return refuse("invalid_input");
    const access = await openRoom(caller, code);
    if (!access.ok) return access;
    const { admin, room, mine, isOwner } = access.data;
    const takingBack = mine?.seat === seat && !autopick;
    if (!takingBack && !isOwner) return refuse("not_owner");
    const refusal = refuseUnless(room, OPEN) ?? (await claimSlot("action", caller.userId));
    if (refusal) return refusal;
    return callRoom(admin, "mock_draft_set_autopick", {
      p_room_id: room.id,
      p_seat: seat,
      p_autopick: autopick,
      p_action: takingBack ? "auto" : "autopick",
      p_actor_id: caller.userId,
      p_actor_name: await actorName(access.data),
    });
  });
}
