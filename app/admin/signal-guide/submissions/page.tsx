import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { guidePageTitle } from "@/lib/guide/registry";
import { toFormKind } from "@/lib/guide/form-kind";
import {
  GuideSubmissionsManager,
  type SubmissionRow,
} from "@/components/admin/guide-submissions-manager";
import { SITE_TIME_ZONE } from "@/lib/datetime";

export const metadata: Metadata = { title: "Questions and Messages | Signal Guide" };
export const dynamic = "force-dynamic";

const LINK_CLASS =
  "inline-flex min-h-[44px] items-center text-sm font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * Admin queue of guide questions and contact messages, read with the service-role
 * client (the table is service-role-only). Two views: waiting, and handled
 * (published, denied or marked as handled), so an old one can be found and
 * deleted when its sender asks. The search runs in the browser, so a typed
 * email address never goes into the page address or a request log.
 */
export default async function AdminSignalGuideSubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  await requireAdmin("/admin/signal-guide/submissions");

  const view = (await searchParams).view === "handled" ? "handled" : "waiting";

  const admin = createAdminClient();
  // Every row of the view is read, so the search can reach all of them.
  const rows = await fetchAllRows("guide submissions", (from, to) => {
    const base = admin
      .from("guide_question_submissions")
      .select("*");
    const filtered =
      view === "waiting" ? base.eq("status", "pending") : base.neq("status", "pending");
    return filtered
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to);
  }).catch((err: unknown) => {
    console.error("[signal-guide] could not load submissions", err);
    return null;
  });

  const dateFmt = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: SITE_TIME_ZONE,
    timeZoneName: "short",
  });

  const submissions: SubmissionRow[] = (rows ?? []).map((r) => {
    // kind is from migration 0425; the generated types do not have it yet.
    const kind = toFormKind((r as { kind?: unknown }).kind);
    const isMessage = kind !== "question";
    const closedAt = dateFmt.format(new Date(r.resolved_at ?? r.updated_at));
    let handledLabel: string | null = null;
    if (r.status === "accepted") {
      // No linked entry: publishing stopped half way, or the answer was deleted.
      handledLabel = r.resolved_entry_id
        ? `Published ${closedAt}`
        : `Accepted ${closedAt}, no linked answer. Check the guide on that page. If the answer is not there, add it and write to them.`;
    } else if (r.status !== "pending") {
      handledLabel = `${isMessage ? "Handled" : "Denied"} ${closedAt}`;
    }
    return {
      id: r.id,
      name: r.name,
      email: r.email,
      question: r.question,
      page_key: r.page_key,
      pageTitle: guidePageTitle(r.page_key),
      createdAtLabel: dateFmt.format(new Date(r.created_at)),
      isMessage,
      formUnknown: kind === null,
      handledLabel,
    };
  });

  return (
    <div>
      <Link
        href="/admin/signal-guide"
        className="inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        Back to Signal Guide
      </Link>

      <h1 className="ss-display text-[clamp(40px,5vw,64px)] mt-4">
        Questions and messages
      </h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
        Guide questions can be published as an answer. Contact messages are private:
        reply by email, then mark them as handled. A published or denied question and a
        handled contact message are deleted 12 months later. A published answer stays
        in the guide.
      </p>

      <nav aria-label="Waiting or handled" className="mt-4 flex flex-wrap gap-x-6">
        <Link
          href="/admin/signal-guide/submissions"
          aria-current={view === "waiting" ? "page" : undefined}
          className={LINK_CLASS}
        >
          Waiting
        </Link>
        <Link
          href="/admin/signal-guide/submissions?view=handled"
          aria-current={view === "handled" ? "page" : undefined}
          className={LINK_CLASS}
        >
          Handled
        </Link>
      </nav>

      <div className="mt-8">
        {rows === null ? (
          <p role="alert" className="border-t border-flare-ink pt-3 text-sm text-ink">
            The messages could not be loaded. Reload to try again.
          </p>
        ) : (
          <GuideSubmissionsManager
            key={view}
            view={view}
            initial={submissions}
            emptyText={
              view === "waiting"
                ? "Nothing is waiting. New questions and messages appear here."
                : "Nothing has been handled yet."
            }
          />
        )}
      </div>
    </div>
  );
}
