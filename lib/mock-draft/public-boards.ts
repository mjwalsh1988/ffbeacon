/**
 * Owns mock_draft_public_boards: the ranking boards staff offer to every member
 * in mock drafts (mock draft plan section 10.4). Server only.
 *
 * The table is service role only, so everything here uses the admin client.
 * publish and unpublish take a userId the caller has already taken from the
 * session; they confirm the board is that member's before writing. publish
 * needs offerablePublishers to say yes first. Removing your own offer needs no
 * permission.
 *
 * WHOSE OFFERS COUNT (offerablePublishers, used by the list, the loader in
 * lib/ranking-boards/load-board.ts and the offer action)
 *   - A publisher without mock_draft.publish_board has their offers REMOVED the
 *     first time the server sees it, so getting the permission back does not
 *     bring an old offer back with nobody choosing it. They offer it again.
 *     A role taken away and given back with none of those three running in
 *     between is not seen, and the offer stays.
 *   - A suspended publisher's offers are only hidden, because a suspension can
 *     be lifted.
 *   - A failed permission read throws. It hides nothing and removes nothing.
 * The permission rule is the one in lib/permissions/check.ts (an owner account,
 * or a role that grants the key). It is read here because check.ts answers "no"
 * on a failed read, which must never remove an offer or empty the list.
 *
 * The list's rows carry no user id and no private board name.
 */

import "server-only";
import { after } from "next/server";
import { isAccountSuspended } from "@/lib/account-tracking/suspension";
import { resolveMemberBadges } from "@/lib/permissions/check";
import type { MemberBadge } from "@/lib/permissions/badge-styles";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { resolveUserIdentities } from "@/lib/user-identity";

const TABLE = "mock_draft_public_boards";
const PERMISSION = "mock_draft.publish_board";
/** Ids per query, which keeps one read of the role tables under the row cap. */
const ID_CHUNK = 100;

export type PublishResult = "ok" | "not_owner" | "failed";

export interface PublishedBoard {
  boardId: string;
  label: string;
  publisherName: string;
  publisherBadge: MemberBadge | null;
  /** Null for a board made before boards remembered a format. */
  formatName: string | null;
  /** When the ranking itself last changed, ISO 8601 in UTC. */
  changedAt: string;
}

async function checkOwner(boardId: string, userId: string): Promise<PublishResult> {
  const { data, error } = await createAdminClient()
    .from("user_ranking_boards")
    .select("user_id")
    .eq("id", boardId)
    .maybeSingle();
  if (error) {
    console.error("[mock draft] board owner read failed", error.message);
    return "failed";
  }
  return data?.user_id === userId ? "ok" : "not_owner";
}

/** The members among these who hold the permission. Throws on a failed read. */
async function readPermitted(ids: string[]): Promise<Set<string>> {
  const admin = createAdminClient();
  const permitted = new Set<string>();
  for (let from = 0; from < ids.length; from += ID_CHUNK) {
    const chunk = ids.slice(from, from + ID_CHUNK);
    const [owners, roles] = await Promise.all([
      admin.from("user_preferences").select("user_id").in("user_id", chunk).eq("is_admin", true),
      admin
        .from("user_roles")
        .select("user_id, roles(role_permissions(permission_key))")
        .in("user_id", chunk),
    ]);
    const error = owners.error ?? roles.error;
    if (error) throw new Error(`Could not read publish permissions: ${error.message}`);
    for (const row of owners.data ?? []) permitted.add(row.user_id);
    for (const row of roles.data ?? []) {
      if (row.roles?.role_permissions.some((p) => p.permission_key === PERMISSION)) {
        permitted.add(row.user_id);
      }
    }
  }
  return permitted;
}

/**
 * The publishers among these whose offers count now. Removes the offers of those
 * without the permission; see the header. Throws when the permission cannot be
 * read.
 */
export async function offerablePublishers(userIds: readonly string[]): Promise<Set<string>> {
  const ids = [...new Set(userIds.filter(Boolean))];
  const permitted = await readPermitted(ids);
  await Promise.all(
    ids
      .filter((id) => !permitted.has(id))
      .map(async (id) => {
        const { error } = await createAdminClient().from(TABLE).delete().eq("publisher_id", id);
        // The offer stays hidden either way, and the next read tries again.
        if (error) console.error("[mock draft] stale offer not removed", error.message);
      }),
  );
  const offerable = new Set<string>();
  await Promise.all(
    [...permitted].map(async (id) => {
      if (!(await isAccountSuspended(id, (task) => after(task)))) offerable.add(id);
    }),
  );
  return offerable;
}

/** Offers the board, or renames an offer already made. */
export async function publish(
  boardId: string,
  userId: string,
  label: string,
): Promise<PublishResult> {
  const owner = await checkOwner(boardId, userId);
  if (owner !== "ok") return owner;
  const { error } = await createAdminClient()
    .from(TABLE)
    .upsert({ board_id: boardId, publisher_id: userId, label }, { onConflict: "board_id" });
  if (error) {
    console.error("[mock draft] publish board failed", error.message);
    return "failed";
  }
  return "ok";
}

/** Removes the offer. Rooms that already copied the board keep their copy. */
export async function unpublish(boardId: string, userId: string): Promise<PublishResult> {
  const owner = await checkOwner(boardId, userId);
  if (owner !== "ok") return owner;
  const { error } = await createAdminClient()
    .from(TABLE)
    .delete()
    .eq("board_id", boardId)
    .eq("publisher_id", userId);
  if (error) {
    console.error("[mock draft] unpublish board failed", error.message);
    return "failed";
  }
  return "ok";
}

/**
 * The public label of the member's offer of this board, or null when it is not
 * offered. Throws on a failed read, which is not the same as "not offered".
 */
export async function publishedLabel(boardId: string, userId: string): Promise<string | null> {
  const { data, error } = await createAdminClient()
    .from(TABLE)
    .select("label")
    .eq("board_id", boardId)
    .eq("publisher_id", userId)
    .maybeSingle();
  if (error) throw new Error(`Could not read the board offer: ${error.message}`);
  return data?.label ?? null;
}

export async function isPublished(boardId: string, userId: string): Promise<boolean> {
  return (await publishedLabel(boardId, userId)) !== null;
}

/** Every offered board, for the staff board picker. Throws on a failed read. */
export async function listPublishedBoards(): Promise<PublishedBoard[]> {
  const admin = createAdminClient();
  const rows = await fetchAllRows("published mock draft boards", (from, to) =>
    admin
      .from(TABLE)
      .select(
        "board_id, publisher_id, label, user_ranking_boards!inner(user_id, updated_at, format_configs(display_name))",
      )
      .order("label", { ascending: true })
      .order("board_id", { ascending: true })
      .range(from, to),
  );

  const allowed = await offerablePublishers(rows.map((row) => row.publisher_id));
  const offered = rows.filter(
    (row) =>
      allowed.has(row.publisher_id) && row.user_ranking_boards.user_id === row.publisher_id,
  );
  if (offered.length === 0) return [];

  const ids = [...allowed];
  const [identities, badges] = await Promise.all([
    resolveUserIdentities(admin, ids, "public"),
    resolveMemberBadges(ids),
  ]);
  return offered.map((row) => ({
    boardId: row.board_id,
    label: row.label,
    publisherName: identities.get(row.publisher_id)!.displayName,
    publisherBadge: badges.get(row.publisher_id) ?? null,
    formatName: row.user_ranking_boards.format_configs?.display_name ?? null,
    changedAt: row.user_ranking_boards.updated_at,
  }));
}
