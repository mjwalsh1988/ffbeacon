import type { Metadata } from "next";
import { LeagueOpenLink } from "@/components/league-open-link";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requireAdmin } from "@/lib/admin-auth";
import { cleanPublicName } from "@/lib/public-name";
import { createAdminClient } from "@/lib/supabase/server";
import { leaguePath } from "@/lib/league-links";
import {
  CRON_JOBS,
  describeCronSchedule,
  summarizeCronResult,
  type CronJobName,
} from "@/lib/cron-runs";
import { CronStatusBadge } from "@/components/cron-status-badge";
import { AdminHero } from "@/components/admin/admin-hero";
import { DonationHealth } from "@/components/admin/donation-health";
import { loadDonationHealth } from "@/lib/donate/receipt-alerts";
import { ImageWithFallback } from "@/components/image-with-fallback";
import { Pager } from "@/components/admin/pager";
import { formatRelative, formatEastern, formatDuration } from "@/lib/datetime";
import {
  checkDataFreshness,
  staleOnly,
  unreadOnly,
  type FreshnessResult,
} from "@/lib/data-freshness";
import type { Json } from "@/lib/database.types";
import type { User } from "@supabase/supabase-js";

export const metadata: Metadata = { title: "Overview" };

type LatestRun = {
  status: string;
  started_at: string;
  finished_at: string | null;
  duration_ms: number | null;
  result: Json | null;
  error: string | null;
};

type UserRow = {
  id: string;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
  lastSignInAt: string | null;
  createdAt: string;
};

const USERS_PAGE_SIZE = 10;
// Users are sorted newest-first in application code (the Auth admin API has
// no sort param), so every user is read, a page of this size at a time, and
// the sorted list is paginated in memory.
const USERS_FETCH_PAGE = 500;
const AVATAR_SIGNED_URL_TTL = 60 * 60; // 1 hour, display-only

export default async function AdminOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ usersPage?: string }>;
}) {
  // Independent re-check (defense in depth alongside the layout gate).
  await requireAdmin();

  const { usersPage: usersPageParam } = await searchParams;

  const admin = createAdminClient();
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const [
    players,
    leagues,
    users,
    admins,
    trends,
    snaps24h,
    latestRuns,
    recentLeagues,
    freshness,
    donations,
    waitingSubmissions,
  ] = await Promise.all([
    admin.from("players").select("id", { count: "exact", head: true }),
    admin.from("leagues").select("id", { count: "exact", head: true }),
    admin.from("user_preferences").select("user_id", { count: "exact", head: true }),
    admin
      .from("user_preferences")
      .select("user_id", { count: "exact", head: true })
      .eq("is_admin", true),
    admin.from("player_value_trends").select("player_id", { count: "exact", head: true }),
    admin
      .from("player_value_history")
      .select("id", { count: "exact", head: true })
      .gte("captured_at", since24h),
    // One latest-run lookup per job (not a single global "last 100" scan).
    // The Beacon Brief curator and worker fire every 1-5 minutes and would
    // otherwise fill the entire 100-row window on their own, starving out
    // every daily/weekly job's last-run info. idx_cron_runs_job_started
    // (job_name, started_at desc) makes each of these a cheap indexed lookup.
    Promise.all(
      CRON_JOBS.map((job) =>
        admin
          .from("cron_runs")
          .select("job_name, status, started_at, finished_at, duration_ms, result, error")
          .eq("job_name", job.name)
          .order("started_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ),
    ),
    admin
      .from("leagues")
      .select("sleeper_league_id, name, season, total_rosters, last_pulsed_at")
      .order("last_pulsed_at", { ascending: false, nullsFirst: false })
      .limit(6),
    // Freshness is checked on the TABLES, not on the jobs. A job that was never
    // scheduled leaves no failed run to notice, which is exactly how the player
    // dimension went three months without an update.
    checkDataFreshness(admin),
    loadDonationHealth(admin),
    // The new-message email is tried once or twice and can still fail, so the
    // overview counts what is waiting.
    admin
      .from("guide_question_submissions")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
  ]);

  // Latest run per job, one lookup per job name (see comment above).
  const latestByJob = new Map<string, LatestRun>();
  const unreadJobs = new Set<string>();
  latestRuns.forEach(({ data: run, error }, i) => {
    // A failed read is not a job that has never run.
    if (error) unreadJobs.add(CRON_JOBS[i].name);
    else if (run) latestByJob.set(run.job_name, run as LatestRun);
  });

  // Auth is the source of truth for the user list (email, display name,
  // last sign-in, created at). user_preferences rows are created lazily
  // (only once a user saves a preference), so not every signed-up user has
  // one. Same avatar/display-name resolution as the "Edit profile" page.
  // Every page of the Auth admin API, so the newest-first sort sees every user.
  const fetchedUsers: User[] = [];
  for (let page = 1; ; page += 1) {
    const { data: authUsersPage, error: authUsersError } = await admin.auth.admin.listUsers({
      page,
      perPage: USERS_FETCH_PAGE,
    });
    if (authUsersError) {
      throw new Error(`admin user list: page ${page} failed: ${authUsersError.message}`);
    }
    const batch = authUsersPage?.users ?? [];
    fetchedUsers.push(...batch);
    if (batch.length < USERS_FETCH_PAGE) break;
  }
  const allAuthUsers = fetchedUsers
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const usersTotalPages = Math.max(1, Math.ceil(allAuthUsers.length / USERS_PAGE_SIZE));
  const usersCurrentPage = Math.min(
    Math.max(1, Number.parseInt(usersPageParam ?? "1", 10) || 1),
    usersTotalPages,
  );
  const authUsers = allAuthUsers.slice(
    (usersCurrentPage - 1) * USERS_PAGE_SIZE,
    usersCurrentPage * USERS_PAGE_SIZE,
  );

  const userIds = authUsers.map((u) => u.id);
  const { data: prefsRows } = userIds.length
    ? await admin
        .from("user_preferences")
        .select("user_id, first_name, last_name, avatar_path")
        .in("user_id", userIds)
    : { data: [] };
  const prefsByUser = new Map((prefsRows ?? []).map((p) => [p.user_id, p]));

  const userRows: UserRow[] = await Promise.all(
    authUsers.map(async (u) => {
      const prefs = prefsByUser.get(u.id);
      const metaDisplayName =
        typeof u.user_metadata?.display_name === "string"
          ? cleanPublicName(u.user_metadata.display_name as string)
          : "";
      const fullName = cleanPublicName(
        [prefs?.first_name, prefs?.last_name].filter(Boolean).join(" "),
      );
      const displayName =
        metaDisplayName || fullName || u.email?.split("@")[0] || "Unnamed user";

      let avatarUrl: string | null = null;
      if (prefs?.avatar_path) {
        const { data } = await admin.storage
          .from("user-avatars")
          .createSignedUrl(prefs.avatar_path, AVATAR_SIGNED_URL_TTL);
        avatarUrl = data?.signedUrl ?? null;
      }

      return {
        id: u.id,
        displayName,
        email: u.email ?? null,
        avatarUrl,
        lastSignInAt: u.last_sign_in_at ?? null,
        createdAt: u.created_at,
      };
    }),
  );

  const nowMs = Date.now();

  const stats: Array<{ label: string; value: string; caption: string }> = [
    {
      label: "Players tracked",
      value: fmtCount(players.count),
      caption: "Rows in the players dimension.",
    },
    {
      label: "Leagues synced",
      value: fmtCount(leagues.count),
      caption: "League Pulse leagues stored.",
    },
    {
      label: "Registered users",
      value: fmtCount(users.count),
      caption: `${fmtCount(admins.count)} admin${admins.count === 1 ? "" : "s"}.`,
    },
    {
      label: "Trend combos",
      value: fmtCount(trends.count),
      caption: "player_value_trends rows.",
    },
    {
      label: "Snapshots (24h)",
      value: fmtCount(snaps24h.count),
      caption: "Value rows written in the last day.",
    },
  ];

  return (
    <div className="ss-stack">
      <AdminHero />
      <WaitingSubmissionsSection
        count={waitingSubmissions.error ? null : waitingSubmissions.count}
      />
      <StatsSection stats={stats} />
      <DonationHealth {...donations} />
      <DataFreshnessSection results={freshness} nowMs={nowMs} />
      <CronHealthSection latestByJob={latestByJob} unreadJobs={unreadJobs} nowMs={nowMs} />
      <RecentLeaguesSection
        leagues={recentLeagues.error ? null : (recentLeagues.data ?? [])}
        nowMs={nowMs}
      />
      <UsersSection
        users={userRows}
        nowMs={nowMs}
        totalUsers={allAuthUsers.length}
        currentPage={usersCurrentPage}
        totalPages={usersTotalPages}
      />
    </div>
  );
}

function fmtCount(n: number | null): string {
  if (n == null) return "n/a";
  return new Intl.NumberFormat("en-US").format(n);
}

/* ---------- Questions and messages ---------- */

/** `count` is null when the queue could not be read. */
function WaitingSubmissionsSection({ count }: { count: number | null }) {
  return (
    <section aria-labelledby="admin-waiting-heading">
      <SectionEyebrow>Inbox</SectionEyebrow>
      <h2
        id="admin-waiting-heading"
        className="ss-display text-[28px] sm:text-[32px] mt-2"
      >
        Questions and messages
      </h2>
      <p className="mt-4 text-sm text-ink">
        {count === null
          ? "The waiting questions and messages could not be counted."
          : count === 0
            ? "Nothing is waiting."
            : `${fmtCount(count)} waiting.`}
      </p>
      <Link
        href="/admin/signal-guide/submissions"
        className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-accent hover:text-violet-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Open questions and messages
        <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
      </Link>
    </section>
  );
}

/* ---------- Stats ---------- */

function StatsSection({
  stats,
}: {
  stats: Array<{ label: string; value: string; caption: string }>;
}) {
  return (
    <section aria-labelledby="admin-stats-heading">
      <SectionEyebrow>System</SectionEyebrow>
      <h2
        id="admin-stats-heading"
        className="ss-display text-[28px] sm:text-[32px] mt-2"
      >
        At a glance
      </h2>
      <ul
        role="list"
        className="mt-6 grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-5"
      >
        {stats.map((stat) => (
          <li
            key={stat.label}
            className="min-w-0 border-t border-line-soft pt-4"
          >
            <p
              className="break-words font-mono text-2xl font-bold tabular-nums sm:text-3xl"
            >
              {stat.value}
            </p>
            <p className="ss-label mt-1 font-semibold text-ink-subtle">
              {stat.label}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              {stat.caption}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Users ---------- */

function UsersSection({
  users,
  nowMs,
  totalUsers,
  currentPage,
  totalPages,
}: {
  users: UserRow[];
  nowMs: number;
  totalUsers: number;
  currentPage: number;
  totalPages: number;
}) {
  return (
    <section aria-labelledby="admin-users-heading">
      <SectionEyebrow>People</SectionEyebrow>
      <h2
        id="admin-users-heading"
        className="ss-display text-[28px] sm:text-[32px] mt-2"
      >
        Users
      </h2>
      <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
        {fmtCount(totalUsers)} registered account{totalUsers === 1 ? "" : "s"}, newest first.
      </p>

      {users.length === 0 ? (
        <p className="mt-6 text-sm text-ink-muted">
          No registered users yet.
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto ss-scroll">
          <table className="ss-table w-full">
            <caption className="sr-only">
              Registered users, newest first, with last sign-in and account
              creation date
            </caption>
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-ink-subtle">
                <th scope="col">
                  User
                </th>
                <th scope="col">
                  Email
                </th>
                <th scope="col">
                  Last online
                </th>
                <th scope="col">
                  Joined
                </th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="last:border-b-0">
                  <td>
                    <div className="flex items-center gap-3">
                      <ImageWithFallback src={u.avatarUrl} alt="" size={32} />
                      <span className="font-medium text-ink">{u.displayName}</span>
                    </div>
                  </td>
                  <td className="text-ink-muted">{u.email ?? "No email on file"}</td>
                  <td className="text-ink-muted">
                    {u.lastSignInAt ? (
                      <span title={formatEastern(u.lastSignInAt)}>
                        {formatRelative(u.lastSignInAt, nowMs)}
                      </span>
                    ) : (
                      "Never signed in"
                    )}
                  </td>
                  <td className="text-ink-muted">
                    <span title={formatEastern(u.createdAt)}>
                      {formatRelative(u.createdAt, nowMs)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pager
        basePath="/admin"
        paramName="usersPage"
        currentPage={currentPage}
        totalPages={totalPages}
        label="Users pages"
        hash="admin-users-heading"
      />
    </section>
  );
}

/* ---------- Data freshness ---------- */

/** How old a table is allowed to look before the label changes. */
function freshnessTone(result: FreshnessResult): { label: string; className: string } {
  if (result.readFailed) {
    return { label: "Could not be read", className: "ss-tag ss-tag-flare" };
  }
  if (result.level === "stale") {
    return {
      label: "Stale",
      className: "ss-tag ss-tag-flare",
    };
  }
  if (result.level === "unknown") {
    return { label: "No rows", className: "ss-tag" };
  }
  if (result.idleReason) {
    return {
      // Before kickoff and after the season both idle; the sentence below says which.
      label: result.outOfSeason ? "Off season" : "Idle",
      className: "ss-tag",
    };
  }
  return {
    label: "Current",
    className: "ss-tag",
  };
}

/**
 * Whether the data is still moving, table by table.
 *
 * Deliberately separate from the cron panel below it. That one reports whether
 * jobs ran; this one reports whether the tables changed, and the two disagree
 * in both of the ways that actually bite. A table nothing is scheduled to write
 * shows up here with no corresponding job to look guilty, and a job that runs
 * green every night while its table sits still shows up here too.
 */
function DataFreshnessSection({
  results,
  nowMs,
}: {
  results: FreshnessResult[];
  nowMs: number;
}) {
  const stale = staleOnly(results);
  const unread = unreadOnly(results);
  const empty = results.filter((r) => r.level === "unknown" && !r.readFailed);
  const names = (list: FreshnessResult[]) => list.map((r) => r.label).join(", ");
  const tables = (n: number) => `${n} table${n === 1 ? "" : "s"}`;
  const problems = [
    stale.length > 0 &&
      `${tables(stale.length)} ${
        stale.length === 1 ? "has not been written within its limit" : "have not been written within their limits"
      }: ${names(stale)}. The site is still serving those rows as if they were current.`,
    unread.length > 0 && `${tables(unread.length)} could not be checked: ${names(unread)}.`,
    empty.length > 0 &&
      `${tables(empty.length)} ${empty.length === 1 ? "has" : "have"} no rows to check: ${names(empty)}.`,
  ].filter((line): line is string => Boolean(line));
  const alarm = stale.length > 0 || unread.length > 0;
  return (
    <section aria-labelledby="admin-freshness-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <SectionEyebrow>Health</SectionEyebrow>
          <h2
            id="admin-freshness-heading"
            className="ss-display text-[28px] sm:text-[32px] mt-2"
          >
            Data freshness
          </h2>
        </div>
      </div>

      <p
        className={`mt-6 text-sm ${
          alarm
            ? "border-l-2 border-flare-ink pl-4 font-semibold text-signal-danger"
            : "text-ink"
        }`}
        role={alarm ? "alert" : undefined}
      >
        {problems.length > 0
          ? problems.join(" ")
          : results.some((r) => r.idleReason)
            ? "Every watched table is within its limit or has nothing to write right now."
            : "Every watched table was written within its limit."}
      </p>

      <ul role="list" className="mt-6">
        {results.map((result) => {
          const tone = freshnessTone(result);
          return (
            <li key={result.label} className="border-b border-line-soft py-4 last:border-b-0">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{result.label}</p>
                  <p className="mt-1 break-words font-mono text-xs text-ink-subtle">{result.table}</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 ${tone.className}`}
                  aria-label={`${result.label}: ${tone.label}`}
                >
                  <span aria-hidden="true" className="h-1.5 w-1.5 bg-current" />
                  {tone.label}
                </span>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
                <Field label="Newest row">
                  {result.newestAt ? (
                    <span title={formatEastern(result.newestAt)}>
                      {formatRelative(result.newestAt, nowMs)}
                    </span>
                  ) : (
                    <span className="text-ink-muted">
                      {result.readFailed ? "Could not be read" : "None"}
                    </span>
                  )}
                </Field>
                <Field label="Written">
                  {result.newestAt
                    ? formatEastern(result.newestAt)
                    : result.readFailed
                      ? "Could not be read"
                      : "n/a"}
                </Field>
                <Field label="Alerts after">{result.maxAgeHours} hours</Field>
              </dl>

              {result.level === "stale" ? (
                <p className="mt-3 text-sm leading-relaxed text-signal-danger">{result.matters}</p>
              ) : result.idleReason ? (
                <p className="mt-3 text-sm leading-relaxed text-ink-muted">{result.idleReason}</p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ---------- Cron health ---------- */

function CronHealthSection({
  latestByJob,
  unreadJobs,
  nowMs,
}: {
  latestByJob: Map<string, LatestRun>;
  unreadJobs: Set<string>;
  nowMs: number;
}) {
  return (
    <section aria-labelledby="admin-cron-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <SectionEyebrow>Health</SectionEyebrow>
          <h2
            id="admin-cron-heading"
            className="ss-display text-[28px] sm:text-[32px] mt-2"
          >
            Nightly crons
          </h2>
        </div>
        <Link
          href="/admin/crons"
          className="inline-flex items-center gap-1 text-sm font-semibold text-accent hover:text-violet-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          View all logs
          <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
        </Link>
      </div>

      <ul role="list" className="mt-6">
        {CRON_JOBS.map((job) => {
          const run = latestByJob.get(job.name);
          return (
            <CronHealthRow
              key={job.name}
              name={job.name}
              label={job.label}
              schedule={describeCronSchedule(job.schedule, nowMs)}
              run={run}
              unread={unreadJobs.has(job.name)}
              nowMs={nowMs}
            />
          );
        })}
      </ul>
    </section>
  );
}

function CronHealthRow({
  label,
  schedule,
  run,
  unread,
  nowMs,
}: {
  name: CronJobName;
  label: string;
  schedule: string;
  run: LatestRun | undefined;
  /** The job log read failed, so whether it ran is not known. */
  unread: boolean;
  nowMs: number;
}) {
  const summary = run ? summarizeCronResult(run.result) : [];
  return (
    <li className="border-b border-line-soft py-4 last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="font-semibold text-ink">{label}</p>
          <p className="mt-1 text-xs text-ink-subtle">{schedule}</p>
        </div>
        <CronStatusBadge status={unread ? "unread" : (run?.status ?? "none")} />
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <Field label="Last run">
          {run ? (
            <span title={formatEastern(run.started_at)}>
              {formatRelative(run.started_at, nowMs)}
            </span>
          ) : unread ? (
            "Could not be read"
          ) : (
            "No runs yet"
          )}
        </Field>
        <Field label="Duration">{formatDuration(run?.duration_ms)}</Field>
        {summary.slice(0, 2).map((s) => (
          <Field key={s.label} label={s.label}>
            {s.value}
          </Field>
        ))}
      </dl>

      {run?.error && (
        <p className="mt-3 break-words border-l-2 border-flare-ink pl-4 text-xs text-signal-danger">
          {run.error}
        </p>
      )}
    </li>
  );
}

/* ---------- Recent leagues ---------- */

function RecentLeaguesSection({
  leagues,
  nowMs,
}: {
  /** Null when the list could not be read. */
  leagues: Array<{
    sleeper_league_id: string;
    name: string | null;
    season: number | null;
    total_rosters: number | null;
    last_pulsed_at: string | null;
  }> | null;
  nowMs: number;
}) {
  return (
    <section aria-labelledby="admin-activity-heading">
      <SectionEyebrow>Activity</SectionEyebrow>
      <h2
        id="admin-activity-heading"
        className="ss-display text-[28px] sm:text-[32px] mt-2"
      >
        Recently pulsed leagues
      </h2>

      {leagues === null ? (
        <p role="alert" className="mt-6 text-sm text-signal-danger">
          The league list could not be read.
        </p>
      ) : leagues.length === 0 ? (
        <p className="mt-6 text-sm text-ink-muted">
          No leagues have been pulsed yet.
        </p>
      ) : (
        <ul role="list" className="mt-6">
          {leagues.map((lg) => (
            <li
              key={lg.sleeper_league_id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line-soft py-4 last:border-b-0"
            >
              <div className="min-w-0">
                <LeagueOpenLink
                  href={leaguePath(lg.sleeper_league_id)}
                  className="font-semibold text-ink hover:text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  {lg.name ?? "Unnamed league"}
                </LeagueOpenLink>
                <p className="mt-1 text-xs text-ink-subtle">
                  {lg.season ?? "Unknown"} season
                  {lg.total_rosters ? `, ${lg.total_rosters} teams` : ""}
                </p>
              </div>
              <p className="text-xs text-ink-muted" title={formatEastern(lg.last_pulsed_at)}>
                {lg.last_pulsed_at
                  ? `Pulsed ${formatRelative(lg.last_pulsed_at, nowMs)}`
                  : "Never pulsed"}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ---------- Shared ---------- */

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="ss-label font-semibold text-ink-subtle">
        {label}
      </dt>
      <dd className="mt-1 text-ink">{children}</dd>
    </div>
  );
}

function SectionEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="ss-kicker">
      {children}
    </p>
  );
}
