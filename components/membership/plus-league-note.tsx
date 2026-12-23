import { useId } from "react";
import Link from "next/link";
import type { Route } from "next";
import type { PlusVariant } from "@/lib/membership/offers";

export function PlusLeagueNote({
  variant,
  startDate,
  heading,
  sentence,
  gamePlanHref,
  headingLevel: Heading = "h2",
}: {
  variant: PlusVariant;
  startDate: string;
  heading: string;
  sentence: string;
  gamePlanHref: string;
  headingLevel?: "h2" | "h3" | "h4";
}) {
  const id = useId();
  const after = variant === "after";
  return (
    <section aria-labelledby={id} className="mt-12 border-t border-line pt-6">
      <Heading id={id} className="text-[18px] font-bold text-ink">
        {heading}
      </Heading>
      <p className="mt-1 text-ink-muted">
        {sentence}
        {after ? "" : ` It is free until ${startDate}, then part of Beacon Plus.`}
      </p>
      <Link href={gamePlanHref as Route} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
        {after ? "See your grade and an example" : "Open your Game Plan"}
      </Link>
    </section>
  );
}
