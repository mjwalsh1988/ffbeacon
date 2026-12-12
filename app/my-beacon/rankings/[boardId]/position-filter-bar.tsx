"use client";

import { useId } from "react";
import { ListFilter } from "lucide-react";
import { positionNoun } from "@/lib/site";

export type PositionFilter = "all" | string;

/**
 * Quick filters that narrow a multi-position board to a single position,
 * turning it into that positional list without the user maintaining a
 * separate board.
 *
 * Filtering is deliberately read-only. Reordering inside a filtered subset is
 * ambiguous: moving your QB3 "up one" says nothing about where he belongs in
 * the overall order, so we show the positional view and keep edits on the full
 * board. Filters are single-select toggle buttons in a joined .ss-seg row, matching
 * the filter rows elsewhere on the site.
 */
export function PositionFilterBar({
  positions,
  counts,
  active,
  totalCount,
  visibleCount,
  listId,
  onChange,
}: {
  positions: readonly string[];
  counts: Map<string, number>;
  active: PositionFilter;
  totalCount: number;
  visibleCount: number;
  /** Id of the list these chips filter, for aria-controls. */
  listId: string;
  onChange: (next: PositionFilter) => void;
}) {
  const headingId = useId();
  // The explanation lives once on the group rather than on every chip, so
  // arrowing across them does not repeat it every time.
  const descId = useId();
  const isFiltered = active !== "all";

  return (
    <section aria-labelledby={headingId} className="border-t border-line pt-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 id={headingId} className="flex items-center gap-2 text-base font-bold text-ink">
          <ListFilter aria-hidden="true" className="h-4 w-4" />
          View by position
        </h3>
        <div
          role="group"
          aria-label="Filter the board by position"
          aria-describedby={descId}
          className="flex flex-wrap items-center pl-0.5"
        >
          <button
            type="button"
            onClick={() => onChange("all")}
            aria-pressed={active === "all"}
            aria-controls={listId}
            aria-label={`Show all positions, ${totalCount} player${totalCount === 1 ? "" : "s"}`}
            className="ss-seg gap-1.5"
          >
            <span>All</span>
            <span className="ss-fig text-[11px]">{totalCount}</span>
          </button>

          {positions.map((pos) => {
            const count = counts.get(pos) ?? 0;
            const isOn = active === pos;
            return (
              <button
                key={pos}
                type="button"
                onClick={() => onChange(pos)}
                aria-pressed={isOn}
                aria-controls={listId}
                aria-label={`Show ${positionNoun(pos, "plural")} only, ${count} player${count === 1 ? "" : "s"}`}
                className="ss-seg -ml-0.5 gap-1.5"
              >
                <span>{pos}</span>
                <span className="ss-fig text-[11px]">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Names only what filtering actually turns off. Adding, importing, and
          the tier controls above stay live in this view. */}
      <p id={descId} className="mt-2 text-sm text-ink-muted">
        {isFiltered
          ? `Showing your ${visibleCount} ranked ${positionNoun(active, visibleCount === 1 ? "singular" : "plural")} of ${totalCount} players, in board order. Reordering, tier lines and removing are off here. Choose All to edit the board.`
          : "Each player shows their overall rank and their rank at their position. Pick a position to see just that list."}
      </p>
    </section>
  );
}
