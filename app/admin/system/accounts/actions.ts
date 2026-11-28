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
import { expireSuspendedAccounts } from "@/lib/account-tracking/suspension";

export type ActionResult = { ok: true } | { ok: false; error: string };

const PAGE = "/admin/system/accounts";

/** A reason shorter than this says nothing to whoever reads it later. */
const SUSPENSION_REASON_MIN_CHARS = 3;

/**
 * Suspend one account from league pages, or lift the suspension.
 *
 * Admin-only and validated server-side before anything is written with the
 * service-role client. League pages only: the account stays signed in and
 * everything else it can do is untouched. Each server instance picks the
 * change up within a minute.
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

  const result = await setLeagueAccessSuspension(createAdminClient(), {
    userId: input.userId.toLowerCase(),
    suspend: input.suspend,
    reason,
    adminId,
  });
  if (!result.ok) return result;

  expireSuspendedAccounts();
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
