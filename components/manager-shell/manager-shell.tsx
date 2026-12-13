/**
 * ManagerShell: the frame the Manager Pulse report renders inside, once a
 * handle has resolved.
 *
 * Composition, top to bottom:
 *   1. A skip link, since Manager Pulse does not inherit the site's rail-based
 *      skip target the way a route-per-section page can (there is no route to
 *      land the skip on; it has to land inside this shell's own main content).
 *   2. ManagerRailSections: registers the eight report sections into the site
 *      navigation rail, opened to their own level, exactly as League Pulse
 *      does for a league (components/league-shell/league-shell.tsx). Renders
 *      nothing visible itself.
 *   3. A thin top bar carrying a back link to the search entry, matching the
 *      breadcrumb treatment other deep views use, sized down because a manager
 *      report has one destination behind it rather than a switcher of leagues.
 *   4. `children`: the report itself (the lens control, then every section).
 *
 * The report's sections are the section sub menu at every width
 * (components/app-shell/section-subnav.tsx), so there is no second switcher
 * here.
 *
 * Server component. ManagerRailSections is the only client code it renders,
 * and it paints nothing on its own; the sub menu reads its registration from
 * context.
 */

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ManagerRailSections } from "./manager-rail-sections";

/** The id the skip link and the report's opening heading share. */
export const MANAGER_SHELL_MAIN_ID = "mp-report-start";

export function ManagerShell({
  handle,
  children,
}: {
  /** Sleeper handle, already resolved (not the raw URL segment). Used for the
   *  rail's own section label ("@handle") and nothing else here. */
  handle: string;
  children: ReactNode;
}) {
  return (
    <main id="main" className="w-full">
      <a
        href={`#${MANAGER_SHELL_MAIN_ID}`}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-violet focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-on-violet focus:outline focus:outline-3 focus:outline-offset-2 focus:outline-focus"
      >
        Skip to {handle}&apos;s report
      </a>

      {/* Manager Pulse's eight sections go into the site rail, opened, rather
          than into a second rail of their own. */}
      <ManagerRailSections handle={handle} />

      <div className="w-full">
        <div className="min-w-0 flex-1">
          <div className="ss-page pt-4">
            <Link
              href="/tools/manager-pulse"
              className="ss-link inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink"
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              Manager Pulse
            </Link>
          </div>

          {/* The report's sections are the section sub menu at every width
              (components/app-shell/section-subnav.tsx): a sticky row across
              the top below lg, a sticky sidebar from lg. */}
          <div id={MANAGER_SHELL_MAIN_ID} className="ss-page scroll-mt-16 pb-24 pt-6 lg:pt-8">
            {children}
          </div>
        </div>
      </div>
    </main>
  );
}
