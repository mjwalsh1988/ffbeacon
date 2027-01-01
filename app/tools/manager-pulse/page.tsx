import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { LeagueBar } from "@/components/cockpit/league-bar";
import { Gauge, LogIn, UserPlus } from "lucide-react";
import { pageShareMetadata } from "@/lib/page-og";
import { serializeJsonLd, webApplicationJsonLd } from "@/lib/json-ld";
import { createClient } from "@/lib/supabase/server";
import { loadSavedSleeperHandle } from "@/lib/sleeper-handle/resolve";
import { AccountUnreadNote } from "@/components/sleeper-handle/account-unread-note";
import { SleeperIdentityCard } from "@/components/sleeper-handle/identity-card";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { MockDraftBar } from "@/components/mock-draft/mock-draft-bar";
import { listRecentLookups } from "@/lib/manager-pulse/service";
import { RecentLookups } from "@/components/manager-pulse/recent-lookups";
import { WhatYouGet } from "@/components/manager-pulse/what-you-get";
import { ManagerSearchForm } from "./manager-search-form";
import { WrittenSections } from "./written-sections";
// components/manager-pulse/sample-report.tsx (Wave 4, C4): the guest sample,
// the same report components at full fidelity, fenced with the Sample badge
// and caption rules from docs/manager-pulse/manager-pulse-plan.md 7.3. Takes no props.
import { SampleManagerReport } from "@/components/manager-pulse/sample-report";

const META_TITLE = "Manager Pulse: Know Who You're Trading With";
const META_DESCRIPTION =
  "Type a Sleeper handle and see how a manager actually plays: what they win, how they draft, who they keep buying, and what they overpay for.";

export const metadata: Metadata = {
  alternates: { canonical: "/tools/manager-pulse" },
  title: META_TITLE,
  description: META_DESCRIPTION,
  ...pageShareMetadata({
    key: "manager-pulse",
    title: META_TITLE,
    description: META_DESCRIPTION,
    path: "/tools/manager-pulse",
  }),
};

export const dynamic = "force-dynamic";

export default async function ManagerPulsePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // The reader's own saved Sleeper identity, through the one resolver.
  //
  // It is NOT used to prefill the search box. This tool exists to look up OTHER
  // managers, and a field that opens holding the reader's own handle turns the
  // most common action (type a rival's handle) into "clear this, then type".
  // It buys the card above the form instead, whose one button is the reader's
  // own report (D9).
  let accountUnread = false;
  let saved: Awaited<ReturnType<typeof loadSavedSleeperHandle>> = null;
  // The reader's own recent lookups, so the entry page is a way back into a
  // report as well as a way into a new one. Every one of these is warm in the
  // report cache, so following one costs no Sleeper traffic. Owner-scoped by
  // RLS AND filtered on the user id, and it never throws.
  let recent: Awaited<ReturnType<typeof listRecentLookups>> = [];
  if (user) {
    const [handle, lookups] = await Promise.all([
      loadSavedSleeperHandle(supabase, { onReadFailed: () => void (accountUnread = true) }),
      listRecentLookups(supabase, user.id),
    ]);
    saved = handle;
    recent = lookups;
  }

  const webApplicationLd = webApplicationJsonLd({
    name: META_TITLE,
    description: META_DESCRIPTION,
    url: "/tools/manager-pulse",
    category: "SportsApplication",
  });

  // SIGNED IN: the form and the reader's history in the main column, what the
  // report contains in the rail. The page used to be one input field alone in
  // the middle of an empty screen, which told a reader nothing about what
  // typing a stranger's handle into it would produce.
  if (user) {
    return (
      <main id="main">
        <script
          type="application/ld+json"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(webApplicationLd) }}
        />
        <PageBody>
          <PageMasthead
            eyebrow="Tools"
            title="Manager Pulse"
            description="Type a Sleeper handle and see how a manager actually plays: what they win, how they draft, and what they overpay for."
          />
          {/* The league bar (CK-T143), on the signed-in branch only. Nothing
              at all for a member with no current league or with the member
              home switch off. */}
          <Suspense fallback={null}>
            <LeagueBar />
          </Suspense>
          <div className="mt-8 max-w-3xl">
          <section aria-label="Look up a manager">
            <ManagerSearchForm />
          </section>
          {saved && (
            <SleeperIdentityCard
              toolName="Manager Pulse"
              handle={saved}
              headingLevel={2}
              compact
              className="mt-6"
              actions={
                <Link
                  href={`/tools/manager-pulse/${encodeURIComponent(
                    saved.username.trim().toLowerCase(),
                  )}`}
                  className="ss-btn ss-btn-violet ss-btn-sm"
                >
                  <Gauge aria-hidden="true" className="h-4 w-4" />
                  Open my own report
                </Link>
              }
            />
          )}
          {accountUnread && <AccountUnreadNote className="mt-6" />}
          {!saved && !accountUnread && <SaveHandleHint />}
          <div className="mt-8">
            <RecentLookups lookups={recent} />
          </div>
          <p className="mt-6 text-base leading-relaxed text-ink-muted">
            <Link href="/guides/how-ff-beacon-works" className="ss-link">
              How FF Beacon calculates these numbers
            </Link>
          </p>
          </div>
          {/* Below the control, the same order the signed-out branch uses. */}
          <div className="mt-12 max-w-3xl">
            <WhatYouGet />
          </div>
          <MockDraftBar placement="manager-pulse" className="mt-12" />
          <WrittenSections />
        </PageBody>
      </main>
    );
  }

  return (
    <main id="main">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(webApplicationLd) }}
      />
      {/* Deliberately the wide column, not the tool one. The other branch of
          this page, the report, lays out as PageColumns with a rail and is wide
          by construction, and a search box that sits in a narrower column than
          the page it hands you to makes the width jump on submit. */}
      <PageBody>
        <PageMasthead
          eyebrow="Tools"
          title="Manager Pulse"
          description="Type a Sleeper handle and see how a manager actually plays: what they win, how they draft, and what they overpay for."
        />

        {/* SignInCta carries its own <h2>, so this section is labeled by that
            heading rather than a second, redundant one wrapping it. */}
        <section aria-labelledby="mp-signin-heading" className="mt-8">
          <div className="max-w-2xl">
            <SignInCta />
          </div>
        </section>

        <section aria-labelledby="mp-sample-heading" className="mt-12 md:mt-16">
          <h2
            id="mp-sample-heading"
            className="ss-display text-[28px] text-ink sm:text-[32px]"
          >
            What a report looks like
          </h2>
          <p className="mt-4 max-w-2xl text-sm text-ink-muted">
            Made-up numbers on a made-up manager, so you can see the shape of a
            real one before you sign in.
          </p>
          <div className="mt-6">
            <SampleManagerReport />
          </div>
        </section>
        <p className="mt-12 text-sm leading-relaxed text-ink-muted">
          <Link
            href="/guides/how-ff-beacon-works"
            className="font-medium text-violet-ink underline-offset-4 hover:underline"
          >
            How FF Beacon calculates these numbers
          </Link>
        </p>
        <MockDraftBar placement="manager-pulse" className="mt-12" />
        <WrittenSections />
      </PageBody>
    </main>
  );
}

/**
 * The one sentence for a signed-in reader who has saved no handle.
 *
 * Deliberately NOT the shared `SaveHandleNotice`. Its "member-unsaved" wording
 * points at a save checkbox in the form directly above it, and the form above
 * this one has none: Manager Pulse takes somebody else's handle and saves
 * nothing. So this points at the page that does the saving, and the visual
 * treatment is the notice's so the two read as the same kind of aside.
 */
function SaveHandleHint() {
  return (
    <p className="mt-6 flex items-start gap-2.5 border-t border-line pt-3 text-base leading-relaxed text-ink-muted">
      <UserPlus
        aria-hidden="true"
        className="mt-0.5 h-4 w-4 shrink-0 text-accent"
      />
      <span>
        <Link
          href="/my-beacon/sleeper-leagues"
          className="font-medium text-violet-ink underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Save your Sleeper username in My Beacon
        </Link>{" "}
        and this page will offer your own report in one press.
      </span>
    </p>
  );
}

function SignInCta() {
  const next = encodeURIComponent("/tools/manager-pulse");
  return (
    <div className="ss-form-box text-center sm:p-8">
      <h2
        id="mp-signin-heading"
        className="ss-display text-[clamp(28px,4vw,40px)]"
      >
        Sign in to look someone up.
      </h2>
      <p className="mx-auto mt-3 max-w-md text-base leading-relaxed text-ink-muted">
        A Manager Pulse report reads several seasons of a real person&apos;s
        Sleeper history, so this tool needs an account. Most of FF Beacon works
        without one.
      </p>
      <div className="mt-5 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
        <Link
          href={`/login?next=${next}`}
          className="ss-btn ss-btn-violet w-full sm:w-auto"
        >
          <LogIn aria-hidden="true" className="h-4 w-4" />
          Sign in
        </Link>
        <Link
          href={`/login?next=${next}`}
          className="ss-btn ss-btn-outline w-full sm:w-auto"
        >
          <UserPlus aria-hidden="true" className="h-4 w-4" />
          Sign in or register
        </Link>
      </div>
    </div>
  );
}
