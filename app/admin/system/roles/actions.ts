"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";
import {
  createRole,
  deleteRole,
  updateRole,
  type RoleResult,
} from "@/lib/permissions/roles-store";
import { createAdminClient } from "@/lib/supabase/server";

const PAGE = "/admin/system/roles";

/** A refusal can mean the screen is out of date, so it is read again either way. */
function done(result: RoleResult): RoleResult {
  revalidatePath(PAGE);
  revalidatePath("/admin/system/accounts");
  return result;
}

export async function createRoleAction(raw: unknown): Promise<RoleResult> {
  const { userId } = await requireAdmin(PAGE);
  return done(await createRole(createAdminClient(), userId, raw));
}

export async function updateRoleAction(
  roleId: unknown,
  raw: unknown,
): Promise<RoleResult> {
  const { userId } = await requireAdmin(PAGE);
  return done(await updateRole(createAdminClient(), userId, roleId, raw));
}

export async function deleteRoleAction(
  roleId: unknown,
  confirmedMembers: unknown,
): Promise<RoleResult> {
  const { userId } = await requireAdmin(PAGE);
  return done(
    await deleteRole(createAdminClient(), userId, roleId, confirmedMembers),
  );
}
