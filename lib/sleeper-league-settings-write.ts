import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/database.types";

/**
 * The one writer of `user_preferences.sleeper_league_settings`.
 *
 * Migration 0323 took the column's INSERT and UPDATE grants away from `anon`
 * and `authenticated`, so the browser can read it and nothing else. Migration
 * 0404 moved the write itself into the database, where one function holds the
 * rules under a per-account lock: one FF Beacon account per Sleeper account,
 * the first save free, then one change every 30 days. Nothing here decides any
 * of that. It passes the request on and returns the answer.
 *
 * The caller passes `userId` from `supabase.auth.getUser()` on the reader's
 * session, never from a request.
 */

type SaveArgs = Database["public"]["Functions"]["save_sleeper_account"]["Args"];

export type SleeperAccountToSave = {
  username: string;
  sleeperUserId: string;
  displayName: string | null;
  avatar: string | null;
};

export type SaveSleeperAccountResult =
  | { status: "saved"; changed: boolean; nextChangeAt: string | null }
  /** This would use the person's change, and they have not agreed to it yet. */
  | { status: "confirm"; nextChangeAt: string }
  | { status: "locked"; nextChangeAt: string }
  | { status: "taken" }
  /** Backfill only: the saved username is not the one that was looked up. */
  | { status: "stale" }
  | { status: "failed" };

export async function saveSleeperAccount(
  userId: string,
  account: SleeperAccountToSave,
  options:
    | { mode: "save"; confirmedId: string | null }
    /** Fills in the id of a username saved before ids were stored. Never a change. */
    | { mode: "backfill" },
): Promise<SaveSleeperAccountResult> {
  try {
    const args = {
      p_user_id: userId,
      p_username: account.username,
      p_sleeper_user_id: account.sleeperUserId,
      p_display_name: account.displayName,
      p_avatar: account.avatar,
      p_mode: options.mode,
      p_confirmed_id: options.mode === "save" ? options.confirmedId : null,
    };
    // The generated types mark every argument as required text. These three may
    // be null, which the function handles.
    const { data, error } = await createAdminClient().rpc("save_sleeper_account", args as SaveArgs);
    if (error) throw new Error(error.message);

    const answer = (data ?? {}) as { status?: string; change?: boolean; next_change_at?: string | null };
    const nextChangeAt = answer.next_change_at ?? null;
    switch (answer.status) {
      case "saved":
        return { status: "saved", changed: answer.change === true, nextChangeAt };
      case "confirm":
      case "locked":
        if (!nextChangeAt) throw new Error(`${answer.status} without a date`);
        return { status: answer.status, nextChangeAt };
      case "taken":
      case "stale":
        return { status: answer.status };
      default:
        throw new Error("unknown answer");
    }
  } catch (err) {
    console.error("[sleeper-league-settings] save failed", err);
    return { status: "failed" };
  }
}

/** Takes the saved account away. The 30 day limit is kept elsewhere and stays. */
export async function clearSleeperAccount(userId: string): Promise<boolean> {
  try {
    const { error } = await createAdminClient().rpc("clear_sleeper_account", { p_user_id: userId });
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error("[sleeper-league-settings] clear failed", err);
    return false;
  }
}

/**
 * Admin only: gives a person their change back, and with `clear` takes the saved
 * account away too, so their next save counts as a first save. Logged in
 * sleeper_account_resets. "nothing" means they never saved an account.
 */
export async function resetSleeperAccount(input: {
  userId: string;
  adminId: string;
  clear: boolean;
}): Promise<"reset" | "nothing" | "failed"> {
  try {
    const { data, error } = await createAdminClient().rpc("reset_sleeper_account", {
      p_user_id: input.userId,
      p_admin_id: input.adminId,
      p_clear: input.clear,
    });
    if (error) throw new Error(error.message);
    return data === true ? "reset" : "nothing";
  } catch (err) {
    console.error("[sleeper-league-settings] admin reset failed", err);
    return "failed";
  }
}
