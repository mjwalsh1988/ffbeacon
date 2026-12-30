/**
 * The Head to head table, generalized from a two-player comparison to two to
 * eight players.
 *
 * Every row still comes from the single METRICS registry
 * (lib/breakdown/metrics.ts), and every cell's "Best" badge and weight comes
 * straight off the active lens's GroupEdge (the same contributions the meter
 * and the contribution chart render), so the table can never disagree with the
 * numbers above it.
 *
 * Two layouts render from the same computed rows, and only one is ever in the
 * accessibility tree at a time (the other is `hidden`, not merely scrolled out
 * of view):
 *
 * - At sm and up: a real <table>, following the pattern stats-compare.tsx
 *   already established for the Stats tab's own N-column comparison. The
 *   category is a th scope="row", each player is a th scope="col", a text
 *   "Best" badge marks the top cell (never color alone, and every tied cell
 *   is badged), and the whole table sits in its own horizontal-scroll region
 *   (tabIndex 0, role="region", an accessible name) so every column stays
 *   reachable at any width up to eight players.
 * - Below sm: each row collapses to the category label followed by a 2-up
 *   grid of cells, one per player, wrapping to more rows as the player count
 *   grows past two. Every cell names its player, its value and its "Best"
 *   badge directly (no reliance on column position or color alone), which is
 *   what makes the collapse legible without the header row a wide table gets.
 */

import { BeaconValue } from "@/components/beacon-value-icon";
import { METRICS, type MetricSide } from "@/lib/breakdown/metrics";
import type { GroupEdge } from "@/lib/beacon-breakdown";
import { notPlayingWords } from "@/lib/injury-reserve";
import { InProgressMark } from "./in-progress-mark";

export function BreakdownTable({
  sides,
  edge,
  valueIsBeacon,
}: {
  /** One entry per player, in the same order as `edge.sides`. */
  sides: MetricSide[];
  /** The active lens's group edge: supplies each cell's weight and "Best" badge. */
  edge: GroupEdge;
  /** True when the value row should carry the FF Beacon mark. */
  valueIsBeacon: boolean;
}) {
  const names = sides.map((s) => s.player.name);

  const rows = METRICS.map((metric) => {
    const cells = sides.map((side, i) => {
      const contribution = edge.sides[i]?.contributions.find((c) => c.key === metric.key);
      return {
        display: metric.display(side, edge.lens),
        note: metric.note?.(side, edge.lens),
        mark: metric.mark?.(side),
        isBest: contribution?.isBest ?? false,
        // The row can count for the others and not for a player who is not
        // playing (lib/breakdown/metrics.ts), so his cell says so itself.
        notCounted:
          metric.key === "opportunity" &&
          !contribution &&
          notPlayingWords(side.player.injuryStatus) !== null &&
          edge.sides.some((s) => s.contributions.some((c) => c.key === metric.key)),
      };
    });
    // Renormalized weight can differ slightly per side (each side renormalizes
    // over the metrics that resolved for it), so the row header shows the
    // largest one as a representative figure rather than picking a side.
    const weight = edge.sides.reduce((max, s) => {
      const w = s.contributions.find((c) => c.key === metric.key)?.weight ?? 0;
      return Math.max(max, w);
    }, 0);
    const hasData = cells.some((c) => c.display !== "-");
    const resolvedCells = cells.filter((c) => c.display !== "-");
    const isEven = weight > 0 && resolvedCells.length > 1 && resolvedCells.every((c) => c.isBest);
    return { metric, cells, weight, hasData, isEven };
  }).filter((row) => row.weight > 0 || row.hasData);

  return (
    <>
      {/* Desktop / wide layout: a real table, sm and up. Hidden below sm so
          the collapsed list is the only copy of this data in the
          accessibility tree on a phone. */}
      <div
        tabIndex={0}
        role="region"
        aria-label={`Category comparison for ${names.join(", ")}, scrollable`}
        className="ss-scroll hidden overflow-x-auto sm:block"
      >
        <table className="ss-table w-max min-w-full sm:w-full">
          <caption className="sr-only">
            Category-by-category comparison of {names.join(", ")}
          </caption>
          <thead>
            <tr>
              <th scope="col">Category</th>
              {names.map((name) => (
                <th
                  key={name}
                  scope="col"
                  className="max-w-[10rem] truncate"
                  title={name}
                >
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ metric, cells, weight, hasData, isEven }) => (
              <tr key={metric.key}>
                <th scope="row" className="align-top font-medium text-ink">
                  {metric.label}
                  <p className="mt-0.5 max-w-[14rem] whitespace-normal text-[11px] font-normal leading-snug text-ink-subtle">
                    {metric.help}
                  </p>
                  {weight > 0 ? (
                    <p className="ss-label mt-1 font-semibold text-ink">
                      Counts {Math.round(weight * 100)}%
                      <span className="sr-only"> toward the verdict for this lens</span>
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                      Context only<span className="sr-only">, not counted toward the verdict</span>
                    </p>
                  )}
                  {!hasData && (
                    <p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                      No data
                    </p>
                  )}
                  {hasData && isEven && (
                    <p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                      Even
                    </p>
                  )}
                </th>
                {cells.map((cell, i) => (
                  <td key={names[i]} className="align-top">
                    <Cell
                      playerName={names[i]}
                      display={cell.display}
                      note={cell.note}
                      mark={cell.mark}
                      isBest={cell.isBest && !isEven}
                      notCounted={cell.notCounted}
                      valueIsBeacon={Boolean(metric.isBeaconValue) && valueIsBeacon}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phone layout: below sm. Each category collapses to its label
          followed by a 2-up grid of cells (one per player), wrapping to more
          rows as the player count grows past two. Hidden at sm and up so it
          never duplicates the table above in the accessibility tree. */}
      <div className="border-t border-line-soft sm:hidden">
        {rows.map(({ metric, cells, weight, hasData, isEven }) => (
          <div key={metric.key} className="border-b border-line-soft py-4">
            <p className="text-sm font-bold text-ink">{metric.label}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-ink-subtle">{metric.help}</p>
            {weight > 0 ? (
              <p className="ss-label mt-1 font-semibold text-ink">
                Counts {Math.round(weight * 100)}%
                <span className="sr-only"> toward the verdict for this lens</span>
              </p>
            ) : (
              <p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                Context only<span className="sr-only">, not counted toward the verdict</span>
              </p>
            )}
            {!hasData && (
              <p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                No data
              </p>
            )}
            {hasData && isEven && (
              <p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                Even
              </p>
            )}
            <div className="mt-2 grid grid-cols-2 gap-2">
              {cells.map((cell, i) => (
                <MobileCell
                  key={names[i]}
                  playerName={names[i]}
                  display={cell.display}
                  note={cell.note}
                  mark={cell.mark}
                  isBest={cell.isBest && !isEven}
                  notCounted={cell.notCounted}
                  valueIsBeacon={Boolean(metric.isBeaconValue) && valueIsBeacon}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/**
 * A cell's figure, with its mark (if any) hung off the top right corner. The
 * mark is positioned out of the flow, so the row is the same size either way.
 */
function Figure({
  display,
  mark,
  isBest,
  showBeacon,
}: {
  display: string;
  mark?: string;
  isBest: boolean;
  showBeacon: boolean;
}) {
  return (
    <div className="relative w-fit">
      <p className={`ss-fig text-[15px] text-ink ${isBest ? "font-bold" : "font-semibold"}`}>
        {showBeacon ? <BeaconValue show>{display}</BeaconValue> : display}
      </p>
      {/* No margin: the 12px mark is exactly the room the last column's
          padding leaves, and the glyph carries its own side bearing. */}
      {mark && <InProgressMark description={mark} className="absolute -top-1 left-full" />}
    </div>
  );
}

/** The row header's own words for a figure that does not count, on one cell. */
function NotCounted() {
  return (
    <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
      Context only<span className="sr-only">, not counted toward the verdict</span>
    </p>
  );
}

function Cell({
  playerName,
  display,
  note,
  mark,
  isBest,
  notCounted,
  valueIsBeacon,
}: {
  playerName: string;
  display: string;
  note?: string;
  mark?: string;
  isBest: boolean;
  notCounted: boolean;
  valueIsBeacon: boolean;
}) {
  const showBeacon = valueIsBeacon && display !== "-";
  return (
    <div className="flex min-w-[6rem] flex-col gap-1">
      {/* Screen-reader label so each value is attributed to its player. */}
      <span className="sr-only">
        {playerName}
        :{" "}
      </span>
      <Figure display={display} mark={mark} isBest={isBest} showBeacon={showBeacon} />
      {isBest && (
        <span className="ss-tag ss-tag-ink inline-flex w-fit items-center gap-1">
          <span aria-hidden="true">&#9670;</span> Best
        </span>
      )}
      {note && <p className="text-[11px] text-ink-subtle">{note}</p>}
      {notCounted && <NotCounted />}
    </div>
  );
}

function MobileCell({
  playerName,
  display,
  note,
  mark,
  isBest,
  notCounted,
  valueIsBeacon,
}: {
  playerName: string;
  display: string;
  note?: string;
  mark?: string;
  isBest: boolean;
  notCounted: boolean;
  valueIsBeacon: boolean;
}) {
  const showBeacon = valueIsBeacon && display !== "-";
  return (
    <div
      className={`flex min-h-[3.25rem] flex-col gap-1 pt-2 ${
        "border-t border-line-soft"
      }`}
    >
      {/* The player name is real, visible text here (not sr-only): on a
          phone there is no header row to attribute a cell to a player by
          column, so the name has to live in the cell itself. */}
      <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-ink-subtle" title={playerName}>
        {playerName}
      </p>
      <Figure display={display} mark={mark} isBest={isBest} showBeacon={showBeacon} />
      {isBest && (
        <span className="ss-tag ss-tag-ink inline-flex w-fit items-center gap-1">
          <span aria-hidden="true">&#9670;</span> Best
        </span>
      )}
      {note && <p className="text-[11px] text-ink-subtle">{note}</p>}
      {notCounted && <NotCounted />}
    </div>
  );
}
