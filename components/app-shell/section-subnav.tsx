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
 * Being one element, every link is in the HTML once and a keyboard or screen
 * reader meets one "Section pages" landmark, not two.
 *
 * The current item carries aria-current and a 3 px accent bar. Focus cannot
 * end up under the sticky row: the root element gets scroll-padding-top while
 * this is on the page (WCAG 2.2, 2.4.11).
 */

import { Fragment, useEffect, useRef } from "react";
import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";
import { findActiveTrail, type NavNode } from "@/lib/nav-types";
import { likelyHasSubmenu, routeBringsOwnSubmenu } from "@/lib/page-width";
import { useRailSections } from "./rail-sections";

/** An empty sub menu of the right size, so the page beside it does not move. */
function Placeholder() {
  return (
    <div aria-hidden="true" className="ss-subnav">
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
  const { extra, active } = useRailSections();
  const listRef = useRef<HTMLUListElement>(null);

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
  useEffect(() => {
    const list = listRef.current;
    if (!list || list.scrollWidth <= list.clientWidth) return;
    const current = list.querySelector<HTMLElement>("[aria-current]");
    if (!current) return;
    const target = current.offsetLeft - (list.clientWidth - current.offsetWidth) / 2;
    list.scrollLeft = Math.max(0, target);
  }, [currentKey]);

  if (groups.length === 0) {
    // Holds the sidebar's column while a route's own sections are on their
    // way, so the page beside it does not jump when they arrive.
    return routeBringsOwnSubmenu(pathname) ? <Placeholder /> : null;
  }

  const trail = findActiveTrail(groups, pathname);

  const childCurrent = (section: NavNode, child: NavNode): "page" | "true" | undefined => {
    if (active && active.sectionId === section.id) {
      return active.childId === child.id ? (child.href ? "page" : "true") : undefined;
    }
    if (section.id === trail.sectionId && child.id === trail.childId) return "page";
    return undefined;
  };

  const indexCurrent = (section: NavNode): "page" | undefined => {
    if (active && active.sectionId === section.id) {
      return active.childId === null ? "page" : undefined;
    }
    return section.id === trail.sectionId && !trail.childId ? "page" : undefined;
  };

  return (
    <nav aria-label="Section pages" className="ss-subnav">
      <ul ref={listRef} className="ss-subnav-list">
        {groups.map((section) => (
          <Fragment key={section.id}>
            <li>
              <span className="ss-subnav-group">{section.label}</span>
            </li>
            {section.href && (
              <li>
                <Link
                  href={section.href as Route}
                  aria-current={indexCurrent(section)}
                  className="ss-subnav-link"
                >
                  {section.indexLabel ?? `All ${section.label}`}
                </Link>
              </li>
            )}
            {(section.children ?? []).map((child) => {
              const current = childCurrent(section, child);
              return (
                <li key={child.id}>
                  {child.href ? (
                    <Link
                      href={child.href as Route}
                      aria-current={current}
                      className="ss-subnav-link"
                    >
                      {child.label}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => child.onSelect?.()}
                      aria-current={current}
                      className="ss-subnav-link"
                    >
                      {child.label}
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
