"use client";

/**
 * The phone's five-tab bottom bar: Home, Rankings, Tools, Leagues, Menu. Fixed
 * to the bottom below lg, words only, 56 px tall plus the device's safe-area
 * inset. The current tab carries aria-current="page", an accent top border and
 * accent text. Menu is a button that opens the full navigation drawer
 * (components/app-shell/app-mobile-nav.tsx) and gets focus back when it closes.
 *
 * It also renders a spacer of the same height at the end of the page, so the
 * footer is never covered. The section switcher that pages carry
 * (components/mobile-nav-dock.tsx) is a different control and is unchanged in
 * purpose.
 */

import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";
import { useMobileNav } from "@/components/app-shell/sidebar-state";

type Tab = { label: string; href: Route; match: (path: string) => boolean };

const under = (prefix: string) => (path: string) =>
  path === prefix || path.startsWith(`${prefix}/`);

const TABS: Tab[] = [
  { label: "Home", href: "/", match: (p) => p === "/" },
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

export function MobileTabBar() {
  const pathname = usePathname() ?? "/";
  const { mobileOpen, setMobileOpen, menuTriggerRef } = useMobileNav();

  return (
    <div className="lg:hidden">
      <div aria-hidden="true" className="h-[calc(56px+3px+env(safe-area-inset-bottom))]" />
      <nav
        aria-label="Main tabs"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t-3 border-line bg-ground pb-[env(safe-area-inset-bottom)]"
      >
        {TABS.map((tab) => {
          const current = !mobileOpen && tab.match(pathname);
          return (
            <Link
              key={tab.label}
              href={tab.href}
              aria-current={current ? "page" : undefined}
              className={`${TAB} ${
                current ? "border-accent text-accent" : "border-transparent text-ink"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
        <button
          ref={menuTriggerRef}
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-expanded={mobileOpen}
          aria-haspopup="dialog"
          className={`${TAB} ${
            mobileOpen ? "border-accent text-accent" : "border-transparent text-ink"
          }`}
        >
          Menu
        </button>
      </nav>
    </div>
  );
}
