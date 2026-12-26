import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { loadPowerPulseSettingsStrict, type PowerPulseSettings } from "@/lib/power-pulse/settings";
import { PowerPulseSettingsManager } from "./power-pulse-settings-manager";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Power Pulse model" };

export default async function PowerPulseAdminPage() {
  await requireAdmin("/admin/power-pulse");
  const admin = createAdminClient();
  let settings: PowerPulseSettings | null = null;
  try {
    settings = await loadPowerPulseSettingsStrict(admin);
  } catch (err) {
    console.error("[power-pulse] settings page read failed", err instanceof Error ? err.message : err);
  }

  return (
    <div>
      <h1 className="ss-display text-[clamp(40px,5vw,64px)]">
        Power Pulse model
      </h1>
      <p className="mt-4 max-w-2xl text-sm text-ink-muted">
        Every weight, cap, and toggle behind the Power Pulse score on the League
        Pulse deep view. Saving does not recompute existing leagues: each one
        rescores on its next view when its cache goes stale, or immediately if
        you change the model version. The engine falls back to safe code defaults
        if a value is ever missing.
      </p>
      {settings ? (
        <PowerPulseSettingsManager initialSettings={settings} />
      ) : (
        <p role="alert" className="mt-4 max-w-2xl font-bold text-flare-ink">
          The saved settings could not be read, so the form is not shown. Reload the page to try again.
        </p>
      )}
    </div>
  );
}
