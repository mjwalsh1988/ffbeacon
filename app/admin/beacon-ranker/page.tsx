import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin-auth";
import { SettingsReadNotice } from "@/components/admin/settings-read-notice";
import { createAdminClient } from "@/lib/supabase/server";
import { readRankingBuilderSettingsForEdit } from "@/lib/ranking-boards/settings";
import { BeaconRankerSettingsManager } from "./beacon-ranker-settings-manager";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Beacon Ranker settings" };

export default async function BeaconRankerAdminPage() {
  await requireAdmin("/admin/beacon-ranker");
  const admin = createAdminClient();
  const read = await readRankingBuilderSettingsForEdit(admin);

  return (
    <div className="ss-page ss-page-y">
      <h1 className="ss-display text-[clamp(40px,5vw,64px)]">Beacon Ranker settings</h1>
      <p className="mt-2 max-w-2xl text-sm text-ink-muted">
        The rankings builder at /tools/custom-rankings and the community rankings both read these
        numbers. Saving affects new runs and the next nightly community build.
      </p>
      {read.ok ? (
        <>
          {read.invalid && <SettingsReadNotice kind="invalid" />}
          <BeaconRankerSettingsManager initialSettings={read.settings} initialUpdatedAt={read.updatedAt} />
        </>
      ) : (
        <SettingsReadNotice kind="unread" />
      )}
    </div>
  );
}
