"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BRIEF_DESK_SUBPAGES } from "@/lib/brief-desk-admin-nav";

/** Secondary nav across the whole Beacon Desk, so a reader can jump between
 *  sibling sub-pages without returning to the overview. aria-current marks the
 *  active page for assistive tech. The Editions chip stays active on a review
 *  page, and aria-current is read off the same flag as the color, so the chip
 *  that looks current announces as current too. */
export function BriefDeskSubNav() {
  const pathname = usePathname();
  const chip = () => "ss-subnav-link";

  return (
    <nav aria-label="Beacon Desk sections" className="ss-rule-section flex flex-wrap gap-x-6 gap-y-1 border-b border-line-soft">
      <Link
        href="/admin/brief-desk"
        aria-current={pathname === "/admin/brief-desk" ? "page" : undefined}
        className={chip()}
      >
        Overview
      </Link>
      {BRIEF_DESK_SUBPAGES.map((p) => {
        const active = p.exact ? pathname === p.href : pathname === p.href || pathname.startsWith(`${p.href}/`);
        return (
          <Link
            key={p.href}
            href={p.href}
            aria-current={active ? "page" : undefined}
            className={chip()}
          >
            {p.label}
          </Link>
        );
      })}
    </nav>
  );
}
