import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin-auth";
import { SettingsReadNotice } from "@/components/admin/settings-read-notice";
import { createAdminClient } from "@/lib/supabase/server";
import { readOnTheClockSettingsForEdit } from "@/lib/on-the-clock/settings";
import { OnTheClockSettingsManager } from "./on-the-clock-settings-manager";
import { DraftSnapshotsPanel } from "./draft-snapshots-panel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "On The Clock Settings" };

export default async function OnTheClockAdminPage() {
  await requireAdmin("/admin/on-the-clock");
  const admin = createAdminClient();
  const read = await readOnTheClockSettingsForEdit(admin);

  return (
    <div>
      <h1 className="ss-display text-[clamp(40px,5vw,64px)]">On The Clock Settings</h1>
      <p className="mt-4 max-w-2xl text-sm text-ink-muted">
        Control the live draft helper at <span className="text-ink">/tools/on-the-clock</span>: turn
        the tool on or off, set how often it can refresh from Sleeper, and tune the Best Available and
        Team Need recommendations. Changes apply immediately. If a value is ever missing or invalid,
        the tool falls back to safe defaults so it never breaks.
      </p>
      {read.ok ? (
        <>
          {read.invalid && <SettingsReadNotice kind="invalid" />}
          <OnTheClockSettingsManager initialSettings={read.settings} lastUpdated={read.updatedAt} />
        </>
      ) : (
        <SettingsReadNotice kind="unread" />
      )}
      <DraftSnapshotsPanel />
    </div>
  );
}
