/**
 * The section row (cockpit spec CK-T204): the sections of the job a page is in,
 * under the masthead, so a reader can move between them without opening the
 * menu. Only painted while the league jobs switch is on, and only for a job
 * with more than one section. The Draft job has one section, so it has none.
 *
 * A link to a section on the SAME page path (Overview and Teams, Trade Ideas
 * and Build a trade) only changes the query. On this site a next/link for that
 * has failed in production builds, so it is a plain anchor, a full page load,
 * and it ends in a fragment naming this nav, which takes focus on load
 * (tabIndex -1). Links to another path stay next/link.
 *
 * The links sit in one ruled row in the section sub menu's style
 * (./section-strip.tsx), which scrolls sideways on a phone.
 *
 * Server component.
 */

import Link from "next/link";
import type { Route } from "next";
import { leagueTabHref } from "@/lib/league-links";
import type { SleeperViewer } from "@/lib/sleeper-handle/types";
import type { DraftJobState } from "./draft-job";
import { jobForTab, jobSections, leagueJob } from "./jobs";
import { leagueNavItem, type LeagueTabId } from "./nav-items";
import { SectionStrip } from "./section-strip";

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
  playoffBracket = false,
}: {
  sleeperLeagueId: string;
  /** The section the page is showing. */
  currentSection: LeagueTabId;
  viewer: SleeperViewer | null;
  /** Whether this league has the Draft job. */
  draft?: DraftJobState;
  /** Whether this league has a playoff bracket to show. */
  playoffBracket?: boolean;
}) {
  const job = leagueJob(jobForTab(currentSection, draft), draft);
  const sections = jobSections(job, playoffBracket);
  if (sections.length < 2) return null;
  // The Draft page with the Draft job off: no row, because no link in it would
  // be the current one.
  if (!sections.includes(currentSection)) return null;

  const currentPath = pathOf(leagueTabHref(sleeperLeagueId, currentSection, viewer));

  return (
    <nav
      id={LEAGUE_SECTION_NAV_ID}
      tabIndex={-1}
      aria-label={`Sections in ${job.label}`}
      className="mt-6 scroll-mt-4 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <SectionStrip currentKey={currentSection}>
        {sections.map((id) => {
          const href = leagueTabHref(sleeperLeagueId, id, viewer);
          const current = id === currentSection;
          const samePath = pathOf(href) === currentPath;
          const className = "ss-subnav-link";
          const label = leagueNavItem(id).label;
          return (
            <li key={id} className="flex shrink-0">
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
      </SectionStrip>
    </nav>
  );
}
