import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { readManagerPulseSettingsForEdit } from "@/lib/manager-pulse/settings";
import { ManagerPulseSubnav } from "@/components/admin/manager-pulse-subnav";
import { ManagerPulseSettingsManager } from "./manager-pulse-settings-manager";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Manager Pulse settings" };

export default async function ManagerPulseAdminPage() {
  await requireAdmin("/admin/manager-pulse");
  const admin = createAdminClient();
  const stored = await readManagerPulseSettingsForEdit(admin);

  return (
    <>
      <ManagerPulseSubnav />
      <div>
        <h1 className="ss-display text-[clamp(40px,5vw,64px)]">
          Manager Pulse settings
        </h1>
        <p className="mt-4 max-w-2xl text-sm text-ink-muted">
          These numbers govern what Manager Pulse fetches and what it is willing
          to claim. Saving does not recompute existing reports. Bumping the
          model version forces every report to rebuild on next view.
        </p>
        {stored.ok ? (
          <ManagerPulseSettingsManager
            initialSettings={stored.settings}
            initialUpdatedAt={stored.updatedAt}
          />
        ) : (
          <p role="alert" className="mt-6 text-sm text-ink">
            The saved settings could not be read, so the form is not shown. Reload this page to try
            again.
          </p>
        )}
      </div>
    </>
  );
}
