/**
 * The league overview's call to action for the Game Plan (plan 20.1).
 * Names exactly what the page gives, shows the reader's real stored grade
 * when one exists and no number when it does not, and has ONE control. No
 * icon besides the arrow on the button, no glow, the hairline as the only
 * decoration. An h2 because the overview's panels are h2 siblings.
 */

import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import { ArrowRight } from "lucide-react";
import { leagueHref } from "@/lib/league-links";
import type { BlueprintCtaFigure } from "@/lib/league-blueprint/cta-data";

export function BlueprintCta({
  sleeperLeagueId,
  linkUsername,
  viewerRosterId,
  viewerTeamName,
  figure,
  freeUntil,
  children,
}: {
  /** The paywall date, only for a reader who is shown the "before" wording. */
  freeUntil?: string;
  sleeperLeagueId: string;
  linkUsername: string | null;
  viewerRosterId: number | null;
  viewerTeamName: string | null;
  figure: BlueprintCtaFigure | null;
  /** The review row, last in the block. */
  children?: ReactNode;
}) {
  const href =
    viewerRosterId != null
      ? leagueHref(sleeperLeagueId, `/game-plan?roster=${viewerRosterId}`, linkUsername)
      : leagueHref(sleeperLeagueId, "/game-plan", linkUsername);
  return (
    <section
      aria-labelledby="blueprint-cta-heading"
      className="border-t border-line py-6"
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div>
          <p className="ss-kicker">{freeUntil ? `Game Plan, free until ${freeUntil}` : "Game Plan"}</p>
          <h2 id="blueprint-cta-heading" className="mt-2 text-[18px] font-bold leading-snug tracking-tight text-ink">
            {viewerTeamName ? `${viewerTeamName}'s Game Plan` : "A Game Plan for every team"}
          </h2>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
            Grades by position, buy and sell calls, three trade shapes with a grade on each, and the two best trade
            partners in this league, on one page you can share as a picture.
            {freeUntil ? ` It is free until ${freeUntil}, then it is part of Beacon Plus.` : ""}
          </p>
          {freeUntil && (
            <Link href={"/plus" as Route} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
              About Beacon Plus
            </Link>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-4 sm:justify-end">
          {figure && (
            <div className="text-right">
              <div className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">Overall grade</div>
              <div className="font-mono text-2xl font-black tabular-nums text-ink">
                {figure.overall.toFixed(1)}
                <span className="sr-only"> of 10</span>
              </div>
              <div className="font-mono text-xs tabular-nums text-ink-subtle">{figure.statusLabel}</div>
            </div>
          )}
          <Link
            href={href as Route}
            className="ss-btn ss-btn-violet w-full shrink-0 sm:w-auto"
          >
            {viewerRosterId != null ? "Open My Game Plan" : "Pick a team"}
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
      {children}
    </section>
  );
}
