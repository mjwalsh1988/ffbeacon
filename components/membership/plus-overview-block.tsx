import { useId, type ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import { formatMoney } from "@/lib/commerce/constants";
import { formatEasternLongDate } from "@/lib/datetime";
import type { PlusVariant } from "@/lib/membership/offers";

export function PlusOverviewBlock({
  variant,
  startDate,
  monthlyCents,
  teamName,
  grade,
  gradedAt = null,
  gamePlanHref,
  children,
  headingLevel: Heading = "h2",
}: {
  variant: PlusVariant;
  startDate: string;
  monthlyCents: number;
  /** Null when no team is matched to the reader. */
  teamName: string | null;
  /** The stored overall grade out of 10, already formatted. Null when none. */
  grade: string | null;
  /** When that grade was worked out, which can be long ago. An ISO time. */
  gradedAt?: string | null;
  gamePlanHref: string;
  /** The review row, last in the block. */
  children?: ReactNode;
  headingLevel?: "h2" | "h3" | "h4";
}) {
  const id = useId();
  const after = variant === "after";
  const graded = teamName !== null && grade !== null;
  const title = !teamName
    ? "See how your team grades out"
    : grade === null
      ? `See how ${teamName} grades out`
      : `${teamName} graded ${grade} out of 10 ${gradedAt ? `on ${formatEasternLongDate(gradedAt)}` : "when we last checked"}`;
  const button = !after ? "Open your Game Plan" : graded ? "See what is in the plan" : "See your grade and an example";
  return (
    <section aria-labelledby={id} className="border-t border-line pt-6">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0">
          <p className="ss-kicker">{after ? "Game Plan, part of Beacon Plus" : `Game Plan, free until ${startDate}`}</p>
          <Heading id={id} className="ss-display mt-1 break-words text-3xl text-ink sm:text-4xl">
            {title}
          </Heading>
          {graded && <p className="mt-2 max-w-2xl text-ink">Changes made since then are not counted.</p>}
          <p className="mt-2 max-w-2xl text-ink-muted">
            The Game Plan shows which position is holding you back, who to sell while his price is up, and which managers
            to call about a trade.{after ? "" : ` It is free until ${startDate}, then it is part of Beacon Plus.`}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:items-end">
          <Link href={gamePlanHref as Route} className="ss-btn ss-btn-violet min-h-11">
            {button}
          </Link>
          <Link href={"/plus" as Route} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
            {after ? `Beacon Plus, from ${formatMoney(monthlyCents)} a month` : "About Beacon Plus"}
          </Link>
        </div>
      </div>
      {children}
    </section>
  );
}
