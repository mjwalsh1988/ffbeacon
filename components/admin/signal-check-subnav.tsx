"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/admin/signal-check", label: "Settings" },
  { href: "/admin/signal-check/rules", label: "Rules" },
  { href: "/admin/signal-check/regression", label: "Regression" },
];

export function SignalCheckSubnav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Signal Check sections" className="mb-6 border-b border-line-soft">
      <div className="flex gap-x-6">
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
    </nav>
  );
}
