"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MANAGER_PULSE_SUBPAGES } from "@/lib/manager-pulse-admin-nav";

/** Secondary nav within Manager Pulse, so a reader can jump between sibling
 *  sub-pages without returning to the overview. aria-current marks the active
 *  page for assistive tech. */
export function ManagerPulseSubnav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Manager Pulse sections" className="ss-rule-section border-b border-line">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap gap-x-6">
          {MANAGER_PULSE_SUBPAGES.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className="ss-subnav-link"
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
