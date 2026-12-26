import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { loadLeagueBlueprintSettingsStrict, type LeagueBlueprintSettings } from "@/lib/league-blueprint/settings";
import { BlueprintSettingsManager } from "./blueprint-settings-manager";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Game Plan settings" };

export default async function LeagueBlueprintAdminPage() {
  await requireAdmin("/admin/league-blueprint");
  const admin = createAdminClient();
  let settings: LeagueBlueprintSettings | null = null;
  try {
    settings = await loadLeagueBlueprintSettingsStrict(admin);
  } catch (err) {
    console.error("[league-blueprint] settings page read failed", err instanceof Error ? err.message : err);
  }

  return (
    <div>
      <h1 className="ss-display text-[clamp(40px,5vw,64px)]">Game Plan settings</h1>
      <p className="mt-2 max-w-2xl text-sm text-ink-muted">
        Every threshold and weight behind the Game Plan page in League Pulse: the grades,
        the archetypes, the buy, sell and hold calls, the trade activity gauge, the trade shapes
        and the partner scoring. Saving does not rebuild any Game Plan. Each one rebuilds on its
        next view when its cache lapses, or at once when you raise the version. A missing or
        broken value falls back to the code default.
      </p>
      {settings ? (
        <BlueprintSettingsManager initialSettings={settings} />
      ) : (
        <p role="alert" className="mt-4 max-w-2xl font-bold text-flare-ink">
          The saved settings could not be read, so the form is not shown. Reload the page to try again.
        </p>
      )}
    </div>
  );
}
