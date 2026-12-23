/**
 * The Ask BEAM master switch, for server code.
 *
 * Fails closed: any error means off. The check lives at the web boundary
 * (routes and pages), not in the engine, so scripts/beam-smoke.ts can still
 * run BEAM while it is switched off.
 */

import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { loadBeamSettings, loadBeamSettingsFresh } from "./settings";

export async function isBeamEnabled(): Promise<boolean> {
  try {
    return (await loadBeamSettings(createAdminClient())).feature.enabled;
  } catch (err) {
    console.error("[beam] feature check failed, treating as off", err);
    return false;
  }
}

/**
 * The same check without the one minute memo, for pages whose OUTPUT is cached
 * (/privacy and /llms-full.txt). An admin save revalidates them at once, but
 * the rebuild can run on another server that still holds the old setting, and
 * the page would then be wrong for a full hour.
 */
export async function isBeamEnabledFresh(): Promise<boolean> {
  try {
    const read = await loadBeamSettingsFresh(createAdminClient());
    return read.ok && read.settings.feature.enabled;
  } catch (err) {
    console.error("[beam] feature check failed, treating as off", err);
    return false;
  }
}
