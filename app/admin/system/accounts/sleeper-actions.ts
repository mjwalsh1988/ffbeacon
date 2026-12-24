"use server";

import { ACCOUNT_ID_PATTERN } from "@/lib/account-tracking/record";
import { requireAdmin } from "@/lib/admin-auth";
import {
  findSleeperAccounts,
  loadSleeperAccountEntries,
  type SleeperAccountEntry,
} from "@/lib/sleeper-handle/admin-accounts";
import { resetSleeperAccount } from "@/lib/sleeper-league-settings-write";
import { createAdminClient } from "@/lib/supabase/server";

const PAGE = "/admin/system/accounts";
const MAX_TEXT = 254;

export type FindSleeperAccountsResult =
  /** `more` means others match and are not in `entries`. */
  | { ok: true; entries: SleeperAccountEntry[]; more: boolean }
  | { ok: false; error: string };

/** Admin only. The text may be an email address, so it never goes in an address. */
export async function findSleeperAccountsAction(raw: unknown): Promise<FindSleeperAccountsResult> {
  await requireAdmin(PAGE);
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text.length < 2 || text.length > MAX_TEXT) {
    return { ok: false, error: "Enter at least 2 characters of an email address, or a Sleeper username." };
  }
  try {
    return { ok: true, ...(await findSleeperAccounts(createAdminClient(), text)) };
  } catch (err) {
    console.error("[admin/accounts] sleeper account search failed", err);
    return { ok: false, error: "The accounts could not be read. Try again." };
  }
}

export type ResetSleeperAccountResult =
  /** `entry` is null when the reset is done but the new state could not be read. */
  | { ok: true; entry: SleeperAccountEntry | null }
  | { ok: false; error: string };

/**
 * Admin only: give a person their change back, and with `clear` take the saved
 * Sleeper account away as well. The database logs who did it and when.
 */
export async function resetSleeperAccountAction(raw: unknown): Promise<ResetSleeperAccountResult> {
  const { userId: adminId } = await requireAdmin(PAGE);
  const input = (typeof raw === "object" && raw !== null ? raw : {}) as {
    userId?: unknown;
    clear?: unknown;
  };
  if (typeof input.userId !== "string" || !ACCOUNT_ID_PATTERN.test(input.userId)) {
    return { ok: false, error: "That is not an account id." };
  }
  if (typeof input.clear !== "boolean") {
    return { ok: false, error: "That request was not understood." };
  }

  const userId = input.userId.toLowerCase();
  const result = await resetSleeperAccount({ userId, adminId, clear: input.clear });
  if (result === "failed") return { ok: false, error: "The reset did not save. Try again." };
  if (result === "nothing") {
    return { ok: false, error: "That account has never saved a Sleeper account, so there is nothing to reset." };
  }
  try {
    const [entry] = await loadSleeperAccountEntries(createAdminClient(), [userId]);
    return { ok: true, entry: entry ?? null };
  } catch (err) {
    console.error("[admin/accounts] sleeper account read after a reset failed", err);
    return { ok: true, entry: null };
  }
}
