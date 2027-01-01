/**
 * Owns permission checks and the badge shown beside a member's name (mock draft
 * plan sections 11.2 and 11.5). Server only.
 *
 * Every check fails closed: no session, an unknown key, or any error answers
 * no. user_preferences.is_admin passes every check. The role tables are service
 * role only, so they are read with the admin client.
 *
 * React cache() remembers results only while server components render. In a
 * route handler or other non-render code it is a plain call, so check once
 * there and pass the answer down.
 */

import { cache } from "react";
import { redirect } from "next/navigation";
import { getIsAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isBadgeStyle, type MemberBadge } from "./badge-styles";
import { isPermissionKey, type PermissionKey } from "./keys";

interface RoleRow {
  slug: string;
  name: string;
  badge_style: string;
  badge_label: string;
  sort_order: number;
  role_permissions: { permission_key: string }[];
}

type BadgeRole = Omit<RoleRow, "role_permissions">;

/** Stands in for an owner account if the Admin role row cannot be used. */
const ADMIN_ROLE: BadgeRole = {
  slug: "admin",
  name: "Admin",
  badge_style: "mark_full",
  badge_label: "Admin",
  sort_order: 0,
};

const ROLE_COLUMNS =
  "slug, name, badge_style, badge_label, sort_order, role_permissions(permission_key)";

/** The roles a member holds. Throws on a failed read so callers can say no. */
const loadUserRoles = cache(async (userId: string): Promise<RoleRow[]> => {
  const { data, error } = await createAdminClient()
    .from("user_roles")
    .select(`roles(${ROLE_COLUMNS})`)
    .eq("user_id", userId);
  if (error) throw new Error(`Could not read member roles: ${error.message}`);
  return (data ?? []).flatMap((row) => (row.roles ? [row.roles] : []));
});

/** user_preferences.is_admin for a member who is not the current session. */
const loadIsAdminFor = cache(async (userId: string): Promise<boolean> => {
  const { data, error } = await createAdminClient()
    .from("user_preferences")
    .select("is_admin")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`Could not read the admin flag: ${error.message}`);
  return data?.is_admin === true;
});

const loadSessionUserId = cache(async (): Promise<string | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  return error ? null : (data.user?.id ?? null);
});

async function rolesGrant(
  userId: string,
  key: PermissionKey,
): Promise<boolean> {
  const roles = await loadUserRoles(userId);
  return roles.some((role) =>
    role.role_permissions.some((p) => p.permission_key === key),
  );
}

/** Whether the named member holds a permission. */
export const hasPermissionForUser = cache(
  async (userId: string, key: PermissionKey): Promise<boolean> => {
    if (!userId || !isPermissionKey(key)) return false;
    try {
      return (await loadIsAdminFor(userId)) || (await rolesGrant(userId, key));
    } catch (error) {
      console.error("[permissions] check failed", error);
      return false;
    }
  },
);

/** Whether the signed-in member holds a permission. */
export const hasPermission = cache(
  async (key: PermissionKey): Promise<boolean> => {
    if (!isPermissionKey(key)) return false;
    try {
      const userId = await loadSessionUserId();
      if (!userId) return false;
      return (
        (await getIsAdmin(await createClient())) ||
        (await rolesGrant(userId, key))
      );
    } catch (error) {
      console.error("[permissions] check failed", error);
      return false;
    }
  },
);

/**
 * Gate a server page or action. Redirects to login when signed out and to the
 * member's dashboard when the permission is missing, like requireAdmin.
 */
export async function requirePermission(
  key: PermissionKey,
  nextPath = "/my-beacon",
): Promise<{ userId: string }> {
  // A failed session read is treated as signed out.
  const userId = await loadSessionUserId().catch(() => null);
  if (!userId) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  if (!(await hasPermission(key))) redirect("/my-beacon");
  return { userId };
}

function toBadge(role: BadgeRole): MemberBadge | null {
  if (!isBadgeStyle(role.badge_style)) return null;
  return { style: role.badge_style, label: role.badge_label };
}

/** The Admin system role row, or the built-in stand-in. */
async function loadAdminRole(): Promise<BadgeRole> {
  const { data, error } = await createAdminClient()
    .from("roles")
    .select("slug, name, badge_style, badge_label, sort_order")
    .eq("slug", "admin")
    .maybeSingle();
  if (error || !data || !isBadgeStyle(data.badge_style)) return ADMIN_ROLE;
  return data;
}

/**
 * The roles that carry members.show_badge, plus the Admin role for an owner
 * account, reduced to the one with the lowest sort_order.
 */
async function pickBadge(
  held: RoleRow[],
  isAdmin: boolean,
  adminRole: () => Promise<BadgeRole>,
): Promise<MemberBadge | null> {
  const shown: BadgeRole[] = held.filter((role) =>
    role.role_permissions.some(
      (p) => p.permission_key === "members.show_badge",
    ),
  );
  if (isAdmin && !shown.some((role) => role.slug === "admin")) {
    shown.push(await adminRole());
  }
  const [first] = shown.sort(
    (a, b) => a.sort_order - b.sort_order || a.slug.localeCompare(b.slug),
  );
  return first ? toBadge(first) : null;
}

/**
 * The badge beside a member's name: from their role with the lowest sort_order
 * among those carrying members.show_badge. An owner account (is_admin) counts
 * as holding the Admin role. Null when there is none or a read fails.
 */
export const resolveMemberBadge = cache(
  async (userId: string): Promise<MemberBadge | null> => {
    if (!userId) return null;
    try {
      const [held, isAdmin] = await Promise.all([
        loadUserRoles(userId),
        loadIsAdminFor(userId),
      ]);
      return await pickBadge(held, isAdmin, loadAdminRole);
    } catch (error) {
      console.error("[permissions] badge lookup failed", error);
      return null;
    }
  },
);

/** Ids per query, which keeps the role rows of one read under the row cap. */
const BADGE_ID_CHUNK = 100;

/**
 * resolveMemberBadge for a list of members (a leaderboard page), in one read of
 * each table per 100 ids. Members with no badge are left out of the map. A
 * failed read gives an empty map, never a partial one.
 */
export async function resolveMemberBadges(
  userIds: readonly string[],
): Promise<Map<string, MemberBadge>> {
  const ids = [...new Set(userIds.filter(Boolean))];
  const badges = new Map<string, MemberBadge>();
  if (ids.length === 0) return badges;
  try {
    const admin = createAdminClient();
    const held = new Map<string, RoleRow[]>();
    const admins = new Set<string>();
    for (let from = 0; from < ids.length; from += BADGE_ID_CHUNK) {
      const chunk = ids.slice(from, from + BADGE_ID_CHUNK);
      const [roles, flags] = await Promise.all([
        admin
          .from("user_roles")
          .select(`user_id, roles(${ROLE_COLUMNS})`)
          .in("user_id", chunk),
        admin
          .from("user_preferences")
          .select("user_id")
          .in("user_id", chunk)
          .eq("is_admin", true),
      ]);
      if (roles.error)
        throw new Error(`Could not read member roles: ${roles.error.message}`);
      if (flags.error)
        throw new Error(
          `Could not read the admin flags: ${flags.error.message}`,
        );
      for (const row of roles.data ?? []) {
        if (row.roles)
          held.set(row.user_id, [...(held.get(row.user_id) ?? []), row.roles]);
      }
      for (const row of flags.data ?? []) admins.add(row.user_id);
    }
    const adminRole = admins.size > 0 ? await loadAdminRole() : ADMIN_ROLE;
    for (const id of ids) {
      const badge = await pickBadge(
        held.get(id) ?? [],
        admins.has(id),
        async () => adminRole,
      );
      if (badge) badges.set(id, badge);
    }
    return badges;
  } catch (error) {
    console.error("[permissions] badge lookup failed", error);
    return new Map();
  }
}
