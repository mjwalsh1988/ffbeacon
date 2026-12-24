import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";

/**
 * The league overview's Game Plan block for a reader without access: the
 * overall grade, the way into the locked page and one line to the membership
 * page. An h2 because the overview's panels are h2 siblings.
 */
export function LockedGamePlanCta({
  teamName,
  overall,
  gamePlanHref,
  showPlusLink = true,
  children,
}: {
  teamName: string | null;
  overall: number | null;
  /** The locked Game Plan page, which every reader of this block can open. */
  gamePlanHref: string;
  /** False for a reader who must see no membership ad. */
  showPlusLink?: boolean;
  /** The review row, last in the block. */
  children?: ReactNode;
}) {
  return (
    <section aria-labelledby="blueprint-cta-heading" className="border-t border-line py-6">
      <p className="ss-kicker">Game Plan</p>
      <h2 id="blueprint-cta-heading" className="mt-2 text-[18px] font-bold leading-snug tracking-tight text-ink">
        {teamName ? `${teamName}'s Game Plan` : "A Game Plan for every team"}
      </h2>
      {overall !== null && (
        <p className="mt-2 text-base text-ink">
          Overall grade: <span className="ss-fig font-bold">{overall.toFixed(1)}</span> out of 10
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Link href={gamePlanHref as Route} className="ss-btn ss-btn-outline">
          See your grade and an example
        </Link>
        {showPlusLink && (
          <Link href={"/plus" as Route} className="inline-flex min-h-11 items-center text-[15px] text-ink underline underline-offset-4">
            The full Game Plan is part of Beacon Plus
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
