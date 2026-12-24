import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import { formatEasternLongDate } from "@/lib/datetime";

/**
 * The league overview's Game Plan block for a reader without access: the
 * overall grade, the way into the locked page and one line to the membership
 * page. An h2 because the overview's panels are h2 siblings.
 */
export function LockedGamePlanCta({
  teamName,
  figure,
  gamePlanHref,
  showPlusLink = true,
  checkFailed = false,
  children,
}: {
  teamName: string | null;
  /** The stored grade and when it was worked out, which can be long ago. */
  figure: { overall: number; generatedAt: string } | null;
  /** The locked Game Plan page, which every reader of this block can open. */
  gamePlanHref: string;
  /** False for a reader who must see no membership ad. */
  showPlusLink?: boolean;
  /** We could not tell whether they have Beacon Plus, so nothing is sold here. */
  checkFailed?: boolean;
  /** The review row, last in the block. */
  children?: ReactNode;
}) {
  return (
    <section aria-labelledby="blueprint-cta-heading" className="border-t border-line py-6">
      <p className="ss-kicker">Game Plan</p>
      <h2 id="blueprint-cta-heading" className="mt-2 text-[18px] font-bold leading-snug tracking-tight text-ink">
        {teamName ? `${teamName}'s Game Plan` : "A Game Plan for your team"}
      </h2>
      {figure && (
        <p className="mt-2 text-base text-ink">
          Overall grade: <span className="ss-fig font-bold">{figure.overall.toFixed(1)}</span> out of 10, as of{" "}
          {formatEasternLongDate(figure.generatedAt)}
        </p>
      )}
      {checkFailed && (
        <p className="mt-2 max-w-2xl text-base text-ink">
          We could not check your membership right now. Reload the page.
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Link href={gamePlanHref as Route} className="ss-btn ss-btn-outline">
          {checkFailed ? "Go to the Game Plan page" : "See your grade and an example"}
        </Link>
        {showPlusLink && !checkFailed && (
          <Link href={"/plus" as Route} className="inline-flex min-h-11 items-center text-[15px] text-ink underline underline-offset-4">
            The full Game Plan is part of Beacon Plus
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
