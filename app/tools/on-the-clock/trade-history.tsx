"use client";

/**
 * Trade History tab - a mini Signal Check for every trade in the league.
 *
 * Lists each completed trade newest-first with a per-side FF Beacon value
 * breakdown and a plain-English verdict, paginated with a "Show more" control that
 * reveals the next batch. All values come from lib/on-the-clock/trade-history.ts
 * (pure), fed the board the cockpit already holds; picks already made are valued by
 * the player taken, future picks are projected from the board and flagged estimated.
 * NOTHING here calls Sleeper, Supabase, or any API: the raw trades + board context
 * arrive as props.
 */

import { partialGradeNote } from "@/lib/trade-grading/partial";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, RefreshCw, Scale, Sparkles, TrendingUp } from "lucide-react";
import { formatEastern } from "@/lib/datetime";
import {
  analyzeTradeTransaction,
  type HistoryEntry,
  type HistorySide,
  type HistoryTransaction,
  type HistoryVerdict,
  type TradeHistoryContext,
} from "@/lib/on-the-clock/trade-history";
import { LoadingCard, ErrorCard, EmptyCard } from "./states";

/** How many trades to reveal per "Show more" press (and on first paint). */
const PAGE_SIZE = 10;

export function TradeHistory({
  transactions,
  context,
  loading,
  error,
  boardReady,
  formatLabel,
  truncated = false,
  onRefresh,
  title = "Trade History",
}: {
  /** The view's name, which differs inside a league page. */
  title?: string;
  transactions: HistoryTransaction[];
  context: TradeHistoryContext | null;
  loading: boolean;
  error: string | null;
  boardReady: boolean;
  formatLabel: string;
  truncated?: boolean;
  onRefresh: () => void;
}) {
  const [visible, setVisible] = useState(PAGE_SIZE);
  const countRef = useRef<HTMLParagraphElement>(null);
  // Set when the user presses "Show more" so focus lands on the count line after the
  // reveal (the button itself unmounts on the final batch, which would otherwise drop
  // focus to the body).
  const pendingFocus = useRef(false);

  // A new league (or a refresh that changes the trade set) resets pagination so the
  // user always starts at the most recent batch.
  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [transactions]);

  // Move focus to the count line after a "Show more" reveal.
  useEffect(() => {
    if (!pendingFocus.current) return;
    pendingFocus.current = false;
    countRef.current?.focus();
  }, [visible]);

  // Only the visible slice is analyzed, so a long trade history stays cheap and the
  // "Show more" control does real, incremental work.
  const visibleEntries = useMemo<HistoryEntry[]>(() => {
    if (!context) return [];
    return transactions.slice(0, visible).map((t) => analyzeTradeTransaction(t, context));
  }, [transactions, context, visible]);

  const total = transactions.length;
  const shown = Math.min(visible, total);
  const canShowMore = shown < total;
  const ready = !loading && !error && boardReady && context != null;

  const showMore = () => {
    pendingFocus.current = true;
    setVisible((v) => v + PAGE_SIZE);
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            // The room's region for this view is labeled by this heading.
            id="otc-view-history-title"
            className="ss-display flex items-center gap-2 text-[clamp(32px,5vw,44px)] text-ink"
          >
            <ArrowLeftRight aria-hidden="true" className="h-6 w-6 text-accent" />
            {title}
          </h2>
          <p className="mt-2 text-base text-ink-muted">
            Every trade in this league, each one run through a mini FF Beacon value check.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="ss-tag inline-flex items-center gap-1.5">
            <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
            FF Beacon, {formatLabel}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="ss-btn ss-btn-outline ss-btn-sm"
          >
            <RefreshCw
              aria-hidden="true"
              className={`h-3.5 w-3.5 ${loading ? "animate-spin motion-reduce:animate-none" : ""}`}
            />
            Refresh
          </button>
        </div>
      </div>

      {/* Persistent polite region: stays mounted across the loading -> loaded
          transition so screen readers hear when the trades have arrived. It only
          reflects the load outcome (not the visible count), so "Show more" never
          retriggers it. */}
      <p className="sr-only" role="status" aria-live="polite">
        {ready ? (total === 0 ? "No trades found." : `Loaded ${total} ${total === 1 ? "trade" : "trades"}.`) : ""}
      </p>

      {loading ? (
        <LoadingCard label="Loading trades from Sleeper..." />
      ) : error ? (
        <div className="space-y-3">
          <ErrorCard message={error} />
          <button
            type="button"
            onClick={onRefresh}
            className="ss-btn ss-btn-outline ss-btn-sm"
          >
            Try again
          </button>
        </div>
      ) : !boardReady || !context ? (
        <EmptyCard
          title="Trade values are not available yet."
          body={
            title === "Trade History"
              ? "Trade History needs this format's FF Beacon board. Each trade gets a value breakdown once it loads."
              : "Each trade needs this format's FF Beacon board. It gets a value breakdown once the board loads."
          }
        />
      ) : total === 0 ? (
        <EmptyCard
          title="No trades yet."
          body="Every trade in this league shows up here with a value check."
        />
      ) : (
        <>
          <ul role="list" className="space-y-8">
            {visibleEntries.map((entry) => (
              <li key={entry.transactionId}>
                <TradeCard entry={entry} />
              </li>
            ))}
          </ul>

          <div className="flex flex-col items-center gap-2 pt-1">
            <p
              ref={countRef}
              tabIndex={-1}
              aria-live="polite"
              aria-atomic="true"
              className="text-sm text-ink-subtle"
            >
              Showing {shown} of {total} {total === 1 ? "trade" : "trades"}
              {truncated ? " (most recent)" : ""}
            </p>
            {canShowMore && (
              <button
                type="button"
                onClick={showMore}
                className="ss-btn ss-btn-outline ss-btn-sm"
              >
                <TrendingUp aria-hidden="true" className="h-4 w-4" />
                Show more trades
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function verdictAccent(lean: HistoryVerdict["lean"]): string {
  if (lean === "empty") return "text-ink-muted";
  return "text-ink";
}

function TradeCard({ entry }: { entry: HistoryEntry }) {
  const { verdict } = entry;
  const when = entry.createdAt ? formatEastern(new Date(entry.createdAt).toISOString()) : null;
  // Concise accessible name from the visible eyebrow + verdict headline (referenced,
  // not duplicated). The full detail sentence reads as the card's own content below,
  // so we never restate it as the region name.
  const baseId = `otc-trade-${entry.transactionId}`;

  return (
    <article
      aria-labelledby={`${baseId}-label ${baseId}-verdict`}
      className="border-t border-line"
    >
      {/* Header: when + the verdict headline. */}
      <div className="flex flex-wrap items-start justify-between gap-2 py-3">
        <div className="min-w-0">
          <p
            id={`${baseId}-label`}
            className="ss-kicker flex items-center gap-1.5"
          >
            <Scale aria-hidden="true" className="h-3 w-3" />
            Trade
            {entry.week != null && (
              <span className="text-ink-subtle">{`Week ${entry.week}`}</span>
            )}
          </p>
          <p
            id={`${baseId}-verdict`}
            className={`ss-display mt-1 text-3xl ${verdictAccent(verdict.lean)}`}
          >
            {verdict.headline}
          </p>
        </div>
        {when && (
          <time className="shrink-0 text-sm text-ink-subtle" dateTime={new Date(entry.createdAt!).toISOString()}>
            {when}
          </time>
        )}
      </div>

      {/* Sides. Two-up on sm+, stacked on mobile (no data hidden). */}
      <div className="grid gap-x-10 gap-y-4 pb-4 sm:grid-cols-2">
        {entry.sides.map((side) => (
          <SideCard key={side.rosterId} side={side} />
        ))}
      </div>

      {/* Verdict detail + caveats. */}
      <div className="border-t border-line py-3">
        <p className="text-base leading-relaxed text-ink">{verdict.detail}</p>
        {(entry.hasEstimates || entry.hasMissingValues) && (
          <p className="mt-2 text-sm text-ink-subtle">
            {entry.hasEstimates && "Picks marked est. are board projections. "}
            {(entry.unpricedCount ?? 0) > 0 && `${partialGradeNote(entry.unpricedCount ?? 0)} `}
            {entry.hasMissingValues &&
              entry.sides.some((s) => s.assets.some((a) => a.noValue && !a.unpriced)) &&
              "Assets marked No market value had no FF Beacon value to count."}
          </p>
        )}
      </div>
    </article>
  );
}

function SideCard({ side }: { side: HistorySide }) {
  // A plain div (not a labeled section) so dozens of trades don't flood the screen
  // reader's landmark list. The visible team name + "Received {total}" already convey
  // everything the label would have.
  return (
    <div>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 truncate text-lg font-bold text-ink">
            <span className="truncate">{side.teamName}</span>
            {side.isYou && (
              <span className="ss-tag ss-tag-violet shrink-0">
                You
              </span>
            )}
          </p>
          {side.leads && (
            <p className="ss-label mt-0.5 font-semibold text-violet-ink">
              Most value
            </p>
          )}
        </div>
        <p className="shrink-0 text-right">
          <span className="ss-label block font-semibold text-ink-subtle">
            Received
          </span>
          <span className="ss-display text-4xl tabular-nums text-ink">
            {side.total.toLocaleString()}
          </span>
        </p>
      </div>

      {side.assets.length === 0 && side.faabIn === 0 ? (
        <p className="mt-3 border-t border-dashed border-line py-2 text-sm text-ink-muted">
          Nothing of value received.
        </p>
      ) : (
        <ul role="list" className="mt-3">
          {side.assets.map((asset) => (
            <li
              key={asset.key}
              className="flex items-center justify-between gap-3 border-b border-line-soft py-2"
            >
              <span className="min-w-0">
                <span className="block truncate text-base font-medium text-ink">
                  {asset.label}
                  {asset.estimated && (
                    <span className="ss-label ml-1.5 align-middle font-semibold text-ink">
                      est.
                    </span>
                  )}
                </span>
                {asset.detail && (
                  <span className="block truncate text-sm text-ink-subtle">{asset.detail}</span>
                )}
              </span>
              {asset.noValue ? (
                // Words, never "n/a" (plan IDP-126).
                <span className="shrink-0 text-sm text-ink-subtle">No market value</span>
              ) : (
                <span className="ss-fig shrink-0 text-base font-bold text-ink">
                  {asset.value.toLocaleString()}
                </span>
              )}
            </li>
          ))}
          {side.faabIn > 0 && (
            <li className="flex items-center justify-between gap-3 border-b border-dashed border-line-soft py-2">
              <span className="text-base font-medium text-ink-muted">FAAB received</span>
              <span className="ss-fig shrink-0 text-base font-bold text-ink-muted">
                ${side.faabIn}
              </span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
