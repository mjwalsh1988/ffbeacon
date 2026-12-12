"use client";

/**
 * The desktop main row and sub navigation row of the masthead (lg and up).
 *
 * The main row is the logo, the top-level sections of the site navigation tree
 * (in the admin-controlled order, because the tree arrives already ordered),
 * and the header controls handed in as a slot. The sub row is what the left
 * rail's second level used to be:
 *   - the children of the section the page sits under, or of a section the
 *     reader opened with its disclosure button (a section with children and no
 *     page of its own is a button, not a link);
 *   - every section a route contributes through RegisterRailSections (league
 *     sections, draft room, Brief categories, player tabs, manager lens), with
 *     the route's own `active` and `openId`.
 *
 * Every node of the tree is reachable in at most two activations: a section
 * link or disclosure in the main row, then its child in the sub row. Below lg
 * the same tree is in the drawer (app-mobile-nav.tsx).
 */

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";
import { findActiveTrail, type NavNode } from "@/lib/nav-types";
import { mergeRailSections, useRailSections } from "./rail-sections";

const MAIN_LINK =
  "inline-flex min-h-[44px] items-center text-base font-bold no-underline hover:text-accent";
const UNDERLINE = { boxShadow: "inset 0 -3px 0 rgb(var(--c-violet-ink))" } as const;

export function Masthead({
  sections,
  brand,
  controls,
}: {
  /** The site sections this viewer can reach, already filtered on the server. */
  sections: NavNode[];
  brand: React.ReactNode;
  controls: React.ReactNode;
}) {
  const pathname = usePathname() ?? "/";
  const { extra, openId, active } = useRailSections();
  const tree = mergeRailSections(extra, sections);
  const trail = findActiveTrail(tree, pathname);
  const subId = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  const siteIds = new Set(sections.map((s) => s.id));
  const mainSections = tree.filter((s) => siteIds.has(s.id));
  const routeSections = extra.filter((s) => !siteIds.has(s.id));

  // The section whose children the sub row shows. A press on a disclosure wins;
  // otherwise the route's own open section, otherwise the one the pathname is in.
  const [pressedId, setPressedId] = useState<string | null>(null);
  useEffect(() => setPressedId(null), [trail.sectionId]);
  const shownId =
    pressedId ??
    (openId && siteIds.has(openId) ? openId : null) ??
    trail.sectionId;
  const shown = mainSections.find((s) => s.id === shownId) ?? null;
  const shownChildren = shown?.children ?? [];

  const hasSub = routeSections.length > 0 || shownChildren.length > 0;

  const childCurrent = (section: NavNode, child: NavNode): "page" | "true" | undefined => {
    if (active && active.sectionId === section.id) {
      return active.childId === child.id ? (child.href ? "page" : "true") : undefined;
    }
    if (section.id === trail.sectionId && child.id === trail.childId) return "page";
    return undefined;
  };

  const renderChild = (section: NavNode, child: NavNode) => {
    const current = childCurrent(section, child);
    if (!child.href) {
      return (
        <button
          type="button"
          onClick={() => child.onSelect?.()}
          aria-current={current}
          data-active={current ? "true" : undefined}
          className="ss-subnav-link"
        >
          {child.label}
        </button>
      );
    }
    return (
      <Link
        href={child.href as Route}
        aria-current={current}
        className="ss-subnav-link"
      >
        {child.label}
      </Link>
    );
  };

  return (
    <>
      <div className="hidden items-center gap-x-6 gap-y-1 border-b-6 border-line px-[clamp(16px,4vw,56px)] py-3 lg:flex lg:flex-wrap">
        {brand}
        <nav aria-label="Site sections" className="min-w-0 flex-1">
          <ul className="flex flex-wrap items-center gap-x-6">
            {mainSections.map((section) => {
              const inSection = section.id === trail.sectionId || section.id === active?.sectionId;
              const exact = section.id === trail.sectionId && !trail.childId;
              const hasChildren = (section.children?.length ?? 0) > 0;
              if (!section.href && hasChildren) {
                const isOpen = shown?.id === section.id;
                return (
                  <li key={section.id}>
                    <button
                      type="button"
                      onClick={() => setPressedId(isOpen ? null : section.id)}
                      aria-expanded={isOpen}
                      aria-controls={isOpen ? subId : undefined}
                      aria-current={inSection ? "true" : undefined}
                      className={MAIN_LINK}
                      style={inSection ? UNDERLINE : undefined}
                    >
                      {section.label}
                    </button>
                  </li>
                );
              }
              return (
                <li key={section.id}>
                  <Link
                    href={(section.href ?? "/") as Route}
                    aria-current={exact ? "page" : inSection ? "true" : undefined}
                    className={MAIN_LINK}
                    style={inSection ? UNDERLINE : undefined}
                  >
                    {section.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        {controls}
      </div>

      {hasSub && (
        <nav
          id={subId}
          aria-label="Section pages"
          className="hidden border-b border-line px-[clamp(16px,4vw,56px)] lg:block"
        >
          <ul className="flex flex-wrap items-center gap-x-[22px]">
            {routeSections.map((section) => (
              <li key={section.id} className="contents">
                <span className="ss-label font-semibold text-accent">{section.label}</span>
                {section.href && (
                  <span>
                    <Link
                      href={section.href as Route}
                      aria-current={
                        section.id === trail.sectionId && !trail.childId ? "page" : undefined
                      }
                      className="ss-subnav-link"
                    >
                      {section.indexLabel ?? `All ${section.label}`}
                    </Link>
                  </span>
                )}
                {(section.children ?? []).map((child) => (
                  <span key={child.id}>{renderChild(section, child)}</span>
                ))}
              </li>
            ))}
            {shown && shownChildren.length > 0 && (
              <li className="contents">
                <span className="ss-label font-semibold text-accent">{shown.label}</span>
                {shown.href && (
                  <span>
                    <Link
                      href={shown.href as Route}
                      aria-current={
                        shown.id === trail.sectionId && !trail.childId ? "page" : undefined
                      }
                      className="ss-subnav-link"
                    >
                      {shown.indexLabel ?? `All ${shown.label}`}
                    </Link>
                  </span>
                )}
                {shownChildren.map((child) => (
                  <span key={child.id}>{renderChild(shown, child)}</span>
                ))}
              </li>
            )}
          </ul>
        </nav>
      )}
    </>
  );
}
