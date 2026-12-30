"use client";

import { Target } from "lucide-react";
import { rungsForGoal, winPercent, type BidView } from "./bid-view";
import type { GoalKey } from "@/lib/faab/types";
import { teamWords } from "@/lib/faab/team-words";

/**
 * The answer, in three numbers and two sentences.
 *
 * The bid is the one huge ss-display figure on the card. The walk-away sits directly
 * under it in words rather than as a third equal column, because the
 * expensive FAAB mistake is winning an auction you should have lost, and
 * "worth up to X to you" is the sentence that stops it.
 *
 * EVERY FIGURE IS ONE TEXT NODE. No number is drawn twice, once for the eye
 * and once for the ear: a screen reader following the pointer lands on a
 * hidden twin and falls back to an ancestor, so the unit lives in the same
 * node as the figure and the spoken words are the visible ones.
 */
export function BidHero({ view, goal }: { view: BidView; goal: GoalKey }) {
  const rungs = rungsForGoal(view.ladder, goal, view.remainingBudget);
  const win = winPercent(rungs.bid);
  const overWorth = Math.max(0, rungs.bid.dollars - rungs.walkAway.dollars);
  const pctOfTotal = Math.round(rungs.bid.pct);
  const other =
    goal === "value" ? view.ladder.bidsByGoal.sure : view.ladder.bidsByGoal.value;
  const otherWin = winPercent(other);
  const w = teamWords(view.ownTeam);

  // The headline and explanation say why there is no bid.
  if (view.cannotBid) return null;

  return (
    <div className="mt-4">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="ss-display text-[clamp(48px,8vw,88px)] text-ink">
          Bid {rungs.bid.dollars} FAAB
        </span>
        {win !== null && (
          <span className="ss-fig text-base font-bold text-accent">
            {win}% chance to win
          </span>
        )}
      </p>

      <p className="mt-2 text-sm text-ink-subtle">
        {pctOfTotal}% of the league&apos;s full budget. Leaves {w.you}{" "}
        {rungs.budgetAfterBid} FAAB.
      </p>

      {/* A one-figure card says what he is worth in its explanation, which can
          tell the money left apart from his worth. */}
      {!view.oneBid && (
        <p className="mt-3 text-base leading-normal text-ink">
          Worth up to {rungs.walkAway.dollars} FAAB to {w.you}. Above that, let him go.
        </p>
      )}

      {goal === "sure" && overWorth > 0 && (
        <p className="mt-1.5 text-base leading-normal text-ink-muted">
          That is {overWorth} over his worth to {w.you}, the price of making sure.
        </p>
      )}

      {view.ladder.priceAboveWorth && (
        <p className="mt-4 flex items-start gap-2 text-base leading-normal text-ink">
          <Target aria-hidden="true" className="mt-1 h-4 w-4 shrink-0" />
          <span>
            He will likely cost more than he is worth to {w.you}. Bid{" "}
            {rungs.walkAway.dollars} and let him go above it.
          </span>
        </p>
      )}

      {/* The other goal's number, beside the recommendation rather than
          behind the toggle: a reader should be able to see what the other
          answer would be before they ask for it. */}
      {!view.oneBid && (
        <p className="mt-3 text-base leading-normal text-ink-muted">
          {goal === "value" ? "To make sure of him: " : "The value bid instead: "}
          {other.dollars} FAAB
          {otherWin === null ? "." : `, ${otherWin}% chance to win.`}
        </p>
      )}

      {view.ladder.rivalTop && (
        <p className="mt-1.5 text-base leading-normal text-ink-muted">
          {(view.market?.rivalsOut ?? 0) > 0
            ? "The top bid from the teams we count"
            : "The top rival bid"}{" "}
          is most likely between {view.ladder.rivalTop.p50} and{" "}
          {view.ladder.rivalTop.p75} FAAB.
        </p>
      )}
    </div>
  );
}
