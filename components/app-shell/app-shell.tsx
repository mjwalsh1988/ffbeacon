"use client";

/**
 * The frame every page renders inside: the breadcrumb bar across the top, then
 * the section sub menu (when the route has one) and the page. A page sets its
 * column with `.ss-page`; the width tier comes from the route (see
 * lib/page-width.ts and page-frame.tsx). Site navigation is the masthead above
 * (desktop) and the tab bar (phone).
 *
 * It is a client component only because the two decisions it makes both depend
 * on the pathname: whether the route brings its own breadcrumb (League Pulse
 * does, and it carries the league action cluster alongside it), and whether the
 * route already publishes its own BreadcrumbList. Making the layout read the
 * pathname on the server would mean opting the whole site out of static
 * rendering for two booleans. The page itself is a server-rendered child passed
 * straight through, so nothing about it moves to the client.
 *
 * The ss-shell classes name the way down to the page. A maximized mock draft
 * room hides everything beside it (the end of app/globals.css).
 */

import { usePathname } from "next/navigation";
import { hasOwnBreadcrumb, hasOwnBreadcrumbJsonLd } from "@/lib/breadcrumbs";
import { BreadcrumbBar } from "./breadcrumb-bar";

export function AppShell({
  bookmarkAction,
  subnav,
  siteUrl,
  children,
}: {
  /**
   * The save-this-page button, pinned to the right of the breadcrumb bar. A
   * slot because it needs an auth read, and the layout above must not await
   * one.
   *
   * A route with its own breadcrumb draws its own copy of this button beside
   * its own trail (League Pulse does), because the shared bar is not painted
   * there at all.
   */
  bookmarkAction?: React.ReactNode;
  /**
   * The section sub menu (section-subnav-slot.tsx inside a Suspense boundary).
   * It is the first child of the body below, and app/globals.css lays the two
   * out from that: a sticky row above the page below lg, a sticky sidebar to
   * the left of it from lg. When it renders nothing the page has the full
   * width to itself.
   */
  subnav?: React.ReactNode;
  siteUrl: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname() ?? "/";
  const ownBreadcrumb = hasOwnBreadcrumb(pathname);
  // The homepage is the home node, so it has no trail and draws no bar. Handing
  // it an action would make one appear there for the first time, holding a
  // logo, a save button, and nothing else. It is also the one page nobody needs
  // a shortcut back to.
  const isHome = pathname === "/";

  return (
    <div className="ss-shell flex w-full flex-1 items-start">
      <div className="ss-shell-column min-w-0 flex-1">
        {/* `visible={false}` on a route with its own trail: the bar draws
            nothing but still publishes the BreadcrumbList, which is otherwise
            the one thing League Pulse would lose by drawing its own. */}
        <BreadcrumbBar
          siteUrl={siteUrl}
          visible={!ownBreadcrumb}
          emitJsonLd={!hasOwnBreadcrumbJsonLd(pathname)}
          actions={ownBreadcrumb || isHome ? undefined : bookmarkAction}
        />
        <div className="ss-shell-body">
          {subnav}
          <div className="ss-shell-page min-w-0">{children}</div>
        </div>
      </div>
    </div>
  );
}
