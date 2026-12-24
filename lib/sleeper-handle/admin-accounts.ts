import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { formatEastern } from "@/lib/datetime";
import { nextChangeAt } from "./limit";
import { loadSavedUsernames } from "./resolve";

/**
 * Accounts and where each stands on the Sleeper account limit, for an admin.
 * Service role only: the limit and the reset log are never readable by the
 * person they are about.
 */

type Client = SupabaseClient<Database>;

export const MAX_FOUND = 20;

export type SleeperAccountEntry = {
  userId: string;
  email: string | null;
  /** The username saved now, or null. */
  username: string | null;
  /** Sentences, dates in Eastern time. */
  limit: string;
  lastReset: string | null;
  /** A change was used and the 30 days are still running. */
  locked: boolean;
  /** Something was saved at some point, so there is something to reset. */
  resettable: boolean;
};

/** The state of the accounts named. Throws on a failed read. */
export async function loadSleeperAccountEntries(
  admin: Client,
  userIds: string[],
): Promise<SleeperAccountEntry[]> {
  if (userIds.length === 0) return [];
  const [identities, usernames, limits, resets] = await Promise.all([
    admin.rpc("order_customer_identities", { p_user_ids: userIds }),
    loadSavedUsernames(admin, { userIds }),
    admin.from("sleeper_account_limits").select("user_id, last_changed_at").in("user_id", userIds),
    admin
      .from("sleeper_account_resets")
      .select("user_id, cleared_account, created_at")
      .in("user_id", userIds)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(500),
  ]);
  const error = identities.error ?? limits.error ?? resets.error;
  if (error) throw new Error(error.message);

  const now = new Date();
  return userIds.map((userId) => {
    const row = limits.data?.find((l) => l.user_id === userId);
    const reset = resets.data?.find((r) => r.user_id === userId);
    const opens = nextChangeAt(row?.last_changed_at ?? null, now);
    return {
      userId,
      email: identities.data?.find((i) => i.user_id === userId)?.email ?? null,
      username: usernames.get(userId) ?? null,
      limit: !row
        ? "Their next save is a first save."
        : opens
          ? `Changed ${formatEastern(row.last_changed_at)}. The next change opens ${formatEastern(opens)}.`
          : "One change is available now.",
      lastReset: reset
        ? `Last reset ${formatEastern(reset.created_at)}${reset.cleared_account ? ", with the saved account cleared" : ""}.`
        : null,
      locked: opens !== null,
      resettable: row !== undefined,
    };
  });
}

/**
 * Accounts whose email contains the text, or whose saved Sleeper username is the
 * text. `more` is true when the list was cut at MAX_FOUND.
 */
export async function findSleeperAccounts(
  admin: Client,
  text: string,
): Promise<{ entries: SleeperAccountEntry[]; more: boolean }> {
  const [byEmail, byUsername] = await Promise.all([
    admin.rpc("search_order_customers", { p_query: text, p_limit: MAX_FOUND + 1 }),
    loadSavedUsernames(admin, { username: text.replace(/^@/, "") }),
  ]);
  if (byEmail.error) throw new Error(byEmail.error.message);
  const ids = new Set([...byUsername.keys(), ...(byEmail.data ?? []).map((row) => row.user_id)]);
  return {
    entries: await loadSleeperAccountEntries(admin, [...ids].slice(0, MAX_FOUND)),
    more: ids.size > MAX_FOUND,
  };
}
