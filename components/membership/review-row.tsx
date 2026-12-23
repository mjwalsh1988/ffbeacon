import Link from "next/link";
import type { Route } from "next";
import { formatMoney } from "@/lib/commerce/constants";

/** The caller leaves this out when reviews are closed or fully booked. */
export function ReviewRow({ basicPriceCents, href }: { basicPriceCents: number; href: string }) {
  return (
    <p className="mt-6 border-t border-line-soft pt-4 text-[15px] text-ink-muted">
      Want a person to read your team?{" "}
      <Link href={href as Route} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
        A written team review starts at {formatMoney(basicPriceCents)}.
      </Link>
    </p>
  );
}
