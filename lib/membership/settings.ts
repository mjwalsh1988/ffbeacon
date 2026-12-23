/**
 * Load and save the Beacon Plus settings: one jsonb row (id = 'global') in
 * membership_settings, service role only, the same shape as
 * lib/commerce/settings.ts. A missing or unreadable row is the code defaults.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { memoTtl } from "@/lib/memo-ttl";
import { mergeMembershipSettings, type MembershipSettings } from "./default-settings";

type Client = SupabaseClient<Database>;

export const MEMBERSHIP_SETTINGS_ID = "global";
export const MEMBERSHIP_SETTINGS_MEMO_KEY = "settings:membership";

/** One admin-edited row for every caller: memoized for a minute. */
export async function loadMembershipSettings(admin: Client): Promise<MembershipSettings> {
  return memoTtl(MEMBERSHIP_SETTINGS_MEMO_KEY, 60_000, async () => {
    try {
      const { data, error } = await admin
        .from("membership_settings")
        .select("settings")
        .eq("id", MEMBERSHIP_SETTINGS_ID)
        .maybeSingle();
      if (error) console.error("[membership] settings read failed", error.message);
      return mergeMembershipSettings(data?.settings);
    } catch {
      return mergeMembershipSettings(undefined);
    }
  });
}

/** Persist a full settings document. Admin server actions only. */
export async function saveMembershipSettings(
  admin: Client,
  settings: MembershipSettings,
  updatedBy: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await admin.from("membership_settings").upsert(
    {
      id: MEMBERSHIP_SETTINGS_ID,
      settings: settings as unknown as JsonColumn,
      updated_at: new Date().toISOString(),
      updated_by: updatedBy,
    },
    { onConflict: "id" },
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
