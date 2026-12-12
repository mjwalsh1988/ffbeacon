"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/admin/signal-scout", label: "Overview" },
  { href: "/admin/signal-scout/integrity", label: "Integrity" },
  { href: "/admin/signal-scout/players", label: "Players" },
  { href: "/admin/signal-scout/users", label: "Users" },
  { href: "/admin/signal-scout/settings", label: "Settings" },
];

export function SignalScoutSubnav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Signal Scout sections" className="ss-rule-section border-b border-line">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div className="flex gap-x-6 overflow-x-auto ss-scroll">
          {ITEMS.map((item) => {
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
