/**
 * Load and save the Manager Pulse model config.
 *
 * Reads the single pinned row from manager_pulse_settings and merges it over
 * the code defaults. The table is service-role only, matching
 * league_power_pulse_settings and on_the_clock_settings, so this runs
 * server-side with the admin (service-role) Supabase client, never from the
 * browser.
 *
 * A missing row, an unreadable row, or a query error all degrade to the code
 * defaults rather than failing. The model is tuning, not correctness: a
 * lookup must never break because an admin has not saved settings yet.
 *
 * THE ADMIN FORM IS THE EXCEPTION. It reads through
 * readManagerPulseSettingsForEdit, which is not cached and says when the read
 * failed. A form filled with the defaults after a failed read would write them
 * over the real settings on Save.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import {
  DEFAULT_MANAGER_PULSE_SETTINGS,
  mergeManagerPulseSettings,
  type ManagerPulseSettings,
} from "./default-settings";
import { memoTtl } from "@/lib/memo-ttl";

export const MANAGER_PULSE_SETTINGS_ID = "global";

/**
 * Requires the service-role (admin) client. manager_pulse_settings has no anon
 * or authenticated policy.
 *
 * The worker reads this twice per tick (app/api/cron/league-sync-worker and
 * lib/league-bulk-sync.ts), so the 60 second TTL memo turns a per-tick pair of
 * reads into one Postgres round trip a minute. See lib/memo-ttl.ts.
 */
export async function loadManagerPulseSettings(
  admin: SupabaseClient<Database>,
): Promise<ManagerPulseSettings> {
  return memoTtl("settings:manager_pulse", 60_000, async () => {
    try {
      const { data, error } = await admin
        .from("manager_pulse_settings")
        .select("settings")
        .eq("id", MANAGER_PULSE_SETTINGS_ID)
        .maybeSingle();
      if (error || !data?.settings) return DEFAULT_MANAGER_PULSE_SETTINGS;
      return mergeManagerPulseSettings(data.settings);
    } catch {
      return DEFAULT_MANAGER_PULSE_SETTINGS;
    }
  });
}

/**
 * The settings as they are stored right now, for the admin form. `updatedAt` is
 * null when no row has been saved yet, in which case the settings are the code
 * defaults. Never cached, and a failed read is said to be one.
 */
export async function readManagerPulseSettingsForEdit(
  admin: SupabaseClient<Database>,
): Promise<{ ok: true; settings: ManagerPulseSettings; updatedAt: string | null } | { ok: false }> {
  try {
    const { data, error } = await admin
      .from("manager_pulse_settings")
      .select("settings, updated_at")
      .eq("id", MANAGER_PULSE_SETTINGS_ID)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { ok: true, settings: DEFAULT_MANAGER_PULSE_SETTINGS, updatedAt: null };
    return {
      ok: true,
      settings: mergeManagerPulseSettings(data.settings),
      updatedAt: data.updated_at,
    };
  } catch (err) {
    console.error(
      "[manager-pulse/settings] admin read failed:",
      err instanceof Error ? err.message : err,
    );
    return { ok: false };
  }
}

const SETTINGS_CHANGED =
  "These settings were changed after this page was opened. Nothing was saved. Reload the page to see the current ones.";

/**
 * Persist a full settings document. Admin server actions only, and requires the
 * service-role client.
 *
 * `expectedUpdatedAt` is the updated_at the form was filled from, or null when
 * there was no row. The write goes through only if that is still what is
 * stored. Returns the new updated_at for the next save.
 */
export async function saveManagerPulseSettings(
  admin: SupabaseClient<Database>,
  settings: ManagerPulseSettings,
  userId: string | null,
  expectedUpdatedAt: string | null,
): Promise<{ ok: true; updatedAt: string } | { ok: false; error: string }> {
  const values = {
    settings: settings as unknown as JsonColumn,
    updated_at: new Date().toISOString(),
    updated_by: userId,
  };
  const table = admin.from("manager_pulse_settings");
  const { data, error } =
    expectedUpdatedAt === null
      ? await table
          .insert({ id: MANAGER_PULSE_SETTINGS_ID, ...values })
          .select("updated_at")
          .maybeSingle()
      : await table
          .update(values)
          .eq("id", MANAGER_PULSE_SETTINGS_ID)
          .eq("updated_at", expectedUpdatedAt)
          .select("updated_at")
          .maybeSingle();
  // 23505: a row was created since the form found none.
  if (error) return { ok: false, error: error.code === "23505" ? SETTINGS_CHANGED : error.message };
  if (!data) return { ok: false, error: SETTINGS_CHANGED };
  return { ok: true, updatedAt: data.updated_at };
}

export { DEFAULT_MANAGER_PULSE_SETTINGS, mergeManagerPulseSettings };
export type { ManagerPulseSettings };
