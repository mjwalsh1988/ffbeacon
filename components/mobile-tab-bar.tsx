"use client";

/**
 * The phone's five-tab bottom bar: Home, Rankings, Tools, Leagues, Menu. Fixed
 * to the bottom below lg, words only, 56 px tall plus the device's safe-area
 * inset. The current tab carries aria-current="page", an accent top border and
 * accent text. Menu is a button that opens the full navigation drawer
 * (components/app-shell/app-mobile-nav.tsx) and gets focus back when it closes.
 *
 * It also renders a spacer of the same height at the end of the page, so the
 * footer is never covered. The height is measured from the bar (and published
 * as --tab-bar-h for the scroll padding in app/globals.css), so a label that
 * wraps to another line cannot hide content; the classes are the server value.
 * The section switcher that pages carry (components/mobile-nav-dock.tsx) is a
 * different control and is unchanged in purpose.
 *
 * The Home tab can be given another label through `homeLabel` (CK-T134): a
 * signed-in reader with the member home on gets "My Signal". The bar itself
 * knows nothing about the reader. The root layout mounts it through
 * components/mobile-tab-bar-slot.tsx inside Suspense, with this bar and its
 * default label as the fallback, so the first paint never waits on a session
 * read. Only the label changes; the link and the current-tab rule do not.
 *
 * Inside a league, with `leagueJobs` on, the four site tabs become the five
 * league jobs (components/mobile-league-job-tabs.tsx), six while the league
 * has a Draft job, and Menu stays. That
 * child is the only code that reads the query string; this file must never
 * read it, because it is also the Suspense fallback.
 */

import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useMobileNav } from "@/components/app-shell/sidebar-state";
import { HOME_NAV_LABEL } from "@/lib/cockpit/home-label";
import { jobForLeaguePath } from "@/components/league-shell/jobs";
import { JOB_TAB, MobileLeagueJobTabs } from "@/components/mobile-league-job-tabs";

type Tab = { label: string; href: Route; match: (path: string) => boolean };

const under = (prefix: string) => (path: string) =>
  path === prefix || path.startsWith(`${prefix}/`);

const HOME_HREF: Route = "/";

const TABS: Tab[] = [
  { label: HOME_NAV_LABEL, href: HOME_HREF, match: (p) => p === "/" },
  { label: "Rankings", href: "/rankings", match: under("/rankings") },
  {
    label: "Tools",
    href: "/tools",
    match: (p) => under("/tools")(p) && !under("/tools/league-pulse")(p),
  },
  {
    label: "Leagues",
    href: "/tools/league-pulse",
    match: (p) => under("/tools/league-pulse")(p) || under("/leagues")(p),
  },
];

const TAB =
  "flex min-h-[56px] flex-1 items-center justify-center border-t-4 text-[13px] font-bold no-underline";

type MobileTabBarProps = {
  /** The Home tab's label. Defaults to "Home". */
  homeLabel?: string;
  /** The admin switch layout.cockpit.leagueJobs. Inside a league it swaps the
   *  four site tabs for the five league jobs (CK-T205). The Suspense fallback
   *  never passes it. */
  leagueJobs?: boolean;
  /** A signed-out reader: job labels that open a locked page say so. */
  guest?: boolean;
};

/** The site bar, except in a mock draft room that draws its own. */
export function MobileTabBar(props: MobileTabBarProps) {
  const { tabsReplaced } = useMobileNav();
  const inRoom = (usePathname() ?? "/").startsWith("/mock-draft/");
  return tabsReplaced && inRoom ? null : <SiteTabBar {...props} />;
}

function SiteTabBar({
  homeLabel = HOME_NAV_LABEL,
  leagueJobs = false,
  guest = false,
}: MobileTabBarProps) {
  const pathname = usePathname() ?? "/";
  const { mobileOpen, setMobileOpen, menuTriggerRef } = useMobileNav();
  const jobMode = leagueJobs && jobForLeaguePath(pathname, null) !== null;
  const navRef = useRef<HTMLElement>(null);
  const [barHeight, setBarHeight] = useState(0);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const measure = () => {
      // Zero from lg up, where the bar is not displayed.
      const height = nav.offsetHeight;
      setBarHeight(height);
      if (height > 0) root.style.setProperty("--tab-bar-h", `${height + 2}px`);
      else root.style.removeProperty("--tab-bar-h");
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--tab-bar-h");
    };
  }, []);
  // The job bar can grow for a guest's longer labels, so its spacer does too.
  const spacer = jobMode && guest
    ? "h-[calc(72px+3px+env(safe-area-inset-bottom))]"
    : "h-[calc(56px+3px+env(safe-area-inset-bottom))]";

  return (
    <div className="lg:hidden">
      <div
        aria-hidden="true"
        className={spacer}
        style={barHeight > 0 ? { height: barHeight + 2 } : undefined}
      />
      <nav
        ref={navRef}
        aria-label={jobMode ? "League jobs" : "Main tabs"}
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-ground pb-[env(safe-area-inset-bottom)]"
      >
        {jobMode ? (
          <MobileLeagueJobTabs menuOpen={mobileOpen} guest={guest} />
        ) : (
          TABS.map((tab) => {
            const current = !mobileOpen && tab.match(pathname);
            return (
              <Link
                // Keyed on the link, which never changes, not on the label,
                // which can.
                key={tab.href}
                href={tab.href}
                aria-current={current ? "page" : undefined}
                className={`${TAB} ${
                  current ? "border-accent text-accent" : "border-transparent text-ink"
                }`}
              >
                {tab.href === HOME_HREF ? homeLabel : tab.label}
              </Link>
            );
          })
        )}
        <button
          ref={menuTriggerRef}
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-expanded={mobileOpen}
          aria-haspopup="dialog"
          data-settings-opener="drawer"
          className={`${jobMode ? JOB_TAB : TAB} ${
            mobileOpen ? "border-accent text-accent" : "border-transparent text-ink"
          }`}
        >
          Menu
        </button>
      </nav>
    </div>
  );
}
