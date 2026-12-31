"use client";

/**
 * The phone navigation drawer, opened by the Menu tab in the bottom bar
 * (components/mobile-tab-bar.tsx). It slides in from the left holding the FULL
 * section tree at both levels with the same two-level behavior, plus the format
 * and source controls, the edition switch, and the sign-in state.
 *
 * Rendered through a portal into <body>. As a modal dialog it takes focus on
 * open, keeps Tab inside itself, closes on Escape, restores focus to the Menu
 * tab, and locks the page behind it from scrolling.
 *
 * Below lg only. From lg up the same tree is the masthead
 * (components/app-shell/masthead.tsx).
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { findActiveTrail, type NavNode, type NavViewer } from "@/lib/nav-types";
import type { FormatLike } from "@/lib/format-fallback";
import { FormatToggle, type FormatOption } from "@/components/format-toggle";
import { SourceToggle, type SourceOption } from "@/components/source-toggle";
import { EditionSwitch } from "@/components/edition/edition-switch";
import { useValueChoices } from "@/components/use-value-choices";
import {
  InfoTooltip,
  SOURCE_INFO_TOOLTIP,
  FORMAT_INFO_TOOLTIP,
} from "@/components/info-tooltip";
import { NavLevels } from "./nav-levels";
import { useMobileNav } from "./sidebar-state";
import { mergeRailSections, useRailSections } from "./rail-sections";

export function AppMobileNav({
  sections,
  viewer,
  formats,
  initialFormatSlug,
  sources,
  initialSourceSlug,
  allFormats,
  supportedFormatSlugs,
  extras,
}: {
  /** The site sections this viewer can reach, already filtered on the server. */
  sections: NavNode[];
  viewer: NavViewer;
  formats: FormatOption[];
  initialFormatSlug: string | null;
  sources: SourceOption[];
  initialSourceSlug: string | null;
  allFormats: FormatLike[];
  supportedFormatSlugs: string[] | null;
  /** Donate and the bookmarks list, which have no tab of their own. */
  extras?: React.ReactNode;
}) {
  const { mobileOpen, setMobileOpen, menuTriggerRef } = useMobileNav();
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname() ?? "/";
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const { extra, openId, active } = useRailSections();
  const tree = mergeRailSections(extra, sections);
  // Held here, not in the toggles: they are gone each time the drawer closes.
  const choices = useValueChoices({
    formats,
    initialFormatSlug,
    sources,
    initialSourceSlug,
    supportedFormatSlugs,
  });
  const trail = findActiveTrail(tree, pathname);

  // SSR-safe portal: there is no `document` until hydration.
  useEffect(() => setMounted(true), []);

  // A route change means the reader has arrived somewhere; the drawer's work
  // is done.
  useEffect(() => setMobileOpen(false), [pathname, setMobileOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      // A dialog opened over the drawer (Donate, the bookmarks list) is the top
      // layer and takes its own keys. Without this, Escape closed both and focus
      // went to the Menu button, not the control that opened the dialog.
      for (let node: Node | null = document.activeElement; node; node = node.parentNode) {
        if (node !== dialogRef.current && (node as Element).getAttribute?.("aria-modal") === "true") {
          return;
        }
      }
      if (event.key === "Escape") {
        // A second level showing inside the drawer owns Escape first: it steps
        // back to the main menu rather than closing the whole drawer. Only when
        // level one is showing does Escape dismiss.
        //
        // That step back is handled by the nav itself, and only for a key
        // pressed INSIDE the nav. The drawer opens with focus on the Close
        // button, which sits above the nav, and on most routes a second level
        // is already open. Deferring from there left Escape doing nothing at
        // all: the nav never saw the key and this handler stood aside. So the
        // step back is deferred to only when the key came from inside the nav.
        const levelTwo = dialogRef.current?.querySelector(
          '[data-level="2"][data-state="current"], [data-level="3"][data-state="current"]',
        );
        const nav = levelTwo?.closest("nav");
        if (nav && event.target instanceof Node && nav.contains(event.target)) {
          return;
        }
        event.preventDefault();
        setMobileOpen(false);
        menuTriggerRef.current?.focus();
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), select, input, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => !el.closest("[inert]"));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileOpen, setMobileOpen, menuTriggerRef]);

  const drawer = (
    <div className="fixed inset-0 z-50 lg:hidden">
      <div
        aria-hidden="true"
        onClick={() => {
          setMobileOpen(false);
          menuTriggerRef.current?.focus();
        }}
        className="absolute inset-0 bg-ground/80"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-drawer-title"
        className="app-drawer absolute inset-y-0 left-0 flex w-[min(20rem,88vw)] flex-col border-r-2 border-line bg-ground"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b-3 border-line px-4 py-4">
          <div className="min-w-0">
            <p className="ss-kicker">FF Beacon</p>
            <h2
              id="app-drawer-title"
              className="ss-display mt-1 text-[32px]"
            >
              Browse the site
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={() => {
              setMobileOpen(false);
              menuTriggerRef.current?.focus();
            }}
            className="ss-btn ss-btn-outline ss-btn-sm !min-w-[44px] shrink-0 border-line !px-0"
          >
            <X aria-hidden="true" className="h-5 w-5" />
            <span className="sr-only">Close the navigation menu</span>
          </button>
        </div>

        {/* The nav levels need a box with a height to slide inside. */}
        <div className="relative flex min-h-0 flex-1 flex-col">
          <NavLevels
            tree={tree}
            activeSectionId={trail.sectionId}
            activeChildId={trail.childId}
            contributedActive={active}
            variant="drawer"
            label="Site sections"
            onNavigate={() => {
              setMobileOpen(false);
              // Every other way out of this drawer puts focus back on the
              // Menu tab, and a row press has to as well. A row that navigates
              // hands focus to the new page a moment later, and a row that
              // switches a view in place moves focus to what it revealed, but
              // neither is guaranteed, and landing on <body> is the worst
              // outcome available.
              menuTriggerRef.current?.focus();
            }}
            defaultOpenId={openId}
          />
        </div>

        {/* Scrolls on its own so it can never push the section tree off the
            bottom of the drawer. The cap is generous because the source and
            format lists expand into this box: it only grows that tall when one
            of them is open, and the section tree above shrinks and keeps its
            own scrollbar. */}
        <div className="ss-scroll max-h-[60vh] shrink-0 space-y-3 overflow-y-auto border-t-3 border-line px-4 py-4">
          <div>
            <p className="ss-label mb-1.5 flex items-center gap-1.5 font-semibold">
              Data source
              <InfoTooltip content={SOURCE_INFO_TOOLTIP} placement="below" align="start" />
            </p>
            <SourceToggle
              options={sources}
              initialSlug={choices.savedSourceSlug}
              currentFormatSlug={choices.formatSlug}
              allFormats={allFormats}
              onSaved={choices.keepSource}
              placement="inline"
            />
          </div>
          <div>
            <p className="ss-label mb-1.5 flex items-center gap-1.5 font-semibold">
              League format
              <InfoTooltip content={FORMAT_INFO_TOOLTIP} placement="below" align="start" />
            </p>
            <FormatToggle
              options={formats}
              initialSlug={choices.savedFormatSlug}
              supportedFormatSlugs={choices.sourceFormats}
              onSaved={choices.keepFormat}
              placement="inline"
            />
          </div>
          {extras ? <div className="flex flex-wrap items-center gap-x-6">{extras}</div> : null}
          <EditionSwitch className="ss-btn ss-btn-outline w-full border-line" />
          {viewer.isAuthenticated ? (
            <form action="/auth/signout" method="post">
              <button type="submit" className="ss-btn ss-btn-outline w-full border-line">
                Sign out
              </button>
            </form>
          ) : (
            <Link href="/login" className="ss-btn ss-btn-violet w-full">
              Sign in
            </Link>
          )}
        </div>
      </div>
    </div>
  );

  return mounted && mobileOpen ? createPortal(drawer, document.body) : null;
}
