"use client";

/**
 * The column every My Beacon page sits in.
 *
 * The rail is not always the account summary: a page listed in
 * lib/dashboard-rail.ts takes it instead, and this decides which of the two is
 * rendering before the first paint. The account summary follows the page in a
 * single column (the section sidebar already takes 220 px of the standard
 * width); a page that owns the rail gets a 340 px second column from xl.
 *
 * WHEN A PAGE OWNS THE RAIL, THE COLUMN DISAPPEARS BELOW xl. Above xl the rail
 * is a real second column. Below it there is no second column, which is the
 * right answer for a draft board: its own small-screen home is a sheet behind a
 * docked button, so the same content would be on the page twice. Hiding the
 * whole aside also keeps an empty landmark out of the tab order, which is what
 * would be left if only its contents were hidden.
 */

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { PageBody } from "@/components/app-shell/page-body";
import { usePageRailSlot } from "@/components/app-shell/page-rail";
import { pageOwnsRail } from "@/lib/dashboard-rail";

export function DashboardColumns({
  rail,
  railLabel,
  children,
}: {
  /** The account summary, rendered on the server by the layout. */
  rail: ReactNode;
  /** Names the rail's landmark when the account summary is in it. */
  railLabel: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const owner = pageOwnsRail(pathname);
  const slotRef = usePageRailSlot();

  return (
    <PageBody>
      <div
        className={
          owner
            ? "grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]"
            : "grid gap-12 md:gap-16"
        }
      >
        <div className="min-w-0">{children}</div>

        {/* A page that owns the rail keeps it as a second column from xl. The
            account summary instead follows the page in one column, so the
            page keeps the width beside the section sidebar. */}
        <aside
          aria-label={owner ? owner.label : railLabel}
          tabIndex={0}
          className={`ss-scroll min-w-0 ${
            owner
              ? "hidden space-y-6 xl:sticky xl:top-4 xl:block xl:max-h-[calc(100dvh-2rem)] xl:self-start xl:overflow-y-auto xl:pr-1"
              : "ss-stack"
          }`}
        >
          {/* The portal target. Always present, so a page that takes the rail
              has somewhere to render whenever it mounts. */}
          <div ref={slotRef} />
          {!owner && rail}
        </aside>
      </div>
    </PageBody>
  );
}
