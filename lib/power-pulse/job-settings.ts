/**
 * The Power Pulse settings for a job that overwrites stored figures.
 *
 * lib/power-pulse/settings.ts falls back to the code defaults on a failed read,
 * which is right for a page that must render. A nightly build must not: it
 * would replace every tuned figure with an untuned one and report success. So a
 * failed read is retried and then thrown, and the defaults are used only when
 * the read worked and nothing has been saved yet.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { withRetry } from "@/lib/supabase/retry";
import {
  DEFAULT_POWER_PULSE_SETTINGS,
  mergePowerPulseSettings,
  type PowerPulseSettings,
} from "./default-settings";

export async function loadPowerPulseSettingsForJob(
  supabase: SupabaseClient<Database>,
): Promise<PowerPulseSettings> {
  return withRetry(
    async () => {
      const { data, error } = await supabase
        .from("league_power_pulse_settings")
        .select("settings")
        .eq("id", "global")
        .maybeSingle();
      if (error) {
        throw new Error(`the saved projection settings could not be read: ${error.message}`);
      }
      return data?.settings ? mergePowerPulseSettings(data.settings) : DEFAULT_POWER_PULSE_SETTINGS;
    },
    // Three tries and not five: the jobs that wait on this have 300 seconds.
    { label: "projection settings", maxAttempts: 3 },
  );
}
