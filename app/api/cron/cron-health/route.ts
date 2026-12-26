import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { recordCronRun, CRON_JOBS } from "@/lib/cron-runs";
import {
  closeAbandonedRuns,
  findFailingJobs,
  findMissedJobs,
  loadCronLedgerState,
  pruneCronRuns,
} from "@/lib/cron-health";
import { sendCronHealthEmail } from "@/lib/email/cron-health-emails";
import { checkDataFreshness, staleOnly, unreadOnly } from "@/lib/data-freshness";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** This job cannot report on itself: at the moment it runs, its own row is still
 *  marked running and its previous row is a day old, which is exactly what it
 *  would flag. */
const SELF = new Set<string>(["cron-health"]);

/**
 * GET /api/cron/cron-health
 *
 * Several checks in one, all about the schedule rather than any single run. The
 * fourth, added 2026-09-25: jobs that ran and RECORDED A FAILURE (findFailingJobs).
 * sync-ktc failed eighteen nights running with its error in the ledger and none
 * of the checks below looked at a finished run's status.
 *
 * ONE: find jobs that should have run and did not. This is the only thing on the
 * site that can see that failure. cron_runs records invocations that STARTED, so
 * a job the platform never fires writes no row at all: no error, no failed
 * status, and an admin health panel still showing its last success. On
 * 2026-08-14 sync-dynastyprocess and recalculate-beacon both silently did not
 * run, and the evidence was a missing day in the value series nobody found for
 * weeks. The check works backwards from CRON_JOBS, which is the registry the
 * admin panel already treats as canonical, so a job added there is covered
 * without touching this file.
 *
 * TWO: check whether the DATA moved, not just whether the jobs ran. Those come
 * apart in both directions. A table nothing is scheduled to write is never late,
 * so the check above cannot see it: players sat unchanged from 2026-05-18 to
 * 2026-08-25 with a perfect ledger, projecting players on IR as healthy the
 * whole time. And a job can run green while quietly skipping part of its
 * subject, which is how a season-ending injury kept reading 8.9 points a week.
 * Starting from the tables catches both.
 *
 * THREE: prune the ledger. cron_runs had no retention and had reached 135,591 rows
 * and 67 MB, 99.7 percent of it from three jobs running every minute or every
 * five. Retention is per cadence: a week of the high-frequency workers, a year
 * of the nightly jobs anyone actually reads.
 *
 * FIVE, run first: close every row still marked running well past any
 * maxDuration (closeAbandonedRuns). The platform kills a function at its limit
 * and the finalize never runs, so those rows used to say "running" forever and
 * only a job's newest row was ever examined. Closing them as errors is what
 * lets the failure check and the pruning see them.
 *
 * Scheduled at 16:00 UTC, last in the day, so every other job has had its window
 * before this looks. Runs every day whether or not anything is wrong; the email
 * only goes out when something is.
 *
 * A part of the check that could not run (abandoned runs not closed, a table
 * not read, the digest not sent, the ledger not pruned) is returned in
 * `failedSteps`, so the run is recorded as failed and the immediate failure
 * email goes out. So does a throw. A run the platform never starts is watched
 * from another daily job (lib/cron-health-watch.ts).
 *
 * Auth: `Authorization: Bearer <CRON_SECRET>` only.
 */
export async function GET(req: Request) {
  const cronAuth = verifyCronRequest(req);
  if (!cronAuth.ok) {
    return NextResponse.json({ error: cronAuth.error }, { status: cronAuth.status });
  }

  const supabase = createAdminClient();
  try {
    const result = await recordCronRun(supabase, "cron-health", async () => {
      const nowMs = Date.now();

      // Close every run the platform killed before it could finish, BEFORE the
      // ledger is read, so each one is counted as the failure it was. Its own
      // boundary: a problem here must not take the missed-run check down.
      let stalledReportable: Awaited<ReturnType<typeof closeAbandonedRuns>> = [];
      let abandonError: string | null = null;
      try {
        stalledReportable = await closeAbandonedRuns(supabase, nowMs, SELF);
      } catch (err) {
        abandonError = err instanceof Error ? err.message : String(err);
        console.warn("[cron/cron-health] closing abandoned runs failed:", abandonError);
      }

      const { lastRunByJob, recentByJob } = await loadCronLedgerState(supabase, CRON_JOBS);
      const missed = findMissedJobs(CRON_JOBS, lastRunByJob, nowMs, SELF);
      // Jobs that ran and recorded a failure (see findFailingJobs).
      const failing = findFailingJobs(CRON_JOBS, recentByJob, SELF);

      // A freshness problem never stops the run: a thrown one here would take
      // the missed-run check down with it. It is reported as a failed step.
      let freshnessError: string | null = null;
      let freshness: Awaited<ReturnType<typeof checkDataFreshness>> = [];
      try {
        freshness = await checkDataFreshness(supabase, nowMs);
      } catch (err) {
        freshnessError = err instanceof Error ? err.message : String(err);
        console.warn("[cron/cron-health] freshness check failed:", freshnessError);
      }
      const staleTables = staleOnly(freshness);
      const unreadTables = unreadOnly(freshness).map((r) => r.label);

      const anything =
        missed.length > 0 || stalledReportable.length > 0 || staleTables.length > 0 || failing.length > 0;
      let emailed = false;
      if (anything) {
        // Loud in the platform log as well as in the mailbox: an alert that
        // depends on one delivery channel is an alert with a single point of
        // failure, and Resend can be unconfigured or down.
        console.error(
          "[cron/cron-health] overdue:",
          missed.map((m) => `${m.name} (${m.hoursSince?.toFixed(1) ?? "never"}h)`).join(", ") || "none",
          "| abandoned:",
          stalledReportable.map((s) => `${s.name} (${s.count})`).join(", ") || "none",
          "| stale tables:",
          staleTables.map((r) => `${r.label} (${r.ageHours?.toFixed(1) ?? "?"}h)`).join(", ") ||
            "none",
          "| failing:",
          failing.map((f) => `${f.name} (${f.failedInARow} in a row)`).join(", ") || "none",
        );
        const sent = await sendCronHealthEmail({
          missed,
          stalled: stalledReportable,
          stale: staleTables,
          failing,
        });
        emailed = sent?.ok === true;
      }

      // Pruning runs last and on its own error boundary. A retention problem is
      // housekeeping; failing the whole job over it would take the missed-run
      // check down with it, and that check is the half nothing else covers.
      let pruned;
      let pruneError: string | null = null;
      try {
        pruned = await pruneCronRuns(supabase, CRON_JOBS, nowMs);
      } catch (err) {
        pruneError = err instanceof Error ? err.message : String(err);
        console.warn("[cron/cron-health] prune failed:", pruneError);
      }

      const failedSteps = [
        abandonError && `closing abandoned runs: ${abandonError}`,
        freshnessError && `freshness check: ${freshnessError}`,
        unreadTables.length > 0 && `tables that could not be read: ${unreadTables.join(", ")}`,
        anything && !emailed && "email: the digest was not sent",
        pruneError && `pruning the ledger: ${pruneError}`,
      ].filter((step): step is string => Boolean(step));

      return {
        ok: true as const,
        failedSteps,
        jobsChecked: CRON_JOBS.length - SELF.size,
        missed,
        stalled: stalledReportable,
        abandonError,
        staleTables: staleTables.map((r) => ({
          table: r.table,
          label: r.label,
          ageHours: r.ageHours === null ? null : Number(r.ageHours.toFixed(1)),
          maxAgeHours: r.maxAgeHours,
        })),
        tablesChecked: freshness.length - unreadTables.length,
        unreadTables,
        freshnessError,
        failing,
        emailed,
        pruned: pruned?.deleted ?? 0,
        pruneCapped: pruned?.capped ?? false,
        pruneByWindow: pruned?.byWindow ?? [],
        pruneError,
      };
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[cron/cron-health] failed", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
