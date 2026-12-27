"use client";

/**
 * The section sub menu: where you are inside the part of the site you are in.
 *
 * It shows one of two things, never the site navigation itself (that is the
 * masthead's main row):
 *   - the sections a route contributes through RegisterRailSections (a
 *     league's sections, a player's tabs, a manager report, the draft room,
 *     the Brief's categories), when the route contributes any;
 *   - otherwise the pages of the site section the pathname sits under (the
 *     tools, the games, the guides, My Beacon, Admin, Season Pulse).
 *
 * ONE element, two layouts, set in app/globals.css (.ss-subnav):
 *   - below lg it is a sticky row across the top of the window. It stays
 *     there while the page scrolls, scrolls sideways when the links do not
 *     fit, and brings the current item into view when the page opens;
 *   - from lg it is a sticky sidebar at the left of the page column.
 * The one exception: a league's jobs are not shown as the row below lg,
 * because the bottom bar already has them.
 * A row with pages of its own (a league job and its sections) also has a
 * panel that pops out beside it in the sidebar: ./subnav-flyout-item.tsx.
 * Being one element, every link is in the HTML once and a keyboard or screen
 * reader meets one "Section pages" landmark, not two.
 *
 * The current item carries aria-current and a 3 px accent bar. Focus cannot
 * end up under the sticky row: the root element gets scroll-padding-top while
 * this is on the page (WCAG 2.2, 2.4.11).
 */

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";
import { LEAGUE_RAIL_SECTION_ID } from "@/components/league-shell/jobs";
import { findActiveTrail, type NavNode } from "@/lib/nav-types";
import { likelyHasSubmenu, routeBringsOwnSubmenu } from "@/lib/page-width";
import { useRailSections } from "./rail-sections";
import { SubnavFlyoutItem } from "./subnav-flyout-item";
import { NavLabel } from "./nav-mark";

/** The row form of a league's jobs, which is not shown below lg: the bottom bar
 *  (components/mobile-league-job-tabs.tsx) has every job there, and the menu
 *  has Refresh from Sleeper. */
const JOB_ROW_CLASS = "ss-subnav ss-subnav-jobs";

/** An empty sub menu of the right size, so the page beside it does not move.
 *  In a league it holds no room on a phone, where the job row is not shown. */
function Placeholder() {
  const pathname = usePathname() ?? "/";
  return (
    <div
      aria-hidden="true"
      className={pathname.startsWith("/leagues/") ? JOB_ROW_CLASS : "ss-subnav"}
    >
      <div className="min-h-[48px]" />
    </div>
  );
}

/**
 * What holds the sub menu's place while the navigation tree is read. Only on
 * a route that is expected to have one, so a page without a sub menu never
 * shows an empty column first.
 */
export function SectionSubnavFallback() {
  const pathname = usePathname() ?? "/";
  return likelyHasSubmenu(pathname) ? <Placeholder /> : null;
}

export function SectionSubnav({
  sections,
}: {
  /** The site sections this viewer can reach, already filtered on the server. */
  sections: NavNode[];
}) {
  const pathname = usePathname() ?? "/";
  const { extra, active, declined } = useRailSections();
  const listRef = useRef<HTMLUListElement>(null);
  // The row whose pop-out panel is open. One at a time.
  const [openPanel, setOpenPanel] = useState<string | null>(null);

  const siteTrail = findActiveTrail(sections, pathname);
  const siteSection = sections.find((s) => s.id === siteTrail.sectionId) ?? null;

  // What to show. A route's own sections win. A route that is about to bring
  // its own (a league, a player) shows nothing until it does, so another
  // section's links never flash in their place.
  const groups: NavNode[] =
    extra.length > 0
      ? extra
      : routeBringsOwnSubmenu(pathname)
        ? []
        : siteSection && (siteSection.children?.length ?? 0) > 0
          ? [siteSection]
          : [];

  const currentKey = `${pathname}|${active?.sectionId ?? ""}|${active?.childId ?? ""}|${groups
    .map((g) => g.id)
    .join(",")}`;

  // Bring the current item into view inside the sideways-scrolling row. Only
  // the row's own scroll position is set, so the page itself never moves.
  // The sidebar does the same downward when it is taller than the window (the
  // admin list is). Offsets are measured from the nav, which is the positioned
  // ancestor of both the list and the link.
  useEffect(() => {
    const list = listRef.current;
    const nav = list?.parentElement;
    if (!list || !nav) return;
    const current = list.querySelector<HTMLElement>("[aria-current]");
    if (!current) return;
    if (list.scrollWidth > list.clientWidth) {
      const left = current.offsetLeft - list.offsetLeft;
      list.scrollLeft = Math.max(0, left - (list.clientWidth - current.offsetWidth) / 2);
    }
    if (nav.scrollHeight > nav.clientHeight) {
      nav.scrollTop = Math.max(
        0,
        current.offsetTop - (nav.clientHeight - current.offsetHeight) / 2,
      );
    }
  }, [currentKey]);

  if (groups.length === 0) {
    // Holds the sidebar's column while a route's own sections are on their
    // way, so the page beside it does not jump when they arrive.
    // A route that has said it brings none holds nothing.
    return routeBringsOwnSubmenu(pathname) && !declined ? <Placeholder /> : null;
  }

  const trail = findActiveTrail(groups, pathname);

  // With the league jobs switch off the row ids differ, and the row stays.
  const jobRow = groups.some(
    (g) =>
      g.id === LEAGUE_RAIL_SECTION_ID &&
      (g.children ?? []).some((c) => c.id.startsWith("league-job-")),
  );

  // A link to this same path that changes only the query has to be a plain
  // anchor: a next/link for that fetched the new page and did not show it.
  const samePath = (href: string) => href.split(/[?#]/)[0] === pathname;

  // When the route names its current row, that is the only current item. The
  // pathname match is used only when it does not, so two groups can never both
  // carry aria-current.
  const stated = active && groups.some((g) => g.id === active.sectionId) ? active : null;

  // A plain anchor names itself in the fragment, so focus lands back on it.
  const withFocus = (href: string, id: string) => (href.includes("#") ? href : `${href}#${id}`);

  const childCurrent = (
    section: NavNode,
    child: NavNode,
  ): "page" | "location" | "true" | undefined => {
    if (stated) {
      if (stated.sectionId !== section.id || stated.childId !== child.id) return undefined;
      // A row that is a place on this page (a report's sections) is the
      // current location, not another page.
      if (!child.href) return "true";
      return child.href.includes("#") ? "location" : "page";
    }
    if (section.id === trail.sectionId && child.id === trail.childId) return "page";
    return undefined;
  };

  const indexCurrent = (section: NavNode): "page" | undefined => {
    if (stated) {
      return stated.sectionId === section.id && stated.childId === null ? "page" : undefined;
    }
    return section.id === trail.sectionId && !trail.childId ? "page" : undefined;
  };

  return (
    <nav aria-label="Section pages" className={jobRow ? JOB_ROW_CLASS : "ss-subnav"}>
      <ul ref={listRef} className="ss-subnav-list">
        {groups.map((section) => (
          <Fragment key={section.id}>
            <li>
              <span className="ss-subnav-group">{section.label}</span>
            </li>
            {section.href && (
              <li>
                {samePath(section.href) ? (
                  <a
                    id={`subnav-link-${section.id}`}
                    href={withFocus(section.href, `subnav-link-${section.id}`)}
                    aria-current={indexCurrent(section)}
                    className="ss-subnav-link"
                  >
                    {section.indexLabel ?? `All ${section.label}`}
                  </a>
                ) : (
                  <Link
                    href={section.href as Route}
                    aria-current={indexCurrent(section)}
                    className="ss-subnav-link"
                  >
                    {section.indexLabel ?? `All ${section.label}`}
                  </Link>
                )}
              </li>
            )}
            {(section.children ?? []).map((child) => {
              const current = childCurrent(section, child);
              if (child.href && (child.children?.length ?? 0) > 0) {
                // The row is the page only when none of its own rows is.
                const rowId =
                  stated && stated.sectionId === section.id && stated.childId === child.id
                    ? (stated.grandchildId ?? null)
                    : null;
                const row = (child.children ?? []).find((entry) => entry.id === rowId);
                const rowKnown = Boolean(row);
                const panelKey = `${section.id}-${child.id}`;
                return (
                  <SubnavFlyoutItem
                    key={child.id}
                    linkId={`subnav-link-${section.id}-${child.id}`}
                    node={child}
                    pathname={pathname}
                    // The row is the page only when its own link is.
                    current={current && row && row.href !== child.href ? "true" : current}
                    currentRowId={rowKnown ? rowId : null}
                    open={openPanel === panelKey}
                    onOpen={() => setOpenPanel(panelKey)}
                    onClose={() => setOpenPanel((was) => (was === panelKey ? null : was))}
                  />
                );
              }
              return (
                <li key={child.id}>
                  {child.href && samePath(child.href) ? (
                    <a
                      id={`subnav-link-${section.id}-${child.id}`}
                      href={withFocus(child.href, `subnav-link-${section.id}-${child.id}`)}
                      aria-current={current}
                      className="ss-subnav-link"
                    >
                      <NavLabel label={child.label} mark={child.mark} />
                    </a>
                  ) : child.href ? (
                    <Link
                      href={child.href as Route}
                      aria-current={current}
                      className="ss-subnav-link"
                    >
                      <NavLabel label={child.label} mark={child.mark} />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => child.onSelect?.()}
                      aria-current={current}
                      className="ss-subnav-link"
                    >
                      <NavLabel label={child.label} mark={child.mark} />
                    </button>
                  )}
                </li>
              );
            })}
          </Fragment>
        ))}
      </ul>
    </nav>
  );
}
