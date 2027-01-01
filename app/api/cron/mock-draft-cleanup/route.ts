import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { recordCronRun } from "@/lib/cron-runs";
import { runMockDraftCleanup } from "@/lib/mock-draft/server/cleanup";
import { readMockDraftSettingsForEdit } from "@/lib/mock-draft/settings-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * GET /api/cron/mock-draft-cleanup
 *
 * Closes mock draft rooms nobody came back to, removes rooms that never made a
 * pick, and deletes old chat lines and the pool snapshots of finished rooms. The
 * rules are in lib/mock-draft/server/cleanup.ts. A room with a pick is never
 * removed and a pick is never deleted.
 *
 * Iterates mock draft ROOMS. It is not the per-league cron the League Pulse rules
 * forbid: it never reads a league and calls no outside service.
 *
 * It runs whether or not the feature is switched on, because the times it keeps
 * are promises about rows that already exist. When the settings cannot be read it
 * deletes nothing, and the same when a stored value could not be used: the
 * defaults could be shorter than the times the admin set.
 *
 * Auth: `Authorization: Bearer <CRON_SECRET>` only.
 */
export async function GET(req: Request) {
  const cronAuth = verifyCronRequest(req);
  if (!cronAuth.ok) {
    return NextResponse.json({ error: cronAuth.error }, { status: cronAuth.status });
  }

  const admin = createAdminClient();
  try {
    const result = await recordCronRun(
      admin,
      "mock-draft-cleanup",
      async () => {
        const read = await readMockDraftSettingsForEdit(admin);
        if (!read.ok) throw new Error("The mock draft settings could not be read, so nothing was cleaned up.");
        if (read.invalid) {
          throw new Error("A stored mock draft setting could not be used, so nothing was cleaned up.");
        }
        return runMockDraftCleanup(admin, read.settings);
      },
      // Under maxDuration, so a run that overstays is written down as failed.
      { timeoutMs: 285_000 },
    );
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[cron/mock-draft-cleanup] failed", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
