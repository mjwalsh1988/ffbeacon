/**
 * The member card and its picture (plan section 12.12, MD-T067).
 *
 * Owns the list of public fields a card may hold and nothing else: name, badge,
 * picture address, month joined, bio, seat and room key. The browser asks by seat number,
 * or by the per-room member key of someone with no team. Neither is an account id. When
 * it asks by seat, only the room owner and chat moderators get the key, to mute with.
 *
 * The picture's storage path holds the account id, so it never leaves here. The card
 * gives an address on our own site, and readMemberAvatar reads the file.
 */

import "server-only";
import { after } from "next/server";
import type { MemberCardData } from "@/components/mock-draft/member-card";
import { isAccountSuspended } from "@/lib/account-tracking/suspension";
import { formatEasternMonthYear } from "@/lib/datetime";
import { resolveMemberBadge } from "@/lib/permissions/check";
import { scoutFallbackLabel } from "@/lib/user-identity";
import { mayModerate, openRoom, type RoomAccess, type RoomCaller } from "./access";
import { claimSlot } from "./limits";
import { hasBlockedWord, memberName } from "./names";
import { attempt, ok, refuse, type AdminClient, type RoomResult } from "./results";
import { FORMER_MEMBER, toBadge, type SeatRow } from "./rows";

const SEAT = /^(?:[1-9]|1[0-6])$/;
const MEMBER_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const AVATAR_BUCKET = "user-avatars";
/** The largest file the bucket takes. */
const MAX_AVATAR_BYTES = 524_288;

const noCard = () => refuse("seat_empty", { message: "There is no card for that team or person." });
const noPicture = () => refuse("seat_empty", { message: "There is no picture." });

interface Person {
  /** Null when the account is gone. */
  memberId: string | null;
  seat: SeatRow | null;
}

/** The person on the card, not the caller. A suspended member's own words and picture stay hidden. */
const isSuspended = (memberId: string) => isAccountSuspended(memberId, (task) => after(task));

/** Opens the room, claims a read, and finds who the card is about. */
async function findPerson(
  caller: RoomCaller,
  code: unknown,
  seatOrKey: unknown,
): Promise<RoomResult<{ access: RoomAccess; person: Person }>> {
  const isSeat = typeof seatOrKey === "string" && SEAT.test(seatOrKey);
  if (!isSeat && !(typeof seatOrKey === "string" && MEMBER_KEY.test(seatOrKey))) return refuse("invalid_input");
  const opened = await openRoom(caller, code);
  if (!opened.ok) return opened;
  const limited = await claimSlot("read", caller.userId);
  if (limited) return limited;

  const access = opened.data;
  const { admin, room, seats } = access;
  if (isSeat) {
    const seat = seats.find((s) => s.seat === Number(seatOrKey));
    // A computer team has no card.
    if (!seat || seat.is_computer) return noCard();
    return ok({ access, person: { memberId: seat.member_id, seat } });
  }
  const { data, error } = await admin
    .from("mock_draft_member_views")
    .select("member_id")
    .eq("room_id", room.id)
    .eq("member_key", seatOrKey)
    .maybeSingle();
  if (error) throw new Error(`mock draft member read failed: ${error.message}`);
  if (!data) return noCard();
  const seat = seats.find((s) => s.member_id === data.member_id) ?? null;
  return ok({ access, person: { memberId: data.member_id, seat } });
}

/** The key the card may hold. Whoever asked by key has it already. */
async function readKey(access: RoomAccess, memberId: string, seatOrKey: unknown): Promise<string | null> {
  if (typeof seatOrKey === "string" && MEMBER_KEY.test(seatOrKey)) return seatOrKey;
  if (!(await mayModerate(access))) return null;
  const { data, error } = await access.admin
    .from("mock_draft_member_views")
    .select("member_key")
    .eq("room_id", access.room.id)
    .eq("member_id", memberId)
    .maybeSingle();
  if (error) throw new Error(`mock draft member read failed: ${error.message}`);
  return data?.member_key ?? null;
}

async function readProfile(admin: AdminClient, memberId: string) {
  const { data, error } = await admin
    .from("user_preferences")
    .select("bio, avatar_path")
    .eq("user_id", memberId)
    .maybeSingle();
  if (error) throw new Error(`mock draft profile read failed: ${error.message}`);
  return data;
}

/** "March 2026", or null when the account is gone. */
async function readJoined(admin: AdminClient, memberId: string): Promise<string | null> {
  const { data, error } = await admin.auth.admin.getUserById(memberId);
  if (error && error.status !== 404) throw new Error(`mock draft account read failed: ${error.message}`);
  return data.user?.created_at ? formatEasternMonthYear(data.user.created_at) : null;
}

/** The file in the member's own folder, or null for a path of any other shape. */
function ownFile(memberId: string, path: string | null | undefined): string | null {
  if (!path?.startsWith(`${memberId}/`)) return null;
  return /^[\w-]+(?:\.[\w-]+)*$/.test(path.slice(memberId.length + 1)) ? path : null;
}

export function readMemberCard(
  caller: RoomCaller,
  code: unknown,
  seatOrKey: unknown,
): Promise<RoomResult<MemberCardData>> {
  return attempt("read member card", async () => {
    const found = await findPerson(caller, code, seatOrKey);
    if (!found.ok) return found;
    const { access, person } = found.data;
    const { memberId, seat } = person;
    const { admin, settings, room } = access;

    // The name and badge kept on the seat are the ones the room shows.
    const seated = seat ? { name: seat.display_name, badge: toBadge(seat.badge_style, seat.badge_label) } : null;
    if (memberId === null) {
      const gone = { name: seated?.name ?? FORMER_MEMBER, badge: seated?.badge ?? null };
      return ok({ ...gone, avatarUrl: null, memberSince: null, bio: null, seat: seat?.seat ?? null, memberKey: null });
    }

    const [suspended, profile, memberSince, ownName, ownBadge, memberKey] = await Promise.all([
      isSuspended(memberId),
      readProfile(admin, memberId),
      readJoined(admin, memberId),
      seated ? null : memberName(admin, memberId),
      seated ? null : resolveMemberBadge(memberId),
      readKey(access, memberId, seatOrKey),
    ]);
    // Without the list of blocked words nobody can say typed text is allowed.
    const allowed = (words: string) =>
      !settings.blockedWordsUnreadable && !hasBlockedWord(words, settings.blockedWords);
    // A suspended member answers like one with no bio and no picture.
    const bio = suspended ? null : profile?.bio?.trim() || null;
    const watcherName = ownName && allowed(ownName) ? ownName : scoutFallbackLabel(memberId);
    return ok({
      name: seated ? (seated.name ?? FORMER_MEMBER) : watcherName,
      badge: seated ? seated.badge : ownBadge,
      avatarUrl: !suspended && ownFile(memberId, profile?.avatar_path)
        ? `/api/mock-draft/${room.share_code}/member/${seatOrKey}/avatar`
        : null,
      memberSince,
      bio: bio && allowed(bio) ? bio : null,
      seat: seat?.seat ?? null,
      memberKey,
    });
  });
}

/** From the first bytes, so a file cannot pass as something a browser would run. */
function pictureType(bytes: ArrayBuffer): string | null {
  const start = Buffer.from(bytes.slice(0, 12)).toString("hex");
  if (start.startsWith("89504e47")) return "image/png";
  // "RIFF", four bytes of length, "WEBP".
  if (start.startsWith("52494646") && start.slice(16) === "57454250") return "image/webp";
  if (start.startsWith("ffd8ff")) return "image/jpeg";
  if (start.startsWith("47494638")) return "image/gif";
  return null;
}

/** The picture itself, for the avatar route. */
export function readMemberAvatar(
  caller: RoomCaller,
  code: unknown,
  seatOrKey: unknown,
): Promise<RoomResult<{ bytes: ArrayBuffer; type: string }>> {
  return attempt("read member avatar", async () => {
    const found = await findPerson(caller, code, seatOrKey);
    if (!found.ok) return found;
    const { access, person } = found.data;
    if (person.memberId === null || (await isSuspended(person.memberId))) return noPicture();
    const profile = await readProfile(access.admin, person.memberId);
    const path = ownFile(person.memberId, profile?.avatar_path);
    if (!path) return noPicture();
    const { data, error } = await access.admin.storage.from(AVATAR_BUCKET).download(path);
    if (error) {
      // A file that has been removed is no picture, not a failed read.
      const { status, statusCode } = error as { status?: unknown; statusCode?: unknown };
      if (String(status) === "404" || String(statusCode) === "404") return noPicture();
      throw new Error(`mock draft avatar read failed: ${error.message}`);
    }
    if (data.size > MAX_AVATAR_BYTES) return noPicture();
    const bytes = await data.arrayBuffer();
    const type = pictureType(bytes);
    return type ? ok({ bytes, type }) : noPicture();
  });
}
