/**
 * Owns reading and changing roles, their permissions and who holds them (mock
 * draft plan section 11.6). Server only. Callers must have passed requireAdmin
 * and pass a service role client.
 *
 * Each change is one database function (migration 0466) that writes the change
 * and its role_audit row in one transaction. This module checks the input and
 * turns a database refusal into a plain message. Nothing here touches
 * user_preferences, so is_admin cannot be granted through a role.
 */

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { fetchAllRowsInChunks } from "@/lib/supabase/fetch-all";
import { parseRoleInput, type RoleInput, type RoleSummary } from "./role-input";

type Db = SupabaseClient<Database>;

/**
 * `stale` marks a refusal because the role or the grant is not as the screen
 * showed it, so the control that was used may be gone after the refresh.
 */
export type RoleResult =
  { ok: true } | { ok: false; error: string; stale?: true };

const ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ROLE_COLUMNS =
  "id, slug, name, description, badge_style, badge_label, sort_order, is_system, role_permissions(permission_key)";

const UNREAD = "The role could not be read. Try again.";
const CUSTOM_ORDER = "Badge order must be 1 or higher. 0 is kept for Admin.";
const SYSTEM_DELETE = "This role ships with the site and cannot be deleted.";
const BAD_REQUEST = "That request was not understood.";

function fail(error: string): RoleResult {
  return { ok: false, error };
}

function stale(error: string): RoleResult {
  return { ok: false, error, stale: true };
}

const noRole = () => stale("That role no longer exists.");

/** Turns what a role function raised (see migration 0466) into a message. */
function refused(
  error: { code?: string; message: string },
  fallback: string,
): RoleResult {
  switch (error.code) {
    case "P0002":
      return noRole();
    case "FB001":
      return stale("That account already has this role.");
    case "FB002":
      return stale("That account no longer has this role.");
    case "FB003":
      return fail(SYSTEM_DELETE);
    case "23503":
      return fail("That account no longer exists.");
    case "23505":
      return fail(
        error.message.includes("roles_name_lower_key")
          ? "Another role already has that name."
          : "Another role already uses that short code.",
      );
    default:
      console.error("[permissions] change failed", error.code, error.message);
      return fail(fallback);
  }
}

interface RoleRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  badge_style: string;
  badge_label: string;
  sort_order: number;
  is_system: boolean;
  role_permissions: { permission_key: string }[];
  user_roles: { count: number }[];
}

function toSummary(row: RoleRecord): RoleSummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    badgeStyle: row.badge_style,
    badgeLabel: row.badge_label,
    sortOrder: row.sort_order,
    isSystem: row.is_system,
    permissions: row.role_permissions.map((p) => p.permission_key),
    memberCount: row.user_roles[0]?.count ?? 0,
  };
}

/**
 * Every role in badge order, with its member count, in one read. Throws on a
 * failed read.
 */
export async function listRoles(admin: Db): Promise<RoleSummary[]> {
  const { data, error } = await admin
    .from("roles")
    .select(`${ROLE_COLUMNS}, user_roles(count)`)
    .order("sort_order", { ascending: true })
    .order("slug", { ascending: true });
  if (error) throw new Error(`Could not read roles: ${error.message}`);
  return (data ?? []).map(toSummary);
}

/** The role ids each of these members holds. Throws on a failed read. */
export async function listMemberRoleIds(
  admin: Db,
  userIds: readonly string[],
): Promise<Record<string, string[]>> {
  const rows = await fetchAllRowsInChunks(
    "member roles",
    userIds,
    (chunk, from, to) =>
      admin
        .from("user_roles")
        .select("user_id, role_id")
        .in("user_id", chunk)
        .order("user_id", { ascending: true })
        .order("role_id", { ascending: true })
        .range(from, to),
  );
  const held: Record<string, string[]> = {};
  for (const row of rows) (held[row.user_id] ??= []).push(row.role_id);
  return held;
}

function args(actorId: string, input: RoleInput) {
  return {
    p_actor: actorId,
    p_slug: input.slug,
    p_name: input.name,
    p_description: input.description,
    p_badge_style: input.badgeStyle,
    p_badge_label: input.badgeLabel,
    p_sort_order: input.sortOrder,
    p_permissions: input.permissions,
  };
}

export async function createRole(
  admin: Db,
  actorId: string,
  raw: unknown,
): Promise<RoleResult> {
  const parsed = parseRoleInput(raw);
  if (!parsed.ok) return parsed;
  if (parsed.value.sortOrder < 1) return fail(CUSTOM_ORDER);

  const { error } = await admin.rpc("role_create", args(actorId, parsed.value));
  return error
    ? refused(error, "The role was not created. Try again.")
    : { ok: true };
}

export async function updateRole(
  admin: Db,
  actorId: string,
  roleId: unknown,
  raw: unknown,
): Promise<RoleResult> {
  if (typeof roleId !== "string" || !ID_PATTERN.test(roleId)) return noRole();
  const parsed = parseRoleInput(raw);
  if (!parsed.ok) return parsed;
  const input = parsed.value;

  const { data: current, error: readError } = await admin
    .from("roles")
    .select("slug, is_system")
    .eq("id", roleId)
    .maybeSingle();
  if (readError) return fail(UNREAD);
  if (!current) return noRole();
  if (current.is_system && input.slug !== current.slug) {
    return fail(
      "This role ships with the site, so its short code cannot change.",
    );
  }
  // Only Admin may sit at 0, so no other role can tie with it.
  if (current.slug !== "admin" && input.sortOrder < 1) {
    return fail(CUSTOM_ORDER);
  }

  const { error } = await admin.rpc("role_update", {
    ...args(actorId, input),
    p_role: roleId,
  });
  return error
    ? refused(error, "The change was not saved. Try again.")
    : { ok: true };
}

/**
 * Delete a custom role. `confirmedMembers` is the member count the admin was
 * shown when asked; a different count now means they agreed to something else.
 */
export async function deleteRole(
  admin: Db,
  actorId: string,
  roleId: unknown,
  confirmedMembers: unknown,
): Promise<RoleResult> {
  if (typeof roleId !== "string" || !ID_PATTERN.test(roleId)) return noRole();
  if (
    typeof confirmedMembers !== "number" ||
    !Number.isInteger(confirmedMembers) ||
    confirmedMembers < 0
  ) {
    return fail(BAD_REQUEST);
  }

  const { data: members, error } = await admin.rpc("role_delete", {
    p_actor: actorId,
    p_role: roleId,
    p_confirmed_members: confirmedMembers,
  });
  if (error) return refused(error, "The role was not deleted. Try again.");
  // The function deletes only when the counts match.
  return members === confirmedMembers
    ? { ok: true }
    : fail(
        `The number of members with this role changed to ${members}. Check it and delete again.`,
      );
}

/** Give a member a role (`grant`) or take it away. */
export async function setMemberRole(
  admin: Db,
  actorId: string,
  input: { userId: unknown; roleId: unknown; grant: unknown },
): Promise<RoleResult> {
  const { userId, roleId, grant } = input;
  if (typeof userId !== "string" || !ID_PATTERN.test(userId)) {
    return fail("That is not an account id.");
  }
  if (typeof roleId !== "string" || !ID_PATTERN.test(roleId))
    return fail("Choose a role.");
  if (typeof grant !== "boolean") return fail(BAD_REQUEST);

  const { error } = await admin.rpc("member_role_set", {
    p_actor: actorId,
    p_user: userId,
    p_role: roleId,
    p_grant: grant,
  });
  return error
    ? refused(error, "The change was not saved. Try again.")
    : { ok: true };
}
