"use client";

/**
 * The phone bottom bar's tabs inside a league (CK-T205): one link per league
 * job, in the order of leagueJobsFor, in place of Home, Rankings, Tools and
 * Leagues. Menu stays in the bar and is not drawn here.
 *
 * This is the only place the bar reads the query string. components/
 * mobile-tab-bar.tsx is also the Suspense fallback in the root layout, and a
 * fallback must not call useSearchParams, so the bar renders this component
 * only when the admin switch passes `leagueJobs`, which the fallback never does.
 *
 * The Draft job (CK-T306) depends on the league, which this bar cannot know
 * from the address. The league page already registers its menu rows with
 * components/app-shell/rail-sections.tsx, so the bar reads whether one of them
 * is Draft and makes no request of its own. That registration is taken down
 * while the next page of the league loads. The bar keeps its last answer for
 * the same league meanwhile, so a tab does not vanish under the reader's focus.
 *
 * The current job comes from the path and the query (jobForLeaguePath). A
 * reader who arrived on a ?username= handle keeps it on every job link.
 * A link to the page's own path (the League job on the overview, whose link
 * only changes ?tab=) is a plain anchor, since it is not a navigation to
 * another route.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { usePathname, useSearchParams } from "next/navigation";
import { useRailSections } from "@/components/app-shell/rail-sections";
import {
  jobForLeaguePath,
  jobLinkLabel,
  LEAGUE_RAIL_SECTION_ID,
  leagueJobRowId,
  leagueJobsFor,
} from "@/components/league-shell/jobs";
import { leagueSectionHref } from "@/lib/league-links";
import { NavMark } from "@/components/app-shell/nav-mark";
import type { NavNode } from "@/lib/nav-types";

/**
 * Whether the registered menu rows of this league include the Draft job, or
 * null when no rows of this league are registered. Rows of another league,
 * still up for a moment after a switch, count as none.
 */
export function registeredDraftJob(extra: readonly NavNode[], leagueId: string): boolean | null {
  const rows = extra.find((section) => section.id === LEAGUE_RAIL_SECTION_ID)?.children ?? [];
  const own = rows.filter((row) => row.href?.split(/[/?#]/)[2] === leagueId);
  if (own.length === 0) return null;
  return own.some((row) => row.id === leagueJobRowId("draft"));
}

/** The league's registered Game Plan row, which holds the mark and label the
 *  menu resolved. */
function registeredPlanRow(extra: readonly NavNode[], leagueId: string): NavNode | undefined {
  const rows = extra.find((section) => section.id === LEAGUE_RAIL_SECTION_ID)?.children ?? [];
  return rows.find(
    (row) => row.id === leagueJobRowId("team") && row.href?.split(/[/?#]/)[2] === leagueId,
  );
}

/** The class every tab in the bar shares. Up to seven targets share 360 px, so
 *  a label wraps and centers, the bar grows for a longer one, and each target
 *  is at least 44 px square. */
export const JOB_TAB =
  "flex min-h-[56px] min-w-11 flex-1 basis-0 items-center justify-center border-t-4 px-1 py-1 text-center text-[12px] font-bold leading-tight no-underline";

export function MobileLeagueJobTabs({
  menuOpen,
  guest,
}: {
  /** The menu drawer is open: no job is marked current (same rule as the site tabs). */
  menuOpen: boolean;
  guest: boolean;
}) {
  const pathname = usePathname() ?? "/";
  const searchParams = useSearchParams();
  const leagueId = /^\/leagues\/([^/?#]+)/.exec(pathname)?.[1] ?? "";
  const linkUsername = searchParams?.get("username") || null;
  const { extra } = useRailSections();
  const registered = registeredDraftJob(extra, leagueId);
  // The league's own rows carry Game Plan's mark, so the bar needs no read.
  const planRow = registeredPlanRow(extra, leagueId);
  const mark = planRow?.mark;
  const [last, setLast] = useState<{ leagueId: string; draftJob: boolean } | null>(null);
  useEffect(() => {
    if (registered !== null) setLast({ leagueId, draftJob: registered });
  }, [leagueId, registered]);
  const draftJob = registered ?? (last?.leagueId === leagueId && last.draftJob);
  const draft = draftJob ? "job" : "none";
  const currentJob = menuOpen ? null : jobForLeaguePath(pathname, searchParams, draft);

  return (
    <>
      {leagueJobsFor(draft).map((job) => {
        const href = leagueSectionHref(leagueId, job.defaultSection, linkUsername);
        const current = currentJob === job.id;
        const className = `${JOB_TAB} ${
          current ? "border-accent text-accent" : "border-transparent text-ink"
        }`;
        // Seven targets share 360 px, so the bar shows "free" and screen
        // readers hear "free account". The whole phrase wraps one line more.
        const label =
          job.id === "team" && planRow && mark ? (
            <span>
              {job.label}
              {planRow.label !== job.label && <span className="sr-only">, free account</span>}
              <NavMark mark={mark} />
            </span>
          ) : jobLinkLabel(job, guest) === job.label ? (
            job.label
          ) : (
            <span>
              {job.label}, free<span className="sr-only"> account</span>
            </span>
          );
        if (href.split("?")[0] === pathname) {
          return (
            <a
              key={job.id}
              href={href}
              aria-current={current ? "page" : undefined}
              className={className}
            >
              {label}
            </a>
          );
        }
        return (
          <Link
            key={job.id}
            href={href as Route}
            aria-current={current ? "page" : undefined}
            className={className}
          >
            {label}
          </Link>
        );
      })}
    </>
  );
}
