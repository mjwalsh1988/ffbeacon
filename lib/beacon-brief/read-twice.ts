/**
 * One database read for the matcher and the grounding check, tried a second
 * time when it fails.
 *
 * Null means it failed both times, and that is logged. It never means "nothing
 * there": nobody may be told that a player does not exist because a read did
 * not answer.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { logBeaconBrief } from "./ai";

export async function readTwice<T>(
  admin: SupabaseClient<Database>,
  what: string,
  read: () => PromiseLike<{ data: T | null; error: { message: string } | null }>,
): Promise<T | null> {
  let problem = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data, error } = await read();
      if (!error && data !== null) return data;
      problem = error?.message ?? "no answer";
    } catch (err) {
      problem = err instanceof Error ? err.message : String(err);
    }
  }
  await logBeaconBrief(admin, { stage: "error", level: "error", message: `${what} could not be read: ${problem}` });
  return null;
}
