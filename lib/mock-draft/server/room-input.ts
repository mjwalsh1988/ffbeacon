/**
 * Checking the full settings of a mock draft room, for a new room and for a change
 * in the lobby.
 *
 * Owns reading the offered formats, applying the admin's computer drafter weights
 * to the lineup rules, the blocked word check on the room name, and the rookie
 * class year. `input` is untrusted.
 */

import "server-only";
import { mergeCpuWeights } from "../cpu-weights";
import { getKind } from "../kinds";
import { createPoolLoaders } from "../pool-loader";
import { nextRookieClassYear } from "../rookie-picks";
import { validateRoomSettings } from "../settings";
import type { MockDraftSettings } from "../settings-rules";
import type { RoomSettings } from "../types";
import { hasBlockedWord, memberName } from "./names";
import { ok, refuse, type AdminClient, type RoomResult } from "./results";

/** Null when rookie picks are off. */
export function classYearFor(room: RoomSettings, settings: MockDraftSettings): number | null {
  return room.rookiePicks ? nextRookieClassYear(new Date(), settings.rookieClassYear) : null;
}

export async function checkRoomInput(
  admin: AdminClient,
  userId: string,
  settings: MockDraftSettings,
  input: unknown,
  /** A name that is already on the room is not checked again. */
  currentName: string | null = null,
): Promise<RoomResult<RoomSettings>> {
  const wanted = (input as { draftKind?: unknown } | null)?.draftKind ?? "dynasty-startup";
  const kind = typeof wanted === "string" ? getKind(wanted) : null;
  if (!kind) {
    const message = "Pick a draft type.";
    return refuse("invalid_input", { message, errors: [{ field: "draftKind", message }] });
  }
  const [formats, ownName] = await Promise.all([
    kind.formats(createPoolLoaders(admin)),
    memberName(admin, userId),
  ]);
  const checked = validateRoomSettings(input, {
    kind: { ...kind, cpuProfile: mergeCpuWeights(kind.cpuProfile, settings.cpuWeights) },
    formats,
    // No name on the account, or one that is not allowed, gives a plain room name.
    memberName: ownName && !hasBlockedWord(ownName, settings.blockedWords) ? ownName : "",
  });
  if (!checked.ok) {
    return refuse("invalid_input", { message: "Some room settings need fixing.", errors: checked.errors });
  }
  const typedName = (input as { roomName?: unknown }).roomName !== undefined;
  if (typedName && checked.settings.roomName !== currentName) {
    // Without the list nobody can say the name is allowed.
    if (settings.blockedWordsUnreadable) return refuse("failed");
    if (hasBlockedWord(checked.settings.roomName, settings.blockedWords)) {
      const message = "That name cannot be used. Try another.";
      return refuse("invalid_input", { message, errors: [{ field: "roomName", message }] });
    }
  }
  return ok(checked.settings);
}
