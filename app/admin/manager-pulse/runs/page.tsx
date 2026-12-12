import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { formatEastern, formatDuration } from "@/lib/datetime";
import { ManagerPulseSubnav } from "@/components/admin/manager-pulse-subnav";
import { Pager } from "@/components/admin/pager";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Manager Pulse runs" };

const PAGE_SIZE = 20;

const RUN_STATUSES = [
  "pending",
  "capturing",
  "computing",
  "complete",
  "error",
  "throttled",
] as const;
type RunStatus = (typeof RUN_STATUSES)[number];

function isRunStatus(value: string): value is RunStatus {
  return (RUN_STATUSES as readonly string[]).includes(value);
}

/** The two job kinds league_sync_jobs_job_kind_check permits (migration
 *  0255). 'pulse' is a Sync all job; 'footprint' is a Manager Pulse capture
 *  job. Both are drained by the same worker, from the same table, which is
 *  why their telemetry is compared side by side here. */
const JOB_KINDS = ["pulse", "footprint"] as const;
type JobKind = (typeof JOB_KINDS)[number];

const JOB_KIND_LABEL: Record<JobKind, string> = {
  pulse: "Sync all",
  footprint: "Manager Pulse capture",
};

function isJobKind(value: string): value is JobKind {
  return (JOB_KINDS as readonly string[]).includes(value);
}

/** Telemetry window for MPS-T049: the last 24 hours of finished jobs. */
const TELEMETRY_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Real ceiling on how many finished jobs this page will read to build the
 *  percentile table. The window is already bounded by time; this additionally
 *  bounds the READ so a day busier than usual cannot turn a 24-hour window
 *  into an unbounded select. Ordered newest-first, so a capped read still
 *  reflects the most recent slice of the window rather than an arbitrary one.
 *  PostgREST caps a plain select at 1000 rows regardless of a larger
 *  `.limit()`, so this cap is reached by paging (see TELEMETRY_PAGE_SIZE)
 *  rather than by a single `.limit(TELEMETRY_ROW_CAP)` call. */
const TELEMETRY_ROW_CAP = 10000;

/** Page size for loadJobTelemetry, matching PostgREST's own 1000-row cap on a
 *  plain select. */
const TELEMETRY_PAGE_SIZE = 1000;

type TelemetryBucket = { durations: number[]; calls: number[] };

type TelemetryRow = {
  job_kind: string;
  duration_ms: number | null;
  sleeper_calls: number | null;
};

/**
 * Duration and Sleeper-call samples per job kind, over the telemetry window.
 *
 * duration_ms and sleeper_calls are both nullable (migration 0264): a job that
 * finished before that migration carries neither. Those jobs are counted in
 * the sample size but excluded from BOTH percentile arrays, so a null never
 * becomes a false zero and never silently drags a percentile down.
 *
 * Paged up to TELEMETRY_ROW_CAP, newest-first, so the cap is real rather than
 * silently truncated at PostgREST's own 1000-row default.
 */
async function loadJobTelemetry(
  admin: ReturnType<typeof createAdminClient>,
): Promise<{ byKind: Map<JobKind, TelemetryBucket>; capped: boolean }> {
  const cutoff = new Date(Date.now() - TELEMETRY_WINDOW_MS).toISOString();
  const rows: TelemetryRow[] = [];
  let capped = false;
  for (let from = 0; from < TELEMETRY_ROW_CAP; from += TELEMETRY_PAGE_SIZE) {
    const to = Math.min(from + TELEMETRY_PAGE_SIZE, TELEMETRY_ROW_CAP) - 1;
    const { data, error } = await admin
      .from("league_sync_jobs")
      .select("job_kind, duration_ms, sleeper_calls")
      .not("finished_at", "is", null)
      .gte("finished_at", cutoff)
      .order("finished_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);
    if (error) throw new Error(`manager pulse job telemetry: read failed at row ${from}: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...(data as TelemetryRow[]));
    if (data.length < to - from + 1) break;
    if (to + 1 >= TELEMETRY_ROW_CAP) capped = true;
  }

  const byKind = new Map<JobKind, TelemetryBucket>();
  for (const row of rows) {
    const kind: JobKind = isJobKind(row.job_kind) ? row.job_kind : "pulse";
    const bucket = byKind.get(kind) ?? { durations: [], calls: [] };
    if (row.duration_ms != null) bucket.durations.push(row.duration_ms);
    if (row.sleeper_calls != null) bucket.calls.push(row.sleeper_calls);
    byKind.set(kind, bucket);
  }
  for (const bucket of byKind.values()) {
    bucket.durations.sort((a, b) => a - b);
    bucket.calls.sort((a, b) => a - b);
  }
  return { byKind, capped };
}

/** Nearest-rank percentile. Small samples make interpolation false precision,
 *  and a null return (empty sample) is rendered as "no data yet" rather than
 *  a misleading zero. */
function percentileNearestRank(sortedAsc: number[], p: number): number | null {
  if (sortedAsc.length === 0) return null;
  const rank = Math.ceil(p * sortedAsc.length);
  return sortedAsc[Math.max(0, Math.min(sortedAsc.length - 1, rank - 1))];
}

type RunRow = {
  id: string;
  sleeper_user_id: string;
  sleeper_handle: string | null;
  season_from: number;
  season_to: number;
  status: string;
  leagues_total: number;
  leagues_done: number;
  leagues_failed: number;
  detail: string | null;
  counts_against_cooldown: boolean;
  requested_at: string;
  completed_at: string | null;
};

type RunLeagueRow = {
  run_id: string;
  sleeper_league_id: string;
  season: number;
  league_name: string | null;
  league_category: string | null;
  status: string;
  detail: string | null;
};

/** Rows per page when paging manager_pulse_run_leagues. PostgREST caps a
 *  plain select at 1000 regardless of a larger `.limit()`. */
const LEAGUE_PAGE_SIZE = 1000;

/** Real ceiling on how many league rows this page will read across the
 *  20 runs on screen. 20 runs at up to 60 leagues each is 1200 rows, so the
 *  previous single unranged read (PostgREST's own 1000-row default) silently
 *  dropped some runs' leagues; this cap is high enough to cover a full page
 *  of runs at that size with headroom, and low enough to bound a pathological
 *  run count. */
const RUN_LEAGUE_ROW_CAP = 5000;

/** Every manager_pulse_run_leagues row for the given run ids, paged up to
 *  RUN_LEAGUE_ROW_CAP, ordered season desc, league id, then row id (the same
 *  league can appear in two runs) so paging never overlaps or skips rows. A
 *  failed page throws rather than returning the rows read so far. */
async function loadRunLeagues(
  admin: ReturnType<typeof createAdminClient>,
  runIds: string[],
): Promise<{ rows: RunLeagueRow[]; capped: boolean }> {
  if (runIds.length === 0) return { rows: [], capped: false };
  const rows: RunLeagueRow[] = [];
  let capped = false;
  for (let from = 0; from < RUN_LEAGUE_ROW_CAP; from += LEAGUE_PAGE_SIZE) {
    const to = Math.min(from + LEAGUE_PAGE_SIZE, RUN_LEAGUE_ROW_CAP) - 1;
    const { data, error } = await admin
      .from("manager_pulse_run_leagues")
      .select("run_id, sleeper_league_id, season, league_name, league_category, status, detail")
      .in("run_id", runIds)
      .order("season", { ascending: false })
      .order("sleeper_league_id", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);
    if (error) throw new Error(`manager pulse run leagues: read failed at row ${from}: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...(data as RunLeagueRow[]));
    if (data.length < to - from + 1) break;
    if (to + 1 >= RUN_LEAGUE_ROW_CAP) capped = true;
  }
  return { rows, capped };
}

function statusTone(status: string): string {
  if (status === "error") return "ss-tag ss-tag-flare";
  if (status === "complete") return "ss-tag";
  if (status === "throttled") return "ss-tag";
  if (status === "capturing" || status === "computing")
    return "ss-tag";
  return "ss-tag";
}

function leagueStatusTone(status: string): string {
  if (status === "failed") return "ss-tag ss-tag-flare";
  if (status === "done" || status === "fresh")
    return "ss-tag";
  if (status === "queued") return "ss-tag";
  return "ss-tag";
}

export default async function ManagerPulseRunsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string }>;
}) {
  await requireAdmin("/admin/manager-pulse/runs");

  const { page: pageParam, status: statusParam } = await searchParams;
  const pageNum = Math.max(1, Number.parseInt(pageParam ?? "1", 10) || 1);
  const statusFilter = statusParam && isRunStatus(statusParam) ? statusParam : null;

  const admin = createAdminClient();

  const from = (pageNum - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  let query = admin
    .from("manager_pulse_runs")
    .select(
      "id, sleeper_user_id, sleeper_handle, season_from, season_to, status, leagues_total, leagues_done, leagues_failed, detail, counts_against_cooldown, requested_at, completed_at",
      { count: "exact" },
    )
    .order("requested_at", { ascending: false });
  if (statusFilter) query = query.eq("status", statusFilter);

  const [{ data, count, error }, telemetry] = await Promise.all([
    query.range(from, to),
    loadJobTelemetry(admin),
  ]);

  const runs = (data ?? []) as RunRow[];
  const totalCount = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const currentPage = Math.min(pageNum, totalPages);

  const runIds = runs.map((r) => r.id);
  const { rows: leagueRows, capped: leaguesCapped } = await loadRunLeagues(admin, runIds);

  const leaguesByRun = new Map<string, RunLeagueRow[]>();
  for (const row of leagueRows) {
    const existing = leaguesByRun.get(row.run_id);
    if (existing) existing.push(row);
    else leaguesByRun.set(row.run_id, [row]);
  }

  return (
    <>
      <ManagerPulseSubnav />
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <h1 className="ss-display text-[clamp(40px,5vw,64px)]">Manager Pulse runs</h1>
        <p className="mt-2 max-w-2xl text-sm text-ink-muted">
          Every requested lookup, newest first: who was looked up, how far the capture got, and what
          it says when something stalls.
        </p>
        <p className="mt-2 max-w-2xl text-sm text-ink-muted">
          A run marked <span className="font-semibold text-ink">free run</span> queued no new work,
          because every league-season it needed was already fresh. A free run does not spend the
          reader&apos;s hourly cooldown, so two runs close together for the same handle is not a sign
          the limit is broken.
        </p>

        <section aria-labelledby="mp-runs-telemetry" className="mt-8">
          <h2 id="mp-runs-telemetry" className="ss-display text-[clamp(24px,3vw,32px)]">
            Job telemetry, last 24 hours
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-ink-muted">
            p50 and p95 of how long a job took and how many Sleeper calls it made, by job kind, for
            every job that finished in the last 24 hours.
          </p>
          {telemetry.capped ? (
            <p className="mt-2 text-xs text-signal-warning border-t-3 border-line pt-3">
              This reads at most {TELEMETRY_ROW_CAP} finished jobs, newest first. On a day busier than
              that cap, the figures below reflect a shorter, more recent slice of the 24-hour window
              rather than all of it.
            </p>
          ) : null}
          <div
            tabIndex={0}
            role="region"
            aria-label="Job telemetry table, scrollable"
            className="mt-3 overflow-x-auto focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ss-scroll"
          >
            <table className="ss-table w-full">
              <caption className="sr-only">
                Duration and Sleeper call count percentiles by job kind, over the last 24 hours
              </caption>
              <thead>
                <tr>
                  <th scope="col">
                    Job kind
                  </th>
                  <th scope="col">
                    Duration p50
                  </th>
                  <th scope="col">
                    Duration p95
                  </th>
                  <th scope="col">
                    Sleeper calls p50
                  </th>
                  <th scope="col">
                    Sleeper calls p95
                  </th>
                  <th scope="col">
                    Sample
                  </th>
                </tr>
              </thead>
              <tbody>
                {JOB_KINDS.map((kind) => {
                  const bucket = telemetry.byKind.get(kind);
                  const durations = bucket?.durations ?? [];
                  const calls = bucket?.calls ?? [];
                  const durationP50 = percentileNearestRank(durations, 0.5);
                  const durationP95 = percentileNearestRank(durations, 0.95);
                  const callsP50 = percentileNearestRank(calls, 0.5);
                  const callsP95 = percentileNearestRank(calls, 0.95);
                  return (
                    <tr key={kind}>
                      <th scope="row">
                        {JOB_KIND_LABEL[kind]}
                      </th>
                      <td className="text-ink-muted">{formatDuration(durationP50)}</td>
                      <td className="text-ink-muted">{formatDuration(durationP95)}</td>
                      <td className="text-ink-muted">{callsP50 ?? "n/a"}</td>
                      <td className="text-ink-muted">{callsP95 ?? "n/a"}</td>
                      <td className="text-ink-muted">
                        {durations.length} duration, {calls.length} call sample
                        {calls.length === 1 ? "" : "s"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-ink-subtle">
            A job that finished before duration_ms and sleeper_calls existed (migration 0264) is
            simply left out of both samples above; its absence is never counted as a zero.
          </p>
        </section>

        {error ? (
          <p className="mt-6 text-sm text-signal-danger border-t-3 border-flare-ink pt-3">
            Could not load runs. {error.message}
          </p>
        ) : (
          <>
            <form
              method="GET"
              role="search"
              aria-label="Filter runs by status"
              className="mt-6 flex flex-wrap items-end gap-3"
            >
              <div className="flex flex-col gap-1">
                <label htmlFor="run-status" className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                  Filter by status
                </label>
                <select
                  id="run-status"
                  name="status"
                  defaultValue={statusFilter ?? ""}
                  className="ss-field w-56"
                >
                  <option value="">All statuses</option>
                  {RUN_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="ss-btn ss-btn-outline ss-btn-sm"
              >
                Filter
              </button>
              {statusFilter ? (
                <Link
                  href="/admin/manager-pulse/runs"
                  className="inline-flex min-h-11 items-center px-1 text-sm text-accent underline underline-offset-2"
                >
                  Clear filter
                </Link>
              ) : null}
            </form>

            <p className="mt-4 text-sm text-ink-muted">
              {totalCount} run{totalCount === 1 ? "" : "s"}
              {statusFilter ? ` with status "${statusFilter}"` : ""}.
            </p>

            {leaguesCapped ? (
              <p className="mt-2 text-xs text-signal-warning border-t-3 border-line pt-3">
                This page reads at most {RUN_LEAGUE_ROW_CAP} league-season rows across the runs shown
                below. Some runs&apos; league lists on this page may be incomplete; narrow the status
                filter or move to a different page to see the rest.
              </p>
            ) : null}

            {runs.length === 0 ? (
              <p className="mt-4 text-sm text-ink-muted border-t-3 border-line pt-4">
                No runs match that filter.
              </p>
            ) : (
              <>
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Manager Pulse runs table, scrollable"
                  className="mt-4 overflow-x-auto focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ss-scroll"
                >
                  <table className="ss-table w-max min-w-full">
                    <caption className="sr-only">
                      Manager Pulse runs, newest first, page {currentPage} of {totalPages}
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">
                          Handle
                        </th>
                        <th scope="col">
                          Window
                        </th>
                        <th scope="col">
                          Status
                        </th>
                        <th scope="col">
                          Progress
                        </th>
                        <th scope="col">
                          Requested
                        </th>
                        <th scope="col">
                          Duration
                        </th>
                        <th scope="col">
                          Detail
                        </th>
                        <th scope="col">
                          Leagues
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {runs.map((run) => {
                        const leagues = leaguesByRun.get(run.id) ?? [];
                        const durationMs =
                          run.status === "complete" && run.completed_at
                            ? new Date(run.completed_at).getTime() - new Date(run.requested_at).getTime()
                            : null;
                        return (
                          <tr key={run.id} className="align-top">
                            <th scope="row">
                              {run.sleeper_handle ?? run.sleeper_user_id}
                            </th>
                            <td className="text-ink-muted">
                              {run.season_from} to {run.season_to}
                              {!run.counts_against_cooldown ? (
                                <span className="ss-kicker ml-1.5">
                                  Free run
                                  <span className="sr-only">
                                    : this run queued no new work, so it did not use the reader&apos;s
                                    hourly cooldown.
                                  </span>
                                </span>
                              ) : null}
                            </td>
                            <td>
                              <span
                                className={statusTone(run.status)}
                              >
                                {run.status}
                              </span>
                            </td>
                            <td className="text-ink">
                              {run.leagues_done} of {run.leagues_total}
                              {run.leagues_failed > 0 ? (
                                <span className="ml-1 text-signal-danger">
                                  , {run.leagues_failed} failed
                                </span>
                              ) : null}
                            </td>
                            <td className="text-ink-muted">{formatEastern(run.requested_at)}</td>
                            <td className="text-ink-muted">{formatDuration(durationMs)}</td>
                            <td className="max-w-xs text-ink-muted">
                              {run.detail ?? ""}
                            </td>
                            <td>
                              <details>
                                <summary className="min-h-11 cursor-pointer select-none px-2 py-2 text-xs font-semibold text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus">
                                  {leagues.length} league{leagues.length === 1 ? "" : "s"}
                                </summary>
                                {leagues.length === 0 ? (
                                  <p className="mt-2 max-w-xs text-xs text-ink-subtle">
                                    No league-seasons recorded for this run.
                                  </p>
                                ) : (
                                  <ul className="mt-2 max-w-xs space-y-2">
                                    {leagues.map((lg) => (
                                      <li
                                        key={`${lg.run_id}-${lg.sleeper_league_id}-${lg.season}`}
                                        className="border-t-3 border-line pt-4"
                                      >
                                        <p className="text-xs font-medium text-ink">
                                          {lg.league_name ?? "Unnamed league"}{" "}
                                          <span className="text-ink-subtle">{lg.season}</span>
                                        </p>
                                        <span
                                          className={`mt-1 ${leagueStatusTone(lg.status)}`}
                                        >
                                          {lg.status}
                                        </span>
                                        {lg.detail ? (
                                          <p className="mt-1 text-[11px] text-ink-subtle">{lg.detail}</p>
                                        ) : null}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </details>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Pager
                  basePath="/admin/manager-pulse/runs"
                  paramName="page"
                  currentPage={currentPage}
                  totalPages={totalPages}
                  label="Manager Pulse run pages"
                  extraParams={statusFilter ? { status: statusFilter } : undefined}
                />
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}
