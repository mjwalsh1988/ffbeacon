/**
 * The whole check for one number setting: blank, range, and the minimum and
 * maximum pairs, which need the other row. Shared by the three actions that
 * write number rows in beacon_settings.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import {
  pairedSettingKey,
  pairError,
  parseNumberSetting,
  type ParsedNumber,
} from "./admin-number-setting";

export async function checkNumberSetting(
  admin: SupabaseClient<Database>,
  key: string,
  raw: string,
): Promise<ParsedNumber> {
  const parsed = parseNumberSetting(key, raw);
  if (!parsed.ok) return parsed;
  const otherKey = pairedSettingKey(key);
  if (!otherKey) return parsed;
  const { data, error } = await admin
    .from("beacon_settings")
    .select("value")
    .eq("key", otherKey)
    .maybeSingle();
  if (error) return { ok: false, error: "The related setting could not be read, so nothing was saved." };
  const problem = pairError(key, parsed.value, data?.value);
  return problem ? { ok: false, error: problem } : parsed;
}
