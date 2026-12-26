import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin-auth";
import { SettingsReadNotice } from "@/components/admin/settings-read-notice";
import { createAdminClient } from "@/lib/supabase/server";
import { readSignalScoutSettingsForEdit } from "@/lib/signal-scout/settings";
import { SignalScoutSubnav } from "@/components/admin/signal-scout-subnav";
import { SignalScoutSettingsManager } from "./signal-scout-settings-manager";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Signal Scout Settings" };

export default async function SignalScoutSettingsPage() {
  // Independent re-check (defense in depth alongside the layout gate).
  await requireAdmin("/admin/signal-scout/settings");

  const admin = createAdminClient();
  const read = await readSignalScoutSettingsForEdit(admin);

  return (
    <>
      <div>
        <h1 className="ss-display text-[clamp(40px,5vw,64px)]">Settings</h1>
        <p className="mt-2 max-w-2xl text-sm text-ink-muted">
          Control the Signal Scout guessing game at <span className="text-ink">/games/signal-scout</span>:
          turn the game on or off, guest limits, scoring costs, clue reveal limits, the eligible
          player pool, leaderboards, and reveal behavior. Changes take effect for new rounds; a round
          already in progress keeps the settings it started with.
        </p>
      </div>

      <SignalScoutSubnav />

      <div>
        {read.ok ? (
        <>
          {read.invalid && <SettingsReadNotice kind="invalid" />}
          <SignalScoutSettingsManager initialSettings={read.settings} lastUpdated={read.updatedAt} />
        </>
      ) : (
        <SettingsReadNotice kind="unread" />
      )}
      </div>
    </>
  );
}
