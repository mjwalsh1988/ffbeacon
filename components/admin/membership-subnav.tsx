"use client";

import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/admin/membership", label: "Members" },
  { href: "/admin/membership/settings", label: "Settings" },
  { href: "/admin/membership/analytics", label: "Analytics" },
];

export function MembershipSubnav() {
  const pathname = usePathname();
  // A member's own page belongs to Members.
  const active =
    ITEMS.slice(1).find((item) => pathname.startsWith(item.href))?.href ?? ITEMS[0].href;
  return (
    <nav aria-label="Membership sections" className="ss-rule-section border-b border-line-soft">
      <div className="flex flex-wrap gap-x-6">
        {ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href as Route}
            aria-current={active === item.href ? "page" : undefined}
            className="ss-subnav-link"
          >
            {item.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
