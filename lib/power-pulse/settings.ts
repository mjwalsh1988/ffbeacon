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
import {
  DEFAULT_POWER_PULSE_SETTINGS,
  mergePowerPulseSettings,
  type PowerPulseSettings,
} from "./default-settings";
import { memoTtl } from "@/lib/memo-ttl";
import {
  readSettingsRow,
  writeSettingsRow,
  type SettingsForEdit,
  type SettingsRowWrite,
} from "@/lib/admin-settings-row";
import { validatePowerPulseSettings } from "./validate";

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

/** For the admin form: never cached, and a failed read is said to be one. */
export async function readPowerPulseSettingsForEdit(
  admin: SupabaseClient<Database>,
): Promise<SettingsForEdit<PowerPulseSettings>> {
  const row = await readSettingsRow(admin, "league_power_pulse_settings");
  if (!row.ok) return row;
  const { stored, updatedAt } = row;
  if (stored === null) {
    return { ok: true, settings: DEFAULT_POWER_PULSE_SETTINGS, updatedAt, invalid: false };
  }
  const settings = mergePowerPulseSettings(stored);
  // The merge puts a default over a section of the wrong type without saying so.
  const invalid =
    !sameShape(stored, DEFAULT_POWER_PULSE_SETTINGS) ||
    !validatePowerPulseSettings(settings).ok;
  return { ok: true, settings, updatedAt, invalid };
}

/** False when something other than a group is stored where the defaults have one. */
function sameShape(stored: unknown, defaults: unknown): boolean {
  if (!defaults || typeof defaults !== "object" || Array.isArray(defaults)) return true;
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return false;
  return Object.entries(stored).every(([key, value]) =>
    sameShape(value, (defaults as Record<string, unknown>)[key]),
  );
}

/**
 * Persist a full settings document. Admin server actions only. Refused when the
 * row changed after `expectedUpdatedAt`, the version the form was filled from.
 */
export async function savePowerPulseSettings(
  supabase: SupabaseClient<Database>,
  settings: PowerPulseSettings,
  updatedBy: string | null,
  expectedUpdatedAt: string | null,
): Promise<SettingsRowWrite> {
  return writeSettingsRow(supabase, "league_power_pulse_settings", settings, updatedBy, expectedUpdatedAt);
}

export { DEFAULT_POWER_PULSE_SETTINGS, mergePowerPulseSettings };
export type { PowerPulseSettings };
