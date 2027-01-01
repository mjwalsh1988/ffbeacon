"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";
import { setMemberRole, type RoleResult } from "@/lib/permissions/roles-store";
import { createAdminClient } from "@/lib/supabase/server";

const PAGE = "/admin/system/accounts";

/** Admin only: give an account a role, or take it away. */
export async function setMemberRoleAction(raw: unknown): Promise<RoleResult> {
  const { userId: adminId } = await requireAdmin(PAGE);
  const input = (typeof raw === "object" && raw !== null ? raw : {}) as {
    userId?: unknown;
    roleId?: unknown;
    grant?: unknown;
  };
  const result = await setMemberRole(createAdminClient(), adminId, {
    userId: input.userId,
    roleId: input.roleId,
    grant: input.grant,
  });
  revalidatePath(PAGE);
  revalidatePath("/admin/system/roles");
  return result;
}
