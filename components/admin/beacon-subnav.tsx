"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BEACON_SUBPAGES } from "@/lib/beacon-admin-nav";

/** Secondary nav within Values, Rankings, & Sources, so a reader can jump between
 *  sibling sub-pages without returning to the overview. aria-current marks the
 *  active page for assistive tech. */
export function BeaconSubNav() {
  const pathname = usePathname();
  const chip = () => "ss-subnav-link";

  return (
    <nav aria-label="Values, Rankings, and Sources sections" className="ss-rule-section flex flex-wrap gap-x-6 gap-y-1 border-b border-line-soft">
      <Link
        href="/admin/beacon"
        aria-current={pathname === "/admin/beacon" ? "page" : undefined}
        className={chip()}
      >
        Overview
      </Link>
      {BEACON_SUBPAGES.map((p) => {
        const active = pathname === p.href;
        return (
          <Link key={p.href} href={p.href} aria-current={active ? "page" : undefined} className={chip()}>
            {p.label}
          </Link>
        );
      })}
    </nav>
  );
}
