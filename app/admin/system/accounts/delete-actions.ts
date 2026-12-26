"use server";

import { deleteAccount, type DeletionResult } from "@/lib/account-deletion/delete-account";
import { ACCOUNT_ID_PATTERN } from "@/lib/account-tracking/record";
import { requireAdmin } from "@/lib/admin-auth";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { createAdminClient } from "@/lib/supabase/server";

const PAGE = "/admin/system/accounts";
const MAX_CONFIRMATION = 320;
const MAX_DONATIONS = 100;

/**
 * Admin only: delete one account for good, on a request by email. The typed text
 * has to match the account's own address, which is read again on the server.
 *
 * Nothing is revalidated. That would redraw the page the admin is on, whose
 * account no longer exists, and take the result away with it.
 */
export async function deleteAccountAction(raw: unknown): Promise<DeletionResult> {
  const { userId: adminId } = await requireAdmin(PAGE);
  const input = (typeof raw === "object" && raw !== null ? raw : {}) as {
    userId?: unknown;
    confirmation?: unknown;
    checkedDonations?: unknown;
  };
  if (typeof input.userId !== "string" || !ACCOUNT_ID_PATTERN.test(input.userId)) {
    return { ok: false, error: "That is not an account id." };
  }
  if (
    typeof input.confirmation !== "string" ||
    !input.confirmation.trim() ||
    input.confirmation.length > MAX_CONFIRMATION
  ) {
    return { ok: false, error: "Type the text shown above the field to confirm." };
  }
  const checked = input.checkedDonations ?? [];
  if (
    !Array.isArray(checked) ||
    checked.length > MAX_DONATIONS ||
    !checked.every((id): id is string => typeof id === "string" && ACCOUNT_ID_PATTERN.test(id))
  ) {
    return { ok: false, error: "The disputes you confirmed could not be read. Reload this page." };
  }
  if (!(await claimRateLimitSlot({ bucket: "account-delete", max: 10, windowSeconds: 600 }))) {
    return { ok: false, error: "Too many deletions in a short time. Wait ten minutes and try again." };
  }
  return deleteAccount(createAdminClient(), {
    userId: input.userId,
    confirmation: input.confirmation,
    adminId,
    checkedDonations: checked,
  });
}
