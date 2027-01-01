import Link from "next/link";
import type { Metadata } from "next";
import { SettingsReadNotice } from "@/components/admin/settings-read-notice";
import { requireAdmin } from "@/lib/admin-auth";
import { readMockDraftSettingsForEdit } from "@/lib/mock-draft/settings-store";
import { createAdminClient } from "@/lib/supabase/server";
import { MockDraftSettingsManager } from "./mock-draft-settings-manager";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Mock Draft Settings" };

export default async function MockDraftAdminPage() {
  await requireAdmin("/admin/mock-draft");
  const read = await readMockDraftSettingsForEdit(createAdminClient());

  return (
    <div>
      <h1 className="ss-display text-[clamp(40px,5vw,64px)]">Mock Draft Settings</h1>
      <p className="mt-4 max-w-2xl text-sm text-ink-muted">
        Turn mock drafts on or off, set room and chat limits, adjust how the computer picks and keep
        the list of blocked words. Computer pick numbers apply to drafts started after you save.
      </p>
      <p className="mt-2 flex flex-wrap gap-x-6 text-sm">
        <Link
          href="/admin/mock-draft/reports"
          className="inline-flex min-h-11 items-center underline underline-offset-4"
        >
          Chat reports
        </Link>
        <Link
          href="/admin/mock-draft/rooms"
          className="inline-flex min-h-11 items-center underline underline-offset-4"
        >
          Rooms
        </Link>
      </p>
      {read.ok ? (
        <>
          {read.invalid && <SettingsReadNotice kind="invalid" />}
          <MockDraftSettingsManager initialSettings={read.settings} lastUpdated={read.updatedAt} />
        </>
      ) : (
        <SettingsReadNotice kind="unread" />
      )}
    </div>
  );
}
