/**
 * Overview sidebar: three stacked panels shown only on the default overview tab.
 * Order (top to bottom): value trend chart, last three positional finishes, and
 * the latest few trades involving the player (minimal, ungraded). Server
 * component; the chart within is the only client piece.
 */

import { ArrowLeftRight } from "lucide-react";
import { Panel } from "@/components/dashboard-panel";
import { TrendChip } from "@/components/trend-chip";
import { ValueTrendChart } from "@/components/player-profile/value-trend-chart";
import { LastThreeFinishes } from "@/components/player-profile/positional-finishes";
import { ProjectionOutlook } from "@/components/player-profile/projection-outlook";
import { MiniTrade } from "@/components/player-profile/mini-trade";
import { LoadFailed } from "@/components/player-profile/load-failed";
import type {
  PositionalFinish,
  ProjectionSummary,
  TrendsRow,
  ValueBand,
  ValuePoint,
} from "@/lib/player-profile";
import type { ReactNode } from "react";
import type { PlayerTrade } from "@/lib/player-trades";
import type { TradePickOutcomes } from "@/lib/pick-outcomes";

export function OverviewSidebar({
  valuePoints,
  windowed,
  valueBands,
  valueBandWindowDays,
  marketSignal,
  latestValue,
  trends,
  sourceDisplay,
  formatDisplay,
  position,
  scoringLabel,
  finishes,
  projectionSummary,
  projectionSourceLabel = "Sleeper",
  valueFailed = false,
  projectionsFailed = false,
  tePremiumBonus = 0,
  trades,
  pickOutcomes,
  focusSleeperId,
  nowMs,
}: {
  valuePoints: ValuePoint[];
  windowed: boolean;
  /** The Market Signals band per day, for the chart. */
  valueBands?: ValueBand[];
  /** The stored Market Signals window the bands were computed over. */
  valueBandWindowDays?: number;
  /** The market signal badge, rendered by the caller. */
  marketSignal?: ReactNode;
  latestValue: number | null;
  trends: TrendsRow | null;
  sourceDisplay: string | null;
  formatDisplay: string;
  position: string;
  scoringLabel: string;
  /** Null when they could not be read. */
  finishes: PositionalFinish[] | null;
  /** The value, its history or its trend could not be read. */
  valueFailed?: boolean;
  projectionsFailed?: boolean;
  projectionSummary: ProjectionSummary;
  /**
   * Whose projections the outlook panel is showing, resolved server side.
   *
   * `sourceDisplay` above is a different thing entirely: it is the VALUE
   * source (KTC, FantasyCalc), which the reader picks. This one is the
   * PROJECTION engine, which an admin switches. Naming them apart matters,
   * because they appear two panels from each other.
   */
  projectionSourceLabel?: string;
  tePremiumBonus?: number;
  /** Null when the trades could not be read. */
  trades: PlayerTrade[] | null;
  /** What each shown trade's used picks became, by transaction id. */
  pickOutcomes?: Map<string, TradePickOutcomes>;
  focusSleeperId: string;
  nowMs: number;
}) {
  const hasProjections =
    projectionSummary.season != null &&
    (projectionSummary.nextGame != null || projectionSummary.upcomingWeeks > 0);
  return (
    <div className="space-y-8">
      {/* 1. Value trend */}
      <Panel
        eyebrow="Market"
        title="Value trend"
        helper={`${formatDisplay}${sourceDisplay ? `, ${sourceDisplay}` : ""}`}
        headingLevel={3}
      >
        {valueFailed ? (
          <LoadFailed what="The value trend" />
        ) : (
          <>
            <div className="mb-3 flex items-end justify-between gap-3">
              <div>
                <p className="ss-label font-semibold text-ink-subtle">
                  Current value
                </p>
                <p className="mt-0.5 font-mono text-3xl font-bold tabular-nums text-ink">
                  {latestValue != null ? latestValue.toLocaleString() : "No value"}
                </p>
              </div>
              {trends?.show_trend_30d && (
                <TrendChip
                  direction={trends.trend_30d as "up" | "down" | "stable" | null}
                  delta={trends.change_30d}
                  deltaPct={trends.change_30d_pct}
                  windowLabel="30-day"
                />
              )}
            </div>
            {marketSignal}
            <ValueTrendChart
              points={valuePoints}
              sourceDisplay={sourceDisplay}
              formatDisplay={formatDisplay}
              windowed={windowed}
              bands={valueBands}
              bandWindowDays={valueBandWindowDays}
            />
          </>
        )}
      </Panel>

      {/* 2. Positional finishes */}
      <Panel
        eyebrow="Production"
        title="Positional finishes"
        helper={`Last 3 seasons, ${scoringLabel} scoring`}
        headingLevel={3}
      >
        <LastThreeFinishes position={position} finishes={finishes} />
      </Panel>

      {/* 3. Projected outlook (only when we hold projections) */}
      {(hasProjections || projectionsFailed) && (
        <Panel
          eyebrow="Outlook"
          title="Projected points"
          helper={`${projectionSourceLabel} projections, ${scoringLabel} scoring`}
          headingLevel={3}
        >
          {projectionsFailed ? (
            <LoadFailed what="Projections" />
          ) : (
            <ProjectionOutlook
              summary={projectionSummary}
              scoringLabel={scoringLabel}
              tePremiumBonus={tePremiumBonus}
            />
          )}
        </Panel>
      )}

      {/* 4. Recent trades */}
      <Panel
        eyebrow="Market"
        title="Recent trades"
        helper="Across synced leagues"
        headingLevel={3}
      >
        {trades === null ? (
          <p role="status" className="text-sm leading-relaxed text-ink-muted">
            Recent trades could not be loaded. Reload the page to try again.
          </p>
        ) : trades.length > 0 ? (
          <div className="space-y-6">
            {trades.map((t, i) => (
              <MiniTrade
                // Position, never the trade's ids: a key reaches the page data,
                // and a transaction id opens a picture that names managers.
                key={i}
                trade={t}
                focusSleeperId={focusSleeperId}
                nowMs={nowMs}
                pickOutcomes={pickOutcomes?.get(t.transactionId)}
              />
            ))}
          </div>
        ) : (
          <div className="flex items-start gap-3">
            <ArrowLeftRight aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
            <p className="text-sm leading-relaxed text-ink-muted">
              No trades in our system include this player yet.
            </p>
          </div>
        )}
      </Panel>
    </div>
  );
}
