import { memo } from "react";
import { DataTable, linePath, makeScale, Td, Th } from "@/components/chart-kit";
import { beatCountWords, beatIt, type WeeklyBeat } from "@/lib/mock-draft/weekly-beats";
import { TableDisclosure } from "./table-disclosure";

/**
 * Each game of a season as a line over and under his projection (design spec 3, P7).
 * BeatLine is the small one beside a beat rate: no labels, hidden from screen readers,
 * because the player card has all of it in words and a table. BeatChart is that one.
 */

/** A game under this many points off still has room to show above the rule. */
const SMALLEST_SPAN = 8;

interface Drawn {
  rule: number;
  /** One path for each run of games with no gap in it. */
  paths: string[];
  /** The weeks he was projected for and missed. */
  missed: number[];
  last: { x: number; y: number; beat: boolean } | null;
}

function draw(weekly: readonly WeeklyBeat[], width: number, height: number, pad: number): Drawn {
  const most = Math.max(SMALLEST_SPAN, ...weekly.map((week) => (typeof week === "number" ? Math.abs(week) : 0)));
  const x = makeScale(0, Math.max(1, weekly.length - 1), pad, width - pad);
  const y = makeScale(-most, most, height - pad, pad);
  const runs: { x: number; y: number }[][] = [[]];
  const missed: number[] = [];
  let last: Drawn["last"] = null;
  weekly.forEach((week, index) => {
    if (typeof week === "number") {
      const point = { x: x(index), y: y(week) };
      runs[runs.length - 1].push(point);
      last = { ...point, beat: beatIt(week) };
      return;
    }
    if (week === "out") missed.push(x(index));
    // A bye does not break the line. A game he missed does.
    if (week === "out" && runs[runs.length - 1].length > 0) runs.push([]);
  });
  return { rule: y(0), paths: runs.filter((run) => run.length > 0).map(linePath), missed, last };
}

const hasLine = (weekly: readonly WeeklyBeat[] | undefined): weekly is readonly WeeklyBeat[] =>
  weekly !== undefined && weekly.filter((week) => typeof week === "number").length > 1;

const SIZES = { row: [64, 20], card: [120, 32] } as const;

/** Nothing for a rookie, or with fewer than two games to join up. */
export const BeatLine = memo(function BeatLine({
  weekly,
  size = "row",
  className = "",
}: {
  weekly: readonly WeeklyBeat[] | undefined;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  if (!hasLine(weekly)) return null;
  const [width, height] = SIZES[size];
  const { rule, paths, missed, last } = draw(weekly, width, height, 3);
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={`shrink-0 ${className}`}
      data-beat-line=""
    >
      <path d={`M0,${rule}H${width}`} className="stroke-line" strokeWidth="1" />
      {missed.map((x) => (
        <path key={x} d={`M${x},${rule - 3}V${rule + 3}`} className="stroke-ink-subtle" strokeWidth="1" />
      ))}
      {paths.map((d) => (
        <path key={d} d={d} fill="none" className="stroke-ink" strokeWidth="1.5" strokeLinejoin="round" />
      ))}
      {last && (
        <rect
          x={last.x - 2.5}
          y={last.y - 2.5}
          width="5"
          height="5"
          className={last.beat ? "fill-lamp stroke-ink" : "fill-ground stroke-ink"}
          strokeWidth="1"
        />
      )}
    </svg>
  );
});

const weekWords = (week: WeeklyBeat): string =>
  week === null
    ? "Not graded"
    : week === "out"
      ? "Did not play"
      : week === 0
        ? "Even with it"
        : `${Math.abs(week).toFixed(1)} ${week > 0 ? "over" : "under"}`;

/** What the line shows and the sentence beside it does not. */
function lineWords(weekly: readonly WeeklyBeat[]): string {
  const games = weekly.flatMap((beat, index) => (typeof beat === "number" ? [{ beat, week: index + 1 }] : []));
  const best = games.reduce((most, game) => (game.beat > most.beat ? game : most));
  const worst = games.reduce((least, game) => (game.beat < least.beat ? game : least));
  const words = ({ beat, week }: (typeof games)[number]) => `week ${week}, ${weekWords(beat).toLowerCase()}`;
  return `Week by week line. Best was ${words(best)}. Worst was ${words(worst)}.`;
}

const CHART = { width: 600, height: 96 };

/** The whole season, for the player card. */
export function BeatChart({ season, weekly }: { season: number; weekly: readonly WeeklyBeat[] | undefined }) {
  if (!hasLine(weekly)) return null;
  const { rule, paths, missed, last } = draw(weekly, CHART.width, CHART.height, 6);
  return (
    <div>
      <p className="text-sm text-ink-muted">
        {beatCountWords(season, weekly)} The flat rule is his projection.
      </p>
      <div role="img" aria-label={lineWords(weekly)} className="mt-3">
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox={`0 0 ${CHART.width} ${CHART.height}`}
          preserveAspectRatio="none"
          className="block h-24 w-full"
        >
          <path d={`M0,${rule}H${CHART.width}`} className="stroke-line" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          {missed.map((x) => (
            <path
              key={x}
              d={`M${x},${rule - 8}V${rule + 8}`}
              className="stroke-ink-subtle"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {paths.map((d) => (
            <path
              key={d}
              d={d}
              fill="none"
              className="stroke-ink"
              strokeWidth="2.5"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {last && (
            // A point drawn as a zero length line keeps its shape while the chart stretches.
            <path
              d={`M${last.x},${last.y}h0`}
              className={last.beat ? "stroke-lamp" : "stroke-flare"}
              strokeWidth="10"
              strokeLinecap="square"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        <div aria-hidden="true" className="ss-fig flex justify-between text-[11px] text-ink-muted">
          <span>Week 1</span>
          <span>{`Week ${weekly.length}`}</span>
        </div>
      </div>
      <TableDisclosure label="points over and under his projection">
        <DataTable
          caption={`Points over or under his projection in each week of ${season}`}
          head={
            <>
              <Th numeric>Week</Th>
              <Th numeric>Against his projection</Th>
            </>
          }
        >
          {weekly.map((week, index) => (
            <tr key={index}>
              <Td numeric>{index + 1}</Td>
              <Td numeric>{weekWords(week)}</Td>
            </tr>
          ))}
        </DataTable>
      </TableDisclosure>
    </div>
  );
}
