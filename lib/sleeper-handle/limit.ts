import "server-only";

import { createAdminClient } from "@/lib/supabase/server";
import type { SleeperSaveLimit } from "./types";

/** The same 30 days save_sleeper_account enforces (migration 0404). For display. */
export const SLEEPER_CHANGE_DAYS = 30;

/** When the next change opens, or null when one is available now. */
export function nextChangeAt(lastChangedAt: string | null, now: Date): string | null {
  if (!lastChangedAt) return null;
  const opens = new Date(lastChangedAt).getTime() + SLEEPER_CHANGE_DAYS * 86_400_000;
  return opens > now.getTime() ? new Date(opens).toISOString() : null;
}

/**
 * Where this account stands on the "one change every 30 days" rule, for the
 * words around the save form. The rule itself is enforced in the database.
 * Null when it could not be read: the form then shows the rules without a state.
 */
export async function loadSleeperSaveLimit(userId: string): Promise<SleeperSaveLimit | null> {
  try {
    const { data, error } = await createAdminClient()
      .from("sleeper_account_limits")
      .select("last_changed_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { firstSave: true, nextChangeAt: null };
    return { firstSave: false, nextChangeAt: nextChangeAt(data.last_changed_at, new Date()) };
  } catch {
    return null;
  }
}
