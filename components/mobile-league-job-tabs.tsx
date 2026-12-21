"use client";

/**
 * The phone bottom bar's tabs inside a league (CK-T205): one link per league
 * job, in the order of LEAGUE_JOBS, in place of Home, Rankings, Tools and
 * Leagues. Menu stays in the bar and is not drawn here.
 *
 * This is the only place the bar reads the query string. components/
 * mobile-tab-bar.tsx is also the Suspense fallback in the root layout, and a
 * fallback must not call useSearchParams, so the bar renders this component
 * only when the admin switch passes `leagueJobs`, which the fallback never does.
 *
 * The current job comes from the path and the query (jobForLeaguePath). A
 * reader who arrived on a ?username= handle keeps it on every job link.
 * A link to the page's own path (the League job on the overview, whose link
 * only changes ?tab=) is a plain anchor, since it is not a navigation to
 * another route.
 */

import Link from "next/link";
import type { Route } from "next";
import { usePathname, useSearchParams } from "next/navigation";
import { jobForLeaguePath, jobLinkLabel, LEAGUE_JOBS } from "@/components/league-shell/jobs";
import { leagueSectionHref } from "@/lib/league-links";

/** The class every tab in the bar shares. Six targets share 360 px, so a label
 *  wraps and centers, the bar grows for a longer one, and each target is at
 *  least 44 px square. */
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
  const currentJob = menuOpen ? null : jobForLeaguePath(pathname, searchParams);

  return (
    <>
      {LEAGUE_JOBS.map((job) => {
        const href = leagueSectionHref(leagueId, job.defaultSection, linkUsername);
        const current = currentJob === job.id;
        const className = `${JOB_TAB} ${
          current ? "border-accent text-accent" : "border-transparent text-ink"
        }`;
        const label = jobLinkLabel(job, guest);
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
