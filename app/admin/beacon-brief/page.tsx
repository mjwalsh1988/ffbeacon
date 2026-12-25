import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { BeaconBriefPageShell } from "@/components/admin/beacon-brief-page-shell";
import { formatEastern } from "@/lib/datetime";

export const metadata: Metadata = { title: "Pipeline health" };
export const dynamic = "force-dynamic";

function StatCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number;
  hint?: string;
  tone?: "danger";
}) {
  return (
    <div className="border-t border-line-soft pt-4">
      <p className="text-xs font-medium uppercase tracking-wide text-ink-subtle">
        {label}
      </p>
      <p
        className={`mt-1 text-2xl font-bold ${tone === "danger" && value > 0 ? "text-signal-danger" : "text-ink"}`}
      >
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-ink-subtle">{hint}</p> : null}
    </div>
  );
}

export default async function BeaconBriefOverviewPage() {
  await requireAdmin("/admin/beacon-brief");
  const admin = createAdminClient();

  const [
    activeSources,
    publishedArticles,
    pendingWork,
    postsUnderDeletionWatch,
    failedJobs,
    pendingModeration,
    filteredPosts,
    curateRun,
    workerRun,
    recentLogs,
    xApiHealth,
    aiHealthRow,
    heldPosts,
  ] = await Promise.all([
    admin
      .from("news_sources")
      .select("*", { count: "exact", head: true })
      .eq("is_active", true),
    admin
      .from("articles")
      .select("*", { count: "exact", head: true })
      .eq("origin", "beacon_brief")
      .eq("status", "published"),
    admin
      .from("beacon_brief_queue")
      .select("*", { count: "exact", head: true })
      .eq("status", "pending")
      .not("job_type", "in", "(deletion_check,deletion_sweep)"),
    // Posts still under deletion watch. The old stat counted queued per-article
    // check jobs; the batched sweep has at most one job in flight, so the useful
    // number is how many published posts are still being re-verified.
    admin
      .from("news_ingestions")
      .select("*", { count: "exact", head: true })
      .not("article_id", "is", null)
      .eq("status", "published")
      .gte(
        "created_at",
        new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString(),
      ),
    admin
      .from("beacon_brief_queue")
      .select("*", { count: "exact", head: true })
      .eq("status", "failed"),
    admin
      .from("beacon_brief_moderation")
      .select("*", { count: "exact", head: true })
      .eq("status", "pending"),
    admin
      .from("news_ingestions")
      .select("*", { count: "exact", head: true })
      .eq("status", "filtered"),
    admin
      .from("cron_runs")
      .select("status, started_at")
      .eq("job_name", "beacon-brief-curate")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("cron_runs")
      .select("status, started_at")
      .eq("job_name", "beacon-brief-worker")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("beacon_brief_logs")
      .select("id, stage, level, message, created_at")
      .order("created_at", { ascending: false })
      .limit(15),
    admin
      .from("beacon_brief_health")
      .select("status, error_kind, error_detail, failing_since, last_success_at")
      .eq("component", "x_api")
      .maybeSingle(),
    admin
      .from("beacon_brief_health")
      .select(
        "status, error_detail, failing_since, last_success_at, consecutive_failures",
      )
      .eq("component", "ai")
      .maybeSingle(),
    admin
      .from("news_ingestions")
      .select("*", { count: "exact", head: true })
      .eq("status", "new"),
  ]);

  const xHealth = xApiHealth.data;
  const xHealthDown = xHealth?.status === "outage";
  const aiHealth = aiHealthRow.data;
  const aiHealthDown = aiHealth?.status === "outage";
  const aiState = !aiHealth
    ? "not checked yet"
    : aiHealthDown
      ? "failing"
      : aiHealth.consecutive_failures > 0
        ? "having trouble"
        : "working";
  const heldLine = heldPosts.error
    ? "Posts waiting to be sorted: count not available."
    : `Posts waiting to be sorted: ${(heldPosts.count ?? 0).toLocaleString("en-US")}`;

  const lastRun = (r: {
    data: { status: string; started_at: string } | null;
  }) =>
    r.data
      ? `${r.data.status} at ${formatEastern(r.data.started_at)}`
      : "no runs yet";

  const logs = recentLogs.data ?? [];

  return (
    <BeaconBriefPageShell
      title="Pipeline health"
      description="The curation pipeline that feeds the desk: source and article counts, queue health, the X API, the AI service, and recent activity. Curation runs every 5 minutes; the worker drains the queue every minute."
    >
      <div className="ss-stack">
        <section aria-labelledby="bb-stats">
          <h2 id="bb-stats" className="sr-only">
            Counts
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
            <StatCard
              label="Active sources"
              value={activeSources.count ?? 0}
              hint="accounts we watch"
            />
            <StatCard
              label="Published"
              value={publishedArticles.count ?? 0}
              hint="live articles"
            />
            <StatCard
              label="Queued tasks"
              value={pendingWork.count ?? 0}
              hint="posts and articles waiting"
            />
            <StatCard
              label="Deletion watch"
              value={postsUnderDeletionWatch.count ?? 0}
              hint="posts still re-checked at source"
            />
            <StatCard
              label="Failed tasks"
              value={failedJobs.count ?? 0}
              tone="danger"
              hint="need attention"
            />
            <StatCard
              label="Needs review"
              value={pendingModeration.count ?? 0}
              tone="danger"
              hint="waiting on you"
            />
            <StatCard
              label="Filtered"
              value={filteredPosts.count ?? 0}
              hint="non-football, held back"
            />
          </div>
        </section>

        <section aria-labelledby="bb-runs">
          <h2
            id="bb-runs"
            className="ss-display text-[28px] sm:text-[32px]"
          >
            Last cron runs
          </h2>
          <dl className="mt-6 grid gap-6 sm:grid-cols-2">
            <div>
              <dt className="text-sm font-medium text-ink">
                Curation (every 5 min)
              </dt>
              <dd className="mt-1 text-sm text-ink-muted">
                {lastRun(curateRun)}
              </dd>
            </div>
            <div>
              <dt className="text-sm font-medium text-ink">
                Worker (every minute)
              </dt>
              <dd className="mt-1 text-sm text-ink-muted">
                {lastRun(workerRun)}
              </dd>
            </div>
          </dl>
        </section>

        {/* The 2026-07-31 outage was invisible here: the crons kept reporting
            success while every X call failed. This is the one place that says so
            out loud, and it stays on screen instead of arriving once by email. */}
        <section aria-labelledby="bb-integrations">
          <h2
            id="bb-integrations"
            className="ss-display text-[28px] sm:text-[32px]"
          >
            Integrations
          </h2>
          <div
            className={`mt-6 ${
              xHealthDown ? "border-l-2 border-flare-ink pl-4" : ""
            }`}
          >
            <p className="text-sm font-medium text-ink">
              X (Twitter) API:{" "}
              <span
                className={xHealthDown ? "text-signal-danger" : "text-ink-muted"}
              >
                {xHealthDown ? "down" : "working"}
              </span>
            </p>
            {xHealthDown ? (
              <p className="mt-1 text-sm text-ink-muted">
                {xHealth?.error_detail ?? "no detail recorded"}. Failing since{" "}
                {formatEastern(xHealth?.failing_since)}. Polling is paused and
                retries automatically; no articles publish until it recovers.
              </p>
            ) : (
              <p className="mt-1 text-sm text-ink-muted">
                Last successful call {formatEastern(xHealth?.last_success_at)}.
              </p>
            )}
          </div>
          <div
            className={`mt-6 ${
              aiHealthDown ? "border-l-2 border-flare-ink pl-4" : ""
            }`}
          >
            <p className="text-sm font-medium text-ink">
              AI service:{" "}
              <span
                className={aiHealthDown ? "text-signal-danger" : "text-ink-muted"}
              >
                {aiState}
              </span>
            </p>
            {aiHealthDown ? (
              <p className="mt-1 text-sm text-ink-muted">
                {aiHealth?.error_detail ?? "no detail recorded"}. Failing since{" "}
                {formatEastern(aiHealth?.failing_since)}. New posts are held and
                none are dropped for age.
              </p>
            ) : aiHealth?.last_success_at ? (
              <p className="mt-1 text-sm text-ink-muted">
                Last successful call {formatEastern(aiHealth.last_success_at)}.
              </p>
            ) : (
              <p className="mt-1 text-sm text-ink-muted">
                No call recorded yet.
              </p>
            )}
            <p className="mt-1 text-sm text-ink-muted">{heldLine}</p>
          </div>
        </section>

        <section aria-labelledby="bb-activity">
          <h2
            id="bb-activity"
            className="ss-display text-[28px] sm:text-[32px]"
          >
            Recent activity
          </h2>
          {logs.length === 0 ? (
            <p className="mt-6 text-sm text-ink-muted">No activity yet.</p>
          ) : (
            <ul className="mt-6">
              {logs.map((l) => (
                <li
                  key={l.id}
                  className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line-soft py-4 text-sm"
                >
                  <span className="font-mono text-xs text-ink-subtle">
                    {formatEastern(l.created_at)}
                  </span>
                  <span className="ss-tag">
                    {l.stage}
                  </span>
                  <span
                    className={
                      l.level === "error"
                        ? "text-signal-danger"
                        : l.level === "warn"
                          ? "text-signal-warning"
                          : "text-ink"
                    }
                  >
                    {l.message ?? l.level}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </BeaconBriefPageShell>
  );
}
