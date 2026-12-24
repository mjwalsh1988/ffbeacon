/**
 * Load and save the Beacon Plus settings: one jsonb row (id = 'global') in
 * membership_settings, service role only, the same shape as
 * lib/commerce/settings.ts. A missing row is the code defaults in both loaders.
 *
 *   - loadMembershipSettings is for display and the gate: a row that cannot be
 *     read or parsed is the defaults, for that call only.
 *   - loadMembershipSettingsStrict is for anything that prices or grants: it
 *     throws instead, because the defaults could be the wrong dates or products.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { memoTtl } from "@/lib/memo-ttl";
import {
  membershipSettingsSchema,
  mergeMembershipSettings,
  type MembershipSettings,
} from "./default-settings";

type Client = SupabaseClient<Database>;

export const MEMBERSHIP_SETTINGS_ID = "global";
export const MEMBERSHIP_SETTINGS_MEMO_KEY = "settings:membership";

/**
 * One admin-edited row for every caller: memoized for a minute. Throws when the
 * row cannot be read or parsed, and a failure is never memoized (memoTtl drops a
 * rejected read).
 */
export async function loadMembershipSettingsStrict(admin: Client): Promise<MembershipSettings> {
  return memoTtl(MEMBERSHIP_SETTINGS_MEMO_KEY, 60_000, async () => {
    const { data, error } = await admin
      .from("membership_settings")
      .select("settings")
      .eq("id", MEMBERSHIP_SETTINGS_ID)
      .maybeSingle();
    if (error) throw new Error(`The membership settings could not be read: ${error.message}`);
    if (!data) return mergeMembershipSettings(undefined);
    const parsed = membershipSettingsSchema.safeParse(data.settings);
    if (!parsed.success) throw new Error("The stored membership settings are not valid.");
    return parsed.data;
  });
}

/** The same row, falling back to the code defaults. Never for a price or a grant. */
export async function loadMembershipSettings(admin: Client): Promise<MembershipSettings> {
  try {
    return await loadMembershipSettingsStrict(admin);
  } catch (err) {
    console.error("[membership] settings fallback", err instanceof Error ? err.message : err);
    return mergeMembershipSettings(undefined);
  }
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
