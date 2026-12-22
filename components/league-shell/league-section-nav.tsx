/**
 * The section row (cockpit spec CK-T204): the sections of the job a page is in,
 * under the masthead, so a reader can move between them without opening the
 * menu. Only painted while the league jobs switch is on, and only for a job
 * with more than one section. The League job ends in "Draft recap" once the
 * league has played a week (CK-T306).
 *
 * A link to a section on the SAME page path (Overview and Teams, Trade Ideas
 * and Build a trade) only changes the query. On this site a next/link for that
 * has failed in production builds, so it is a plain anchor, a full page load,
 * and it ends in a fragment naming this nav, which takes focus on load
 * (tabIndex -1). Links to another path stay next/link.
 *
 * Server component.
 */

import Link from "next/link";
import type { Route } from "next";
import { leagueTabHref } from "@/lib/league-links";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";
import { DRAFT_RECAP_LABEL, type DraftJobState } from "./draft-job";
import { jobForTab, leagueJob } from "./jobs";
import { leagueNavItem, type LeagueTabId } from "./nav-items";

/** The element the same-path links end in. */
export const LEAGUE_SECTION_NAV_ID = "league-section-nav";

function pathOf(href: string): string {
  const cut = href.search(/[?#]/);
  return cut === -1 ? href : href.slice(0, cut);
}

export function LeagueSectionNav({
  sleeperLeagueId,
  currentSection,
  viewer,
  draft = "none",
}: {
  sleeperLeagueId: string;
  /** The section the page is showing. */
  currentSection: LeagueTabId;
  viewer: SleeperViewer | null;
  /** Where this league's Draft page is linked from. */
  draft?: DraftJobState;
}) {
  const job = leagueJob(jobForTab(currentSection, draft), draft);
  if (job.sections.length < 2) return null;
  // The Draft page of a league nothing links it from: no row, because no link
  // in it would be the current one.
  if (!job.sections.includes(currentSection)) return null;

  const currentPath = pathOf(leagueTabHref(sleeperLeagueId, currentSection, viewer));

  return (
    <nav
      id={LEAGUE_SECTION_NAV_ID}
      tabIndex={-1}
      aria-label={`Sections in ${job.label}`}
      className="mt-6 scroll-mt-4 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <ul className="flex flex-wrap gap-2">
        {job.sections.map((id) => {
          const href = leagueTabHref(sleeperLeagueId, id, viewer);
          const current = id === currentSection;
          const samePath = pathOf(href) === currentPath;
          const className = "ss-seg";
          // Draft is only ever in a row of several as the League job's recap.
          const label = id === "draft" ? DRAFT_RECAP_LABEL : leagueNavItem(id).label;
          return (
            <li key={id}>
              {samePath ? (
                <a
                  href={`${href}#${LEAGUE_SECTION_NAV_ID}`}
                  aria-current={current ? "page" : undefined}
                  className={className}
                >
                  {label}
                </a>
              ) : (
                <Link
                  href={href as Route}
                  aria-current={current ? "page" : undefined}
                  className={className}
                >
                  {label}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
