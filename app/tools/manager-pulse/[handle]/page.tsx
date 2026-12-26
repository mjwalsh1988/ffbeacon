import { suspendedPage } from "@/lib/account-tracking/reader-access";
import type { Metadata } from "next";
import { Suspense } from "react";
// Aliased: this route already exports its own `dynamic` (Next's route-segment
// config below, `export const dynamic = "force-dynamic"`), and the two names
// would collide.
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, Clock, SearchX, Users } from "lucide-react";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { isValidSleeperHandle } from "@/lib/manager-pulse/discover";
import type {
  LeagueLens,
  ManagerReport,
  ManagerReportStaleReason,
} from "@/lib/manager-pulse/types";
import { describeReportCoverage } from "@/lib/manager-pulse/coverage";
import { formatEastern } from "@/lib/datetime";
import { SITE } from "@/lib/site";
import { ManagerShell, LensSwitch, defaultLens } from "@/components/manager-shell";
import { ManagerSearchForm } from "../manager-search-form";
import { ManagerReportSkeleton } from "./report-skeleton";

// lib/manager-pulse/service.ts (Wave 3, B2) landed while this page was being
// written. THE PUBLIC DOOR per docs/manager-pulse/manager-pulse-plan.md 3.1:
// getManagerFootprint(admin, userId, request) never throws. `userId` is the
// SIGNED-IN READER (what the cooldown meters), never the report's subject.
import { getManagerFootprint } from "@/lib/manager-pulse/service";

// The polling constants (MPS-T044) for the "building" branch's live report,
// read once here rather than left to the hook's own defaults, so an admin
// tuning `manager_pulse_settings.sync` changes this page's poll cadence
// without a deploy.
import { loadManagerPulseSettings } from "@/lib/manager-pulse/settings";

// The whole "building" experience (capture progress, the coverage banner, and
// the live report itself once the drainer has written one) lives in its own
// client component (MPS-T043) because it has to poll and hold state; see that
// file's own header for why the section tree is composed there again rather
// than imported from here.
//
// A STATIC IMPORT, deliberately. Making this dynamic was tried and measured:
// it moved the route from 24 kB to 24.6 kB, because next/dynamic on a client
// boundary from a server component still pulls that boundary into the initial
// payload. The split that actually pays lives one level down, inside
// live-manager-report.tsx, which lazily loads the masthead / rail / section
// tree (components/manager-pulse/live-report-body.tsx) only once a live report
// exists to render. That is where the weight was.
import { LiveManagerReport } from "@/components/manager-pulse/live-manager-report";
// The eight report sections (Wave 4, C2 covers 6.1-6.4, C3 covers 6.5-6.8),
// matching their actual prop shapes: each takes the specific ManagerReport
// slice it renders (not the whole report), and only the ones built on
// PoolableStat / PerTypeStat data (Results, Drafting, Trading, Roster moves)
// take `lens` - Identity, Affinity and How to deal read plain arrays/counts
// and filter nothing themselves. EVERY SECTION RENDERS ITS OWN
// <section id="..."> VIA components/manager-pulse/section-frame.tsx, id set to
// the literal ManagerSection string with one exception (rosterOps ->
// "roster-ops"), which is why nav-items.ts's managerSectionElementId is a
// lookup against the real ids rather than a blind pass-through.
import { ManagerMasthead } from "@/components/manager-pulse/manager-masthead";
import { UnfinishedRefreshNote } from "@/components/manager-pulse/unfinished-refresh-note";
import { ReportColumns } from "@/components/manager-pulse/report-columns";
import { ReportRail } from "@/components/manager-pulse/report-rail";
import { ResultsSection } from "@/components/manager-pulse/results-section";
import { DraftingSection } from "@/components/manager-pulse/drafting-section";
import { AffinitySection } from "@/components/manager-pulse/affinity-section";
import { loadDecisionValuesNames, type DecisionValuesNames } from "@/lib/decision-values-names";
import { TradingSection } from "@/components/manager-pulse/trading-section";
import { RosterOpsSection } from "@/components/manager-pulse/roster-ops-section";
import { NarrativeSection } from "@/components/manager-pulse/narrative-section";
import { LeaguesSection } from "@/components/manager-pulse/leagues-section";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** What follows "Showing the report generated ..." when an expired one is shown. */
const STALE_NOTES: Record<ManagerReportStaleReason, string> = {
  budget: "A fresh capture will be possible once your hourly budget refills.",
  lookup_limit:
    "You have reached the lookup limit for now, so we did not check for a newer one.",
  unavailable: "We could not check for a newer one this time. Try again in a few minutes.",
  build_failed: "The last try at a newer one did not finish. Try again in about 10 minutes.",
};

/**
 * These pages describe a named real person, assembled from their public
 * Sleeper history. They must never be indexed (docs/manager-pulse/manager-pulse-plan.md
 * 7.1), regardless of whether the lookup below succeeds.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>;
}): Promise<Metadata> {
  const { handle: rawHandle } = await params;
  const handle = rawHandle.trim().toLowerCase();
  if (!isValidSleeperHandle(handle)) {
    return { title: "Manager Pulse", robots: { index: false, follow: false } };
  }
  // Sleeper handles run up to 32 characters (HANDLE_PATTERN in
  // lib/manager-pulse/handle.ts), and this template stays at or under 150
  // characters at that length, so no separate truncation is needed.
  const description = `${handle}'s Sleeper scouting report: draft tendencies, trade patterns, and roster moves across every league they've played.`;
  // The card names the handle only when a stored report backs it
  // (app/api/og/manager-pulse/[handle]/route.tsx).
  const image = `${SITE.url}/api/og/manager-pulse/${handle}`;
  const title = `Manager Pulse: ${handle}`;
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: {
      title,
      description,
      url: `${SITE.url}/tools/manager-pulse/${handle}`,
      siteName: SITE.name,
      type: "profile",
      images: [{ url: image, width: 1200, height: 630, alt: `${title}, on FF Beacon` }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function ManagerPulseReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ lens?: string }>;
}) {
  const { handle: rawHandle } = await params;
  const { lens: lensParam } = await searchParams;
  const handle = rawHandle.trim().toLowerCase();

  // SIGNED IN ONLY, gated server-side, independently of the entry page's own
  // gate (docs/manager-pulse/manager-pulse-plan.md 7.2: a client prop is never a security
  // boundary). Cheap: one auth read, no Sleeper call and no compute, so it
  // stays on the page's own await rather than inside the boundary below.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/tools/manager-pulse/${handle}`)}`);
  }

  const blocked = await suspendedPage();
  if (blocked) {
    return (
      <main id="main">
        <div className="ss-page ss-page-y">{blocked}</div>
      </main>
    );
  }

  // Also cheap and synchronous: a regex test against the URL segment, no
  // network or database round trip.
  if (!isValidSleeperHandle(handle)) {
    return <InvalidHandleState handle={rawHandle} />;
  }

  // EVERYTHING THAT CAN COST A SLEEPER ROUND TRIP OR A COMPUTE LIVES INSIDE
  // THIS ONE BOUNDARY (docs/manager-pulse/manager-pulse-plan.md 7.4, finding 1). The page
  // itself never awaits `getManagerFootprint`: on a cold lookup that call can
  // carry several Sleeper requests, and blocking the whole page on it left
  // eight `<Suspense>` boundaries below with nothing left to suspend on,
  // since they all read slices of the one already-resolved report. One real
  // boundary, one real fallback, following the same cheap/expensive split
  // `app/leagues/[league_id]/page.tsx` uses for `pulseLeagueCore` versus its
  // derived work.
  return (
    <Suspense fallback={<ManagerReportSkeleton />}>
      <ManagerReportBoundary handle={handle} userId={user.id} lensParam={lensParam} />
    </Suspense>
  );
}

/**
 * The one async child the page's `<Suspense>` boundary wraps. Owns the whole
 * `getManagerFootprint` call and every status it can return; nothing above it
 * in the tree touches the report.
 */
async function ManagerReportBoundary({
  handle,
  userId,
  lensParam,
}: {
  handle: string;
  userId: string;
  lensParam: string | undefined;
}) {
  const adminClient = createAdminClient();
  // One read of one small indexed row, handed to the service so it does not
  // repeat it. The building branch below needs the panel's poll interval out
  // of the same row, so reading it here costs nothing over reading it there:
  // the service was going to make this query on every path anyway.
  const settings = await loadManagerPulseSettings(adminClient);
  const result = await getManagerFootprint(adminClient, userId, { handle }, settings);

  if (result.status === "not_found") {
    return <NotFoundState handle={result.handle} />;
  }
  if (result.status === "throttled") {
    return (
      <ThrottledState
        retryAfterSeconds={result.retryAfterSeconds}
        budgetUsed={result.budgetUsed}
        budgetTotal={result.budgetTotal}
      />
    );
  }
  if (result.status === "empty") {
    return <EmptyState handle={handle} reason={result.reason} />;
  }
  if (result.status === "error") {
    return <ErrorState handle={handle} retryAt={result.retryAt} />;
  }

  const decisionNames = await loadDecisionValuesNames();

  if (result.status === "building") {
    const requestedLens = isLens(lensParam) ? lensParam : "all";
    const pollingFromSettings = {
      pollIntervalMs: settings.sync.pollIntervalMs,
      failureBackoffMs: settings.sync.pollFailureBackoffMs,
    };
    return (
      <ManagerShell handle={handle}>
        <LiveManagerReport
          handle={handle}
          initialProgress={result.progress}
          polling={pollingFromSettings}
          lens={requestedLens}
          decisionNames={decisionNames}
        />
      </ManagerShell>
    );
  }

  // result.status === "ready"
  const report = result.report;
  const requestedLens = isLens(lensParam) ? lensParam : defaultLens(report.counts);
  // Said above the fold, in words, whenever the run missed anything. The rail
  // lists the same gaps further down; this is the line nobody has to scroll to.
  const coverage = describeReportCoverage(report.limits, report.counts.leagueSeasons);
  const staleNote = report.refreshFailedAt ? (
    <UnfinishedRefreshNote generatedAt={result.generatedAt} />
  ) : result.stale ? (
    <p role="status" className="text-xs text-ink-subtle">
      {`Showing the report generated ${formatEastern(result.generatedAt)}. ${STALE_NOTES[result.staleReason ?? "unavailable"]}`}
    </p>
  ) : null;
  const coverageNote = coverage.sentence ? (
    <p className="text-sm text-ink">
      <span className="font-semibold">Partial report. </span>
      {coverage.sentence}
    </p>
  ) : null;

  return (
    <ManagerShell handle={handle}>
      <div className="space-y-6">
        {/* The masthead spans both columns: it is the report's own header, and
            the lens control inside it filters the rail as well as the
            sections, so neither belongs beside the other. */}
        <ManagerMasthead
          identity={report.identity}
          window={report.window}
          controls={
            <Suspense
              fallback={<div className="h-11 w-64 bg-wash" aria-hidden="true" />}
            >
              <LensSwitch
                lens={requestedLens}
                counts={{
                  leagueSeasons: report.counts.leagueSeasons,
                  dynasty: report.counts.dynasty,
                  redraft: report.counts.redraft,
                }}
              />
            </Suspense>
          }
          note={
            staleNote || coverageNote ? (
              <div className="space-y-2">
                {coverageNote}
                {staleNote}
              </div>
            ) : null
          }
        />

        <ReportColumns
          railLabel="Report summary and coverage"
          rail={
            <ReportRail
              report={report}
              lens={requestedLens}
              generatedAt={result.generatedAt}
            />
          }
        >
          <ReportSections report={report} lens={requestedLens} decisionNames={decisionNames} />
        </ReportColumns>
      </div>
    </ManagerShell>
  );
}

function isLens(value: string | undefined): value is LeagueLens {
  return value === "all" || value === "dynasty" || value === "redraft";
}

/* ---------- Ready: the full report, one boundary per section ---------- */

/**
 * Every section renders its own `<section id="...">` (see the import comment
 * above). No per-section `<Suspense>` here: `report` is the one already-
 * resolved document `ManagerReportBoundary` awaited, so every section below
 * receives plain, already-present props and none of them can suspend on its
 * own. Wrapping each in its own boundary was decoration (finding 1) - the
 * real boundary is the one around `ManagerReportBoundary` itself, since the
 * service returns one atomic report rather than eight independent streams.
 */
function ReportSections({
  report,
  lens,
  decisionNames,
}: {
  report: ManagerReport;
  lens: LeagueLens;
  decisionNames: DecisionValuesNames;
}) {
  const counts = { leagueSeasons: report.counts.leagueSeasons, dynasty: report.counts.dynasty, redraft: report.counts.redraft };
  return (
    <div className="space-y-6">
      {/* HOW TO DEAL LEADS. See the note on MANAGER_NAV_ITEMS: it is the
          conclusion the rest of the report is the evidence for, and it sat
          seventh. */}
      <NarrativeSection narrative={report.narrative} />
      <ResultsSection results={report.results} lens={lens} />
      <DraftingSection drafting={report.drafting} lens={lens} />
      <AffinitySection affinity={report.affinity} />
      <TradingSection
        trading={report.trading}
        counts={counts}
        lens={lens}
        tradesFailed={report.limits.leagueSeasonsTradesFailed}
        decisionNames={decisionNames}
      />
      <RosterOpsSection rosterOps={report.rosterOps} totalLeagueSeasons={counts} lens={lens} />
      <LeaguesSection
        leagues={report.leagues}
        totalLeagueSeasons={report.counts.leagueSeasons}
      />
    </div>
  );
}

/* ---------- Not found ---------- */

function NotFoundState({ handle }: { handle: string }) {
  return (
    <StatePage
      icon={SearchX}
      eyebrow="Manager Pulse"
      title={`We couldn't find "${handle}" on Sleeper.`}
      body="Check the spelling, or try again. Sleeper handles are case-insensitive, so capitalization never matters here."
    >
      <div className="mx-auto mt-6 max-w-md text-left">
        <ManagerSearchForm defaultHandle={handle} />
      </div>
    </StatePage>
  );
}

/* ---------- Throttled ---------- */

function ThrottledState({
  retryAfterSeconds,
  budgetUsed,
  budgetTotal,
}: {
  retryAfterSeconds: number;
  /** The league-season budget this hour, when the caller has it (MPS-T028, MPS-T045). */
  budgetUsed?: number;
  budgetTotal?: number;
}) {
  const retryAt = new Date(Date.now() + retryAfterSeconds * 1000).toISOString();
  const body =
    budgetUsed !== undefined && budgetTotal !== undefined
      ? `You have queued ${budgetUsed} of ${budgetTotal} league-seasons this hour. You can queue more after ${formatEastern(retryAt)}. Reports you have already generated stay available, and a manager someone else is already capturing costs you nothing.`
      : `You can look up another manager after ${formatEastern(retryAt)}. Reports you have already generated stay available in the meantime.`;
  return (
    <StatePage
      icon={Clock}
      eyebrow="Manager Pulse"
      title="One lookup at a time."
      body={body}
    >
      <Link
        href="/tools/manager-pulse"
        className="mt-6 inline-flex min-h-11 items-center gap-1.5 border border-line bg-ground px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Back to Manager Pulse
      </Link>
    </StatePage>
  );
}

/* ---------- Empty ---------- */

function EmptyState({ handle, reason }: { handle: string; reason: "no_leagues" | "window_empty" }) {
  const body =
    reason === "no_leagues"
      ? `We found "${handle}" on Sleeper, but no leagues at all, current or past.`
      : `We found "${handle}" on Sleeper, but no leagues in the seasons this report covers.`;
  return (
    <StatePage icon={Users} eyebrow="Manager Pulse" title="Nothing to report yet." body={body}>
      <Link
        href="/tools/manager-pulse"
        className="mt-6 inline-flex min-h-11 items-center gap-1.5 border border-line bg-ground px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Look up someone else
      </Link>
    </StatePage>
  );
}

/* ---------- Error ---------- */

function ErrorState({ handle, retryAt }: { handle: string; retryAt?: string }) {
  return (
    <StatePage
      icon={AlertTriangle}
      eyebrow="Manager Pulse"
      title="We couldn't build this report."
      body={
        retryAt
          ? `The report could not be built. You can try again after ${formatEastern(retryAt)}.`
          : "Something went wrong while reading Sleeper. Try again, or head back to search."
      }
      isError
    >
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {!retryAt && (
          <Link
            href={`/tools/manager-pulse/${encodeURIComponent(handle)}`}
            className="inline-flex min-h-11 items-center gap-1.5 bg-violet px-5 py-2.5 text-sm font-semibold text-on-violet transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Retry
          </Link>
        )}
        <Link
          href="/tools/manager-pulse"
          className="inline-flex min-h-11 items-center gap-1.5 border-t border-line px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Back to Manager Pulse
        </Link>
      </div>
    </StatePage>
  );
}

/* ---------- Invalid handle segment ---------- */

function InvalidHandleState({ handle }: { handle: string }) {
  return (
    <StatePage
      icon={SearchX}
      eyebrow="Manager Pulse"
      title="That's not a Sleeper handle."
      body={`"${handle}" doesn't match Sleeper's handle grammar: letters, numbers, and underscores only.`}
    >
      <div className="mx-auto mt-6 max-w-md text-left">
        <ManagerSearchForm />
      </div>
    </StatePage>
  );
}

/* ---------- Shared state-page shell ---------- */

function StatePage({
  icon: Icon,
  eyebrow,
  title,
  body,
  isError = false,
  children,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>;
  eyebrow: string;
  title: string;
  body: string;
  /** Only ErrorState passes this. Throttled and Empty are not errors, so the
   *  container never carries role="alert"; when a state genuinely is one, the
   *  role sits on the short body paragraph alone. */
  isError?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <main id="main">
      <div className="ss-page ss-page-y flex min-h-[60vh] flex-col justify-center">
        <div className="w-full max-w-2xl py-12">
          <span
            aria-hidden="true"
            className="flex h-12 w-12 items-center justify-center border border-line bg-ground text-ink"
          >
            <Icon className="h-6 w-6" />
          </span>
          <p className="mt-4 text-sm font-medium uppercase tracking-wider text-accent">
            {eyebrow}
          </p>
          <h1 className="ss-display mt-2 text-[clamp(32px,5vw,52px)] text-ink">
            {title}
          </h1>
          <p
            role={isError ? "alert" : undefined}
            className="mt-4 max-w-md text-sm text-ink-muted"
          >
            {body}
          </p>
          {children}
        </div>
      </div>
    </main>
  );
}
