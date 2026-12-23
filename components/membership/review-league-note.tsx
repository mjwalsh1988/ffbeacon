import { useId } from "react";
import Link from "next/link";
import type { Route } from "next";
import { formatMoney } from "@/lib/commerce/constants";

export function ReviewLeagueNote({
  heading,
  sentence,
  basicPriceCents,
  href,
  headingLevel: Heading = "h2",
}: {
  heading: string;
  sentence: string;
  basicPriceCents: number;
  href: string;
  headingLevel?: "h2" | "h3" | "h4";
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-12 border-t border-line pt-6">
      <Heading id={id} className="text-[18px] font-bold text-ink">
        {heading}
      </Heading>
      <p className="mt-1 text-ink-muted">{sentence}</p>
      <Link href={href as Route} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
        Order a team review, from {formatMoney(basicPriceCents)}
      </Link>
    </section>
  );
}
