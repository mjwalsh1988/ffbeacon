import { NextResponse, after } from "next/server";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { recordCronRun } from "@/lib/cron-runs";
import { runLeagueSyncWorker, type WorkerSummary } from "@/lib/league-bulk-sync";
import { loadManagerPulseSettings } from "@/lib/manager-pulse/settings";
import { wakeLeagueSyncWorker } from "@/lib/league-sync-wake";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

/**
 * Drains the Sync all queue (public.league_sync_jobs) and the Manager Pulse
 * footprint queue that shares it, one pass at a time, guarded by
 * league_sync_worker_lease (migration 0264) so exactly one pass ever drains
 * the queue at once: with one drainer, the process-wide Sleeper token bucket
 * IS the site's Sleeper budget for queue traffic (see the module doc comment
 * in lib/league-bulk-sync.ts).
 *
 *   GET   the cron tick (vercel.json, every minute). Runs a pass inline if
 *         nobody holds the lease; the backstop for when nothing else woke
 *         the worker.
 *   POST  the wake: acquire the lease, schedule the pass in after(), answer
 *         202 immediately. Called by lib/league-sync-wake.ts from a request
 *         path that just queued work, so it starts draining without waiting
 *         out the rest of the minute.
 *
 * Cron auth (`Authorization: Bearer <CRON_SECRET>`) and nothing else, on both
 * verbs: the wake carries the same secret the cron tick does, not a session.
 *
 * Every response, on every branch of both verbs, carries Cache-Control:
 * no-store: this is operational state about a queue, never a cacheable
 * resource, matching the convention the two Manager Pulse run routes hold.
 */

async function runPass(
  admin: ReturnType<typeof createAdminClient>,
  holder: string,
  reason: string,
): Promise<void> {
  try {
    // quietWhen (PERF-T060). This job ticks every minute and the queue is
    // empty for most of them, so it was writing 1,440 ledger rows a day about
    // having found nothing to do, and `cron_runs` had grown to 76 MB. A pass
    // that claimed nothing AND finalized nothing has nothing to record;
    // `recordCronRun` still writes one heartbeat row an hour on those, so
    // /admin/system cron-health can still see the job is alive.
    const summary = await recordCronRun(
      admin,
      "league-sync-worker",
      () => runLeagueSyncWorker(admin, { holder }),
      {
        quietWhen: (s: WorkerSummary) =>
          s.claimed === 0 &&
          s.finalized === 0 &&
          s.reaped === 0 &&
          s.requestsCompleted === 0 &&
          s.liveReports === 0,
      },
    );
    console.log(`[cron/league-sync-worker] pass (${reason})`, summary);
    await admin.rpc("release_league_sync_lease", { p_holder: holder });
    // Only wake again when pending work actually remains, so the self-chain
    // cannot loop without work: the lease bounds every pass this could start.
    //
    // The count comes back on the pass summary now (PERF-T060). It is read off
    // the same league_sync_tick call that claimed the jobs, so the separate
    // head count this used to run every minute is gone. A pass that never won
    // the lease reports 0, which is also the pass that must not self-chain:
    // somebody else is already draining.
    if (summary.pendingCount > 0) await wakeLeagueSyncWorker("self-chain");
  } catch (err) {
    console.error(
      "[cron/league-sync-worker] pass failed",
      err instanceof Error ? err.message : err,
    );
    await admin.rpc("release_league_sync_lease", { p_holder: holder });
  }
}

/**
 * Take the lease. False means another pass holds it. A failed request is not
 * that: it is recorded as a failed run, so cron health and the owner's alert
 * see a queue that cannot be drained, and null comes back.
 */
async function acquire(
  admin: ReturnType<typeof createAdminClient>,
  holder: string,
): Promise<boolean | null> {
  const settings = await loadManagerPulseSettings(admin);
  const { data, error } = await admin.rpc("try_acquire_league_sync_lease", {
    p_holder: holder,
    p_seconds: settings.sync.passBudgetSeconds + 30,
  });
  if (!error) return data === true;
  console.error("[cron/league-sync-worker] lease request failed", error.message);
  // recordCronRun writes the row, alerts, and rethrows what we threw.
  await recordCronRun(admin, "league-sync-worker", async () => {
    throw new Error(`lease request failed: ${error.message}`);
  }).catch(() => undefined);
  return null;
}

function leaseFailed() {
  return NextResponse.json(
    { error: "The queue lock could not be checked" },
    { status: 500, headers: NO_STORE_HEADERS },
  );
}

/** Cron tick: run a pass inline if nobody holds the lease. */
export async function GET(req: Request) {
  const auth = verifyCronRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: NO_STORE_HEADERS });
  }
  const admin = createAdminClient();
  const holder = `cron:${randomUUID()}`;
  const held = await acquire(admin, holder);
  if (held === null) return leaseFailed();
  if (!held) {
    return NextResponse.json({ ok: true, skipped: "lease held" }, { headers: NO_STORE_HEADERS });
  }
  await runPass(admin, holder, "cron");
  return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
}

/** Wake: acquire the lease, schedule the pass, answer immediately. */
export async function POST(req: Request) {
  const auth = verifyCronRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: NO_STORE_HEADERS });
  }
  const admin = createAdminClient();
  const holder = `wake:${randomUUID()}`;
  const held = await acquire(admin, holder);
  if (held === null) return leaseFailed();
  if (!held) {
    return NextResponse.json(
      { started: false, reason: "lease held" },
      { headers: NO_STORE_HEADERS },
    );
  }
  // Logged only, never trusted for anything else: it is a reason string in a
  // request that is otherwise authenticated exactly like the cron tick.
  // Stripped to a small safe character set and length before it ever reaches
  // a log line: an unfiltered header value could carry CRLF and forge whole
  // lines in the operator's own log.
  const reason = (req.headers.get("x-wake-reason") ?? "wake").replace(/[^A-Za-z0-9:_-]/g, "").slice(0, 40) || "wake";
  after(() => runPass(admin, holder, reason));
  return NextResponse.json({ started: true }, { status: 202, headers: NO_STORE_HEADERS });
}
