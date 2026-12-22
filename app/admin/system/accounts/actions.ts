"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { ACCOUNT_ID_PATTERN } from "@/lib/account-tracking/record";
import {
  SUSPENSION_REASON_MAX_CHARS,
  backfillAccountRecords,
  setLeagueAccessSuspension,
} from "@/lib/account-tracking/store";
import { reloadSuspendedAccounts } from "@/lib/account-tracking/suspension";

export type ActionResult = { ok: true } | { ok: false; error: string };

const PAGE = "/admin/system/accounts";

/** A reason shorter than this says nothing to whoever reads it later. */
const SUSPENSION_REASON_MIN_CHARS = 3;

/**
 * Suspend one account, or lift the suspension.
 *
 * Admin-only and validated server-side before anything is written with the
 * service-role client. A suspended account stays signed in but is blocked from
 * league pages, My Beacon and account tools
 * (lib/account-tracking/reader-access.ts). Admin accounts cannot be suspended.
 * This instance reads the change before answering; the others pick it up as
 * lib/account-tracking/suspension.ts describes.
 */
export async function setLeagueAccessSuspensionAction(raw: unknown): Promise<ActionResult> {
  const { userId: adminId } = await requireAdmin(PAGE);

  if (typeof raw !== "object" || raw === null) {
    return { ok: false, error: "That request was not understood." };
  }
  const input = raw as { userId?: unknown; suspend?: unknown; reason?: unknown };
  if (typeof input.userId !== "string" || !ACCOUNT_ID_PATTERN.test(input.userId)) {
    return { ok: false, error: "That is not an account id." };
  }
  if (typeof input.suspend !== "boolean") {
    return { ok: false, error: "That request was not understood." };
  }
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (input.suspend) {
    if (reason.length < SUSPENSION_REASON_MIN_CHARS) {
      return { ok: false, error: "Enter a reason before suspending an account." };
    }
    if (reason.length > SUSPENSION_REASON_MAX_CHARS) {
      return {
        ok: false,
        error: `Keep the reason to ${SUSPENSION_REASON_MAX_CHARS} characters or fewer.`,
      };
    }
  }

  const admin = createAdminClient();
  if (input.suspend) {
    const userId = input.userId.toLowerCase();
    if (userId === adminId.toLowerCase()) {
      return { ok: false, error: "Admin accounts cannot be suspended." };
    }
    const { data: target, error } = await admin
      .from("user_preferences")
      .select("is_admin")
      .eq("user_id", userId)
      .maybeSingle();
    // A failed read is not evidence that the account is not an admin.
    if (error) return { ok: false, error: "Could not check that account. Try again." };
    if (target?.is_admin) {
      return { ok: false, error: "Admin accounts cannot be suspended." };
    }
  }

  const result = await setLeagueAccessSuspension(admin, {
    userId: input.userId.toLowerCase(),
    suspend: input.suspend,
    reason,
    adminId,
  });
  if (!result.ok) return result;

  await reloadSuspendedAccounts();
  revalidatePath(PAGE);
  return { ok: true };
}

export type BackfillResult =
  | { ok: true; created: number; checked: number }
  | { ok: false; error: string };

/**
 * Create the missing record for every existing account from what the auth
 * tables already know. Admin-only, idempotent, and never scheduled: an admin
 * presses the button.
 */
export async function backfillAccountRecordsAction(): Promise<BackfillResult> {
  await requireAdmin(PAGE);
  const result = await backfillAccountRecords(createAdminClient());
  if (result.ok) revalidatePath(PAGE);
  return result;
}
