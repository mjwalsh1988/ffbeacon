"use client";

/**
 * The desktop main row of the masthead (lg and up), and the row a section's
 * disclosure opens under it.
 *
 * The main row is the logo, the top-level sections of the site navigation tree
 * (in the admin-controlled order, because the tree arrives already ordered),
 * and the header controls handed in as a slot. Its bottom edge is the one
 * heavy rule a page has.
 *
 * Where you are INSIDE a section is not shown here. That is the section sub
 * menu (section-subnav.tsx), which sits beside the page and follows it down.
 * The only second row this component draws is the one a reader opens: a
 * section with children and no page of its own is a disclosure button, and
 * pressing it lists that section's pages under the main row until it is
 * pressed again or the route changes.
 *
 * Every node of the tree is reachable in at most two activations. Below lg the
 * same tree is in the drawer (app-mobile-nav.tsx).
 */

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";
import { findActiveTrail, type NavNode } from "@/lib/nav-types";
import { mergeRailSections, useRailSections } from "./rail-sections";

const OPENED_LINK =
  "inline-flex min-h-[44px] items-center text-[15px] font-medium text-ink-muted no-underline hover:text-ink";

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
  const { extra, active } = useRailSections();
  const tree = mergeRailSections(extra, sections);
  const trail = findActiveTrail(tree, pathname);
  const subId = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  const siteIds = new Set(sections.map((s) => s.id));
  const mainSections = tree.filter((s) => siteIds.has(s.id));

  // The section a reader opened with its disclosure button, if any.
  const [pressedId, setPressedId] = useState<string | null>(null);
  useEffect(() => setPressedId(null), [pathname]);
  const pressed = mainSections.find((s) => s.id === pressedId) ?? null;
  const pressedChildren = pressed?.children ?? [];

  return (
    <>
      <div className="hidden border-b-3 border-line-strong lg:block">
        <div className="ss-chrome flex flex-wrap items-center gap-x-8 gap-y-1 py-4">
          {brand}
          {/* Brand and account controls share the first row; the site
              sections take a full row of their own, so they never wrap
              into a narrow column beside the logo. */}
          <div className="ml-auto flex min-w-0 items-center">{controls}</div>
          <nav aria-label="Site sections" className="min-w-0 basis-full">
            <ul className="flex flex-wrap items-center gap-x-6">
              {mainSections.map((section) => {
                const inSection =
                  section.id === trail.sectionId || section.id === active?.sectionId;
                const exact = section.id === trail.sectionId && !trail.childId;
                const hasChildren = (section.children?.length ?? 0) > 0;
                if (!section.href && hasChildren) {
                  const isOpen = pressed?.id === section.id;
                  return (
                    <li key={section.id}>
                      <button
                        type="button"
                        onClick={() => setPressedId(isOpen ? null : section.id)}
                        aria-expanded={isOpen}
                        aria-controls={isOpen ? subId : undefined}
                        aria-current={inSection ? "true" : undefined}
                        className="ss-mast-link"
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
                      className="ss-mast-link"
                    >
                      {section.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </div>

      {pressed && pressedChildren.length > 0 && (
        <nav
          id={subId}
          aria-label={`${pressed.label} pages`}
          className="hidden border-b border-line lg:block"
        >
          <ul className="ss-chrome flex flex-wrap items-center gap-x-6">
            {pressedChildren.map((child) => (
              <li key={child.id}>
                {child.href ? (
                  <Link
                    href={child.href as Route}
                    aria-current={
                      pressed.id === trail.sectionId && child.id === trail.childId
                        ? "page"
                        : undefined
                    }
                    className={OPENED_LINK}
                  >
                    {child.label}
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => child.onSelect?.()}
                    className={OPENED_LINK}
                  >
                    {child.label}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </nav>
      )}
    </>
  );
}
