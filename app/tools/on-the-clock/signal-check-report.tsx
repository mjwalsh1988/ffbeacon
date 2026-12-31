"use client";

/**
 * The Signal Check verdict, rendered inside the draft room.
 *
 * Deliberately the same information in the same order as /tools/trade-calculator:
 * the verdict sentence, both sides with their assets, the value adjustment when
 * one applied, the trade shape, the confidence, and the written explanation. A
 * draft-room trade and a builder trade are the same analysis, so they should
 * read as the same report rather than as a summary of one.
 *
 * The one addition is the estimate notice: a draft-room trade can contain picks
 * that have not been made yet, which were priced as the player Sleeper ADP says
 * would go there. That is a real assumption and it is named, per asset, rather
 * than hidden behind a single asterisk.
 *
 * NOTHING here is a live region. A region inserted into the DOM together with
 * its content usually does not announce, so the old markup said "Running this
 * trade through Signal Check" and then went silent exactly when the answer
 * arrived. The announcing is done by one region that TradeAnalyzer keeps mounted
 * and empty, and writes into.
 */

import type { RefObject } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { adpNaming } from "@/lib/on-the-clock/adp";
import type { BuilderView } from "@/lib/signal-check/builder-view";

export function SignalCheckReport({
  view,
  loading,
  error,
  simulatedLabels,
  notCounted,
  onRetry,
  retryRef,
  adpKey = null,
}: {
  /** The ADP market the board used, which decides what it is called. */
  adpKey?: string | null;
  view: BuilderView | null;
  loading: boolean;
  error: string | null;
  /** Labels of assets priced from the ADP simulation rather than a real pick. */
  simulatedLabels: string[];
  /** Says how many assets had no value and were left out, or null. */
  notCounted: string | null;
  /** Grade the trade on screen again. Null when a retry cannot help. */
  onRetry: (() => void) | null;
  /** So focus can be moved off the retry button before it goes away. */
  retryRef: RefObject<HTMLButtonElement | null>;
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 py-6 text-base text-ink-muted">
        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none text-ink" />
        Running this trade through Signal Check.
      </div>
    );
  }

  if (error) {
    return (
      <div className="border-l-2 border-line py-3 pl-3">
        <p className="text-base font-semibold text-signal-danger">{error}</p>
        {onRetry && (
          <button ref={retryRef} type="button" onClick={onRetry} className="ss-btn ss-btn-outline mt-3">
            Run Signal Check again
          </button>
        )}
      </div>
    );
  }

  if (!view) return null;

  return (
    <div
      className="ss-section"
    >
      <p className="ss-kicker flex items-center gap-1.5">
        <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
        {view.featureLabel} {view.resultLabel}
      </p>

      <div className="mt-3">
        <p className="ss-display text-[clamp(40px,6vw,64px)] text-ink">{view.verdictLabel}</p>
        <p className="mt-3 text-base leading-normal text-ink">{view.explanation}</p>
      </div>

      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        {view.sides.map((side) => (
          <div key={side.side} className="border-t border-line-soft pt-3">
            <dt className="ss-label font-semibold text-ink-subtle">
              {side.teamLabel ?? (side.side === "a" ? "Side A" : "Side B")}
              {view.winnerSide === side.side ? " (wins the value)" : ""}
            </dt>
            <dd className="mt-1 space-y-1">
              <ul role="list" className="space-y-0.5">
                {side.assets.map((asset, i) => (
                  <li key={`${asset.name}-${i}`} className="text-base text-ink">
                    {asset.name}
                    {asset.detail && <span className="text-ink-subtle">, {asset.detail}</span>}
                    {asset.noValue && (
                      <span className="ss-tag ml-1">
                        no value
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              {side.total !== null && (
                <p className="ss-fig pt-1 text-xl font-bold text-ink">
                  {side.total.toLocaleString()}
                </p>
              )}
              {view.adjustmentLabel && side.adjustment !== null && side.adjustment !== 0 && (
                <p className="text-sm text-violet-ink">
                  {view.adjustmentLabel}: +{side.adjustment.toLocaleString()}
                </p>
              )}
              {view.adjustmentLabel &&
                side.adjustment === null &&
                side.adjustmentPct !== null &&
                side.adjustmentPct !== 0 && (
                  <p className="text-sm text-violet-ink">
                    {view.adjustmentLabel}: {side.adjustmentPct.toFixed(1)}% of the trade
                  </p>
                )}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-3 flex flex-wrap gap-2">
        <span className="ss-tag">
          {view.formatDisplay}
        </span>
        {view.tradeShapeLabel && (
          <span className="ss-tag">
            {view.tradeShapeLabel}
          </span>
        )}
        {view.confidenceLabel && (
          <span className="ss-tag">
            {view.confidenceLabel}
          </span>
        )}
      </div>

      {(simulatedLabels.length > 0 || notCounted || view.hasMissingValues) && (
        <div className="mt-4 space-y-2 border-t border-line pt-3 text-sm text-ink">
          {simulatedLabels.length > 0 && (
            <p>
              Estimated from {adpNaming(adpKey).full} because the pick has not been made yet:{" "}
              {simulatedLabels.join(", ")}.
            </p>
          )}
          {notCounted && <p>{notCounted}</p>}
          {view.hasMissingValues && (
            <p>Some assets carry no FF Beacon value for this format, so the totals are incomplete.</p>
          )}
        </div>
      )}
    </div>
  );
}
