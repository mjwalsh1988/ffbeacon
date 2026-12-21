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
 *
 * The Home tab can be given another label through `homeLabel` (CK-T134): a
 * signed-in reader with the member home on gets "My cockpit". The bar itself
 * knows nothing about the reader. The root layout mounts it through
 * components/mobile-tab-bar-slot.tsx inside Suspense, with this bar and its
 * default label as the fallback, so the first paint never waits on a session
 * read. Only the label changes; the link and the current-tab rule do not.
 */

import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";
import { useMobileNav } from "@/components/app-shell/sidebar-state";
import { HOME_NAV_LABEL } from "@/lib/cockpit/home-label";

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

export function MobileTabBar({
  homeLabel = HOME_NAV_LABEL,
}: {
  /** The Home tab's label. Defaults to "Home". */
  homeLabel?: string;
}) {
  const pathname = usePathname() ?? "/";
  const { mobileOpen, setMobileOpen, menuTriggerRef } = useMobileNav();

  return (
    <div className="lg:hidden">
      <div aria-hidden="true" className="h-[calc(56px+3px+env(safe-area-inset-bottom))]" />
      <nav
        aria-label="Main tabs"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-ground pb-[env(safe-area-inset-bottom)]"
      >
        {TABS.map((tab) => {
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
