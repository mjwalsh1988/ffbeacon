import type { Metadata } from "next";
import Link from "next/link";
import { Pager } from "@/components/admin/pager";
import { requireAdmin } from "@/lib/admin-auth";
import { formatEastern } from "@/lib/datetime";
import { listReports, type ReportPage, type ReportView } from "@/lib/mock-draft/server/moderation";
import { createAdminClient } from "@/lib/supabase/server";
import { ReportsTable } from "./reports-table";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Chat Reports" };

const PAGE = "/admin/mock-draft/reports";

const VIEWS: { id: ReportView; label: string; href: string }[] = [
  { id: "waiting", label: "Waiting", href: PAGE },
  { id: "handled", label: "Handled", href: `${PAGE}?view=handled` },
];

export default async function ChatReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[]; page?: string | string[] }>;
}) {
  await requireAdmin(PAGE);
  const sp = await searchParams;
  const view: ReportView = sp.view === "handled" ? "handled" : "waiting";
  let result: ReportPage | null = null;
  try {
    result = await listReports(createAdminClient(), view, Number(typeof sp.page === "string" ? sp.page : "1"));
  } catch (error) {
    console.error("[admin/mock-draft/reports] read failed", error);
  }
  const heading = view === "waiting" ? "Reports waiting" : "Handled reports";

  return (
    <div>
      <h1
        id="chat-reports-heading"
        tabIndex={-1}
        className="ss-display text-[clamp(40px,5vw,64px)]"
      >
        Chat Reports
      </h1>
      <p className="mt-4 max-w-2xl text-sm text-ink-muted">
        Messages that members reported in mock draft rooms. Removing one takes it out of the room for
        everyone. Suspending an account also stops it using mock drafts and league pages.
      </p>
      <p className="mt-2 text-sm">
        <Link href="/admin/mock-draft" className="inline-flex min-h-11 items-center underline underline-offset-4">
          Mock draft settings
        </Link>
      </p>

      <nav aria-label="Report views" className="mt-3">
        <ul role="list" className="flex flex-wrap gap-2">
          {VIEWS.map((v) => (
            <li key={v.id}>
              <Link href={v.href} aria-current={v.id === view ? "page" : undefined} className="ss-seg">
                {v.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <h2 className="ss-display mt-6 text-[28px] sm:text-[32px]">{heading}</h2>
      {result === null ? (
        <p role="alert" className="mt-4 text-sm text-signal-danger">
          The reports could not be read. Reload the page to try again.
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-ink-muted">
            {result.total === 1 ? "1 report" : `${result.total} reports`}, newest first.
          </p>
          <ReportsTable
            key={view}
            view={view}
            caption={`${heading}, newest first, page ${result.page} of ${result.totalPages}.`}
            reports={result.reports.map((report) => ({
              ...report,
              timeLabel: formatEastern(report.reportedAt),
              sentLabel: formatEastern(report.sentAt),
              handledLabel: report.resolvedAt ? formatEastern(report.resolvedAt) : null,
            }))}
          />
          <Pager
            basePath={PAGE}
            paramName="page"
            currentPage={result.page}
            totalPages={result.totalPages}
            label="Report pages"
            extraParams={view === "handled" ? { view } : undefined}
          />
        </>
      )}
    </div>
  );
}
