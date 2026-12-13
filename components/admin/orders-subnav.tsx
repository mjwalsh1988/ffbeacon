"use client";

import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/orders/new", label: "New order" },
  { href: "/admin/orders/products", label: "Products" },
  { href: "/admin/orders/coupons", label: "Coupons" },
  { href: "/admin/orders/settings", label: "Settings" },
];

export function OrdersSubnav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Orders sections" className="ss-rule-section mt-4 border-b border-line-soft">
      <div className="flex flex-wrap gap-x-6">
        {ITEMS.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href as Route}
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
