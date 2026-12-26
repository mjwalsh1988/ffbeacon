/**
 * Load the Power Pulse model config.
 *
 * Reads the single pinned row from league_power_pulse_settings and merges it
 * over the code defaults. The table is service-role only, matching
 * on_the_clock_settings and beacon_settings, so this runs server-side.
 *
 * A missing row, an unreadable row, or a query error all degrade to the code
 * defaults rather than failing. Those defaults are never memoized: a caller
 * without the service role reads no row, and remembering that would hand the
 * defaults to every other caller in the process. The model is tuning, not correctness: a league
 * page must never break because an admin has not saved settings yet.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import {
  DEFAULT_POWER_PULSE_SETTINGS,
  mergePowerPulseSettings,
  type PowerPulseSettings,
} from "./default-settings";
import { memoTtl } from "@/lib/memo-ttl";

export const POWER_PULSE_SETTINGS_ID = "global";

/**
 * Same row for every caller, admin-edited only: safe to memoise across
 * requests for a minute. Every League Pulse deep view reads this. See
 * lib/memo-ttl.ts.
 */
export async function loadPowerPulseSettings(
  supabase: SupabaseClient<Database>,
): Promise<PowerPulseSettings> {
  let ownRead = false;
  try {
    return await memoTtl("settings:power_pulse", 60_000, async () => {
      ownRead = true;
      const stored = await readStoredSettings(supabase);
      // Rejecting is what keeps it out of the memo.
      if (!stored) throw new Error("power pulse settings not read");
      return stored;
    });
  } catch {
    // A failure shared from another caller's read in flight says nothing about
    // what this client can see, so it reads for itself.
    const stored = ownRead ? null : await readStoredSettings(supabase);
    return stored ?? DEFAULT_POWER_PULSE_SETTINGS;
  }
}

/** The saved row merged over the defaults, or null when none could be read. */
async function readStoredSettings(
  supabase: SupabaseClient<Database>,
): Promise<PowerPulseSettings | null> {
  try {
    const { data, error } = await supabase
      .from("league_power_pulse_settings")
      .select("settings")
      .eq("id", POWER_PULSE_SETTINGS_ID)
      .maybeSingle();
    if (error || !data?.settings) return null;
    return mergePowerPulseSettings(data.settings);
  } catch {
    return null;
  }
}

/**
 * For the admin form, which saves the whole document back. Reads fresh, past the
 * memo, and throws when the read fails, so the form is never filled with
 * defaults that would overwrite the saved row. No saved row is the defaults.
 */
export async function loadPowerPulseSettingsStrict(
  supabase: SupabaseClient<Database>,
): Promise<PowerPulseSettings> {
  const { data, error } = await supabase
    .from("league_power_pulse_settings")
    .select("settings")
    .eq("id", POWER_PULSE_SETTINGS_ID)
    .maybeSingle();
  if (error) throw new Error(`power pulse settings read failed: ${error.message}`);
  return data?.settings ? mergePowerPulseSettings(data.settings) : DEFAULT_POWER_PULSE_SETTINGS;
}

/** Persist a full settings document. Admin server actions only. */
export async function savePowerPulseSettings(
  supabase: SupabaseClient<Database>,
  settings: PowerPulseSettings,
  updatedBy: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await supabase.from("league_power_pulse_settings").upsert(
    {
      id: POWER_PULSE_SETTINGS_ID,
      settings: settings as unknown as JsonColumn,
      updated_at: new Date().toISOString(),
      updated_by: updatedBy,
    },
    { onConflict: "id" },
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export { DEFAULT_POWER_PULSE_SETTINGS, mergePowerPulseSettings };
export type { PowerPulseSettings };
