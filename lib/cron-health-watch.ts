/**
 * The one check the schedule health check cannot make: that it ran and finished.
 *
 * A job the platform never starts, or kills partway, sends nothing, and
 * cron-health skips its own rows. So one other daily job calls this. It runs
 * before 16:00 UTC, when the last health run is under a day old.
 *
 * One email per outage: the caller stores `alertedAt` in its own run result,
 * and nothing more is sent until the health check has finished a run again.
 *
 * Never throws, and gives up after WATCH_BUDGET_MS: the job that calls it has
 * its own work to do.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { findMissedJobs, isStaleRunning, loadCronLedgerState } from "./cron-health";
import { CRON_JOBS } from "./cron-runs";
import { sendCronHealthEmail } from "./email/cron-health-emails";

/** The key on the caller's `cron_runs.result` that records the alert. */
export const WATCH_MARKER_KEY = "healthWatchAlertedAt";

export const WATCH_BUDGET_MS = 15_000;

/** The job that runs this, whose rows hold the marker. */
const CALLER = "community-rankings";

export type HealthWatch = {
  /** When an alert went out on this call. */
  alertedAt: string | null;
  /** Why the watch could not do its work. */
  error: string | null;
};

/** Whether an alert already went out since the health check last finished a run. */
async function alreadyAlerted(supabase: SupabaseClient<Database>): Promise<boolean> {
  const finished = await supabase
    .from("cron_runs")
    .select("started_at")
    .eq("job_name", "cron-health")
    .neq("status", "running")
    .order("started_at", { ascending: false })
    .limit(1);
  // A lookup that fails errs toward sending.
  if (finished.error) return false;
  const marked = await supabase
    .from("cron_runs")
    .select("id")
    .eq("job_name", CALLER)
    .gt("started_at", finished.data?.[0]?.started_at ?? new Date(0).toISOString())
    .not(`result->>${WATCH_MARKER_KEY}`, "is", null)
    .limit(1);
  return !marked.error && (marked.data ?? []).length > 0;
}

async function check(supabase: SupabaseClient<Database>, nowMs: number): Promise<HealthWatch> {
  const jobs = CRON_JOBS.filter((job) => job.name === "cron-health");
  const { lastRunByJob, recentByJob } = await loadCronLedgerState(supabase, jobs);
  const missed = findMissedJobs(jobs, lastRunByJob, nowMs);
  const newest = recentByJob.get("cron-health")?.[0];
  const stalled =
    newest?.status === "running" && isStaleRunning(newest.started_at, nowMs)
      ? [{ name: "cron-health", startedAt: newest.started_at, count: 1 }]
      : [];
  if (missed.length === 0 && stalled.length === 0) return { alertedAt: null, error: null };

  console.error("[cron-health-watch] the schedule health check did not run or did not finish");
  if (await alreadyAlerted(supabase)) return { alertedAt: null, error: null };

  // A stuck run is the news when there is one, even if it is also overdue.
  const sent = await sendCronHealthEmail({ missed: stalled.length > 0 ? [] : missed, stalled });
  return sent?.ok
    ? { alertedAt: new Date(nowMs).toISOString(), error: null }
    : { alertedAt: null, error: "the email was not sent" };
}

export async function watchHealthCheck(
  supabase: SupabaseClient<Database>,
  nowMs: number = Date.now(),
): Promise<HealthWatch> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const budget = new Promise<HealthWatch>((resolve) => {
    timer = setTimeout(
      () => resolve({ alertedAt: null, error: `no answer in ${WATCH_BUDGET_MS / 1000} seconds` }),
      WATCH_BUDGET_MS,
    );
  });
  const work = check(supabase, nowMs).catch((err: unknown): HealthWatch => {
    const error =
      err instanceof Error
        ? err.message
        : ((err as { message?: string } | null)?.message ?? JSON.stringify(err));
    console.warn("[cron-health-watch] could not check on cron-health:", error);
    return { alertedAt: null, error };
  });
  try {
    return await Promise.race([work, budget]);
  } finally {
    clearTimeout(timer);
  }
}
