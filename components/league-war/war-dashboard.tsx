"use client";

/**
 * The Positional WAR dashboard: two charts and a player table, driven by one
 * position filter.
 *
 * WHY THE STATE LIVES HERE. The line chart, the scatterplot and the table all
 * answer questions about the same set of players, so a reader who decides
 * kickers are not the point should say it once. Three independent filters
 * would let the three surfaces show three different populations while looking
 * like one view, which is the failure mode a dashboard exists to avoid.
 *
 * EACH CHART IS role="img" WITH ITS SUMMARY AS ITS NAME, and the numbers it
 * draws sit in a short table under a disclosure right below it, per the
 * site-wide chart rule. The full player table further down stays the place to
 * sort, search and download; the disclosure tables are just what each picture
 * plots, so a reader never has to leave the chart to check it.
 *
 * Layout: side by side from xl, stacked below it. Two line charts at half a
 * laptop's width are unreadable, and this is exactly the breakpoint the League
 * Pulse overview already splits its own two-column layout at.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { POSITION_SERIES } from "@/components/chart-kit";
import { SeriesToggleLegend, type SeriesToggleItem } from "@/components/chart-kit-legend";
import { flattenWarRows, type WarDashboardPosition } from "@/lib/positional-war/table";
import { defaultVisiblePositions, type WarAxisMode } from "@/lib/positional-war/chart-geometry";
import { describeTrend, buildScatterGeometry } from "@/lib/positional-war/scatter-geometry";
import {
  describeTierScale,
  WAR_TIERS,
  WAR_TIER_LABEL,
  WAR_TIER_MEANING,
  type WarTierScale,
} from "@/lib/positional-war/tiers";
import type { PulsePosition } from "@/lib/power-pulse/types";
import { PositionalWarChart } from "./positional-war-chart";
import { WarScatterChart } from "./war-scatter-chart";
import { WarPlayerTable } from "./war-player-table";
import { DataTable, Td, Th } from "@/components/chart-kit";
import { buildLegendHeadline } from "./summary";

/**
 * Geometry dimensions used only to work out the trend sentence on the server
 * side of the render. The real chart measures its own container; this fit is
 * scale-invariant (a least-squares slope on the DATA, not on pixels), so any
 * box gives the same r squared.
 */
const TREND_PROBE = { width: 640, height: 360, padding: { t: 14, r: 18, b: 34, l: 42 } };

export function WarDashboard({
  positions,
  axisMode,
  maxRank,
  tierScale,
  chartSummary,
  leagueName,
  sourceDisplay,
  formatDisplay,
  group = "offense",
  headingLevel = 3,
}: {
  positions: WarDashboardPosition[];
  axisMode: WarAxisMode;
  maxRank: number;
  tierScale: WarTierScale | null;
  /** The spoken conclusion for the line chart, built server-side in summary.ts. */
  chartSummary: string;
  leagueName: string;
  sourceDisplay: string;
  formatDisplay: string;
  /**
   * Which chart this is (plan R-10, IDP-309). The page draws offense and, once
   * the IDP switch has produced defensive curves, a second dashboard for
   * defense. The defense one has no trade-value scatterplot: no value source
   * prices a defender, so every dot would be missing.
   */
  group?: "offense" | "defense";
  /**
   * The level of this dashboard's own headings. 3 when it is the only one under
   * the panel's h2; 4 when the panel wraps each group under an h3 of its own,
   * so the outline never skips a level.
   */
  headingLevel?: 3 | 4;
}) {
  const H = headingLevel === 4 ? "h4" : "h3";
  const isDefense = group === "defense";
  const plottable = useMemo(() => positions.filter((p) => p.curve.length > 0), [positions]);

  const [visible, setVisible] = useState<Set<PulsePosition>>(() =>
    defaultVisiblePositions(plottable),
  );

  const toggle = (position: PulsePosition) => {
    setVisible((prev) => {
      const next = new Set(prev);
      if (next.has(position)) next.delete(position);
      else next.add(position);
      return next;
    });
  };

  const allRows = useMemo(() => flattenWarRows(plottable), [plottable]);
  const visibleRows = useMemo(
    () => allRows.filter((row) => visible.has(row.position)),
    [allRows, visible],
  );

  const legendItems: SeriesToggleItem[] = plottable.map((curve) => ({
    id: curve.position,
    style: POSITION_SERIES[curve.position],
    label: curve.position,
    headline: buildLegendHeadline(curve),
    pressed: visible.has(curve.position),
  }));

  // The trend sentence and the omitted count, computed from the same pure
  // geometry the scatter component draws, so the prose and the picture cannot
  // disagree about how many players are plotted.
  // The table rows run to the last starter; the pictures stop at maxRank, and a
  // picture's own numbers are the ones it draws.
  const plottedRows = useMemo(
    () => visibleRows.filter((row) => row.positionRank <= maxRank),
    [visibleRows, maxRank],
  );

  const scatterFacts = useMemo(() => {
    const geometry = buildScatterGeometry({ rows: plottedRows, ...TREND_PROBE });
    return { trend: describeTrend(geometry.trend), omitted: geometry.omittedCount, plotted: geometry.points.length };
  }, [plottedRows]);

  const activeList =
    visible.size === 0
      ? "none"
      : plottable
          .filter((p) => visible.has(p.position))
          .map((p) => p.position)
          .join(", ");

  return (
    <div className="space-y-6">
      <div>
        <H className="text-[18px] font-bold text-ink">Positions</H>
        <p className="mt-1 text-sm leading-relaxed text-ink-muted">
          {isDefense ? "One filter for the chart and the table." : "One filter for both charts and the table."}{" "}
          Currently showing {activeList}.
        </p>
        <div className="mt-3">
          <SeriesToggleLegend items={legendItems} onToggle={(id) => toggle(id as PulsePosition)} />
        </div>
      </div>

      {visible.size === 0 ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          Every position is hidden. Turn one back on above to see the charts and the table.
        </p>
      ) : (
        <>
          <div className={isDefense ? "grid gap-8" : "grid gap-8 xl:grid-cols-2"}>
            <figure className="min-w-0">
              <figcaption>
                <H className="text-[18px] font-bold text-ink">Wins over replacement</H>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                  How much each position drops off. A steep line runs out fast; a flat one means the
                  next player down is nearly as good.
                </p>
              </figcaption>
              <div className="mt-4">
                <PositionalWarChart
                  curves={plottable}
                  axisMode={axisMode}
                  maxRank={maxRank}
                  visible={visible}
                  onToggleSeries={toggle}
                  legend={false}
                  summary={chartSummary}
                />
              </div>
              <ChartDisclosure label="View the numbers behind this chart">
                <DataTable
                  caption={`Wins over replacement by position rank, the top ${maxRank} and every starter, for the positions showing`}
                  head={
                    <>
                      <Th>Pos</Th>
                      <Th numeric>Rank</Th>
                      <Th>Player</Th>
                      <Th numeric>Wins over replacement</Th>
                    </>
                  }
                >
                  {visibleRows.map((row) => (
                    <tr key={row.playerId}>
                      <Td>{row.position}</Td>
                      <Td numeric>{row.positionRank}</Td>
                      <th scope="row" className="text-left font-medium text-ink">
                        {row.name}
                      </th>
                      <Td numeric>{row.war.toFixed(2)}</Td>
                    </tr>
                  ))}
                </DataTable>
              </ChartDisclosure>
            </figure>

            {isDefense ? (
              <p className="text-sm leading-relaxed text-ink-muted">
                There is no trade value chart for defensive players. No value source prices
                them, so every point would be missing. Their wins over replacement are in the
                chart above and the table below.
              </p>
            ) : (
            <figure className="min-w-0">
              <figcaption>
                <H className="text-[18px] font-bold text-ink">Trade value against wins</H>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                  What the market charges, against what a player is worth in this league. Value from{" "}
                  {sourceDisplay} at {formatDisplay}.
                </p>
              </figcaption>
              <div className="mt-4">
                <WarScatterChart
                  rows={plottedRows}
                  summary={`One dot per player, ${scatterFacts.plotted} plotted. Left to right is trade value, bottom to top is wins over replacement. A player high and to the left wins games and costs little.`}
                />
              </div>
              <ChartDisclosure label="View the numbers behind this chart">
                <DataTable
                  caption={`Trade value from ${sourceDisplay} against wins over replacement, for every plotted player`}
                  head={
                    <>
                      <Th>Player</Th>
                      <Th>Pos</Th>
                      <Th numeric>Trade value</Th>
                      <Th numeric>Wins over replacement</Th>
                    </>
                  }
                >
                  {plottedRows
                    .filter((row) => row.tradeValue !== null)
                    .map((row) => (
                      <tr key={row.playerId}>
                        <th scope="row" className="text-left font-medium text-ink">
                          {row.name}
                        </th>
                        <Td>{row.position}</Td>
                        <Td numeric>{Math.round(row.tradeValue as number)}</Td>
                        <Td numeric>{row.war.toFixed(2)}</Td>
                      </tr>
                    ))}
                </DataTable>
              </ChartDisclosure>
              {scatterFacts.trend && (
                <p className="mt-2 text-sm leading-relaxed text-ink-subtle">{scatterFacts.trend}</p>
              )}
              {scatterFacts.omitted > 0 && (
                <p className="mt-2 text-sm leading-relaxed text-ink-subtle">
                  {scatterFacts.omitted} {scatterFacts.omitted === 1 ? "player has" : "players have"}{" "}
                  no current value from {sourceDisplay}, so {scatterFacts.omitted === 1 ? "he is" : "they are"}{" "}
                  not plotted here. {scatterFacts.omitted === 1 ? "He is" : "They are"} still in the
                  table below.
                </p>
              )}
            </figure>
            )}
          </div>

          <div>
            <H className="text-[18px] font-bold text-ink">Player table</H>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">{describeTierScale(tierScale)}</p>
            <div className="mt-4">
              <WarPlayerTable
                rows={allRows}
                positions={visible}
                leagueName={leagueName}
                sourceDisplay={sourceDisplay}
                group={group}
              />
            </div>
            <dl className="mt-6 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              {WAR_TIERS.map((tier) => (
                <div key={tier} className="flex flex-wrap items-baseline gap-x-2">
                  <dt className="font-semibold text-ink">{WAR_TIER_LABEL[tier]}</dt>
                  <dd className="text-ink-muted">{WAR_TIER_MEANING[tier]}</dd>
                </div>
              ))}
            </dl>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * A chart's numbers under a native disclosure, with a 44 px summary target.
 *
 * The table is rendered only while the disclosure is open. It runs to the last
 * starter, which in the largest league is over a thousand rows.
 */
function ChartDisclosure({ label, children }: { label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  // A reader can open it before the page has hydrated, and that toggle is not
  // heard.
  useEffect(() => {
    if (ref.current?.open) setOpen(true);
  }, []);
  return (
    <details ref={ref} className="mt-4" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus">
        {label}
      </summary>
      {/* Focusable with a name, so a keyboard can scroll it. */}
      <div
        tabIndex={0}
        role="region"
        aria-label={`${label}, scrollable`}
        className="mt-2 max-h-80 overflow-auto focus-visible:outline focus-visible:outline-3 focus-visible:outline-focus"
      >
        {open ? children : null}
      </div>
    </details>
  );
}
