import { memo } from "react";
import type { PoolFilter } from "@/lib/mock-draft/orderings";
import type { PositionSupply } from "@/lib/mock-draft/starter-need";
import { SUPPLY_WORDS, goodLeftWords, openSpotWords, supplyLevel, type SupplyLevel } from "@/lib/mock-draft/supply-level";
import { positionNoun } from "@/lib/site";

const LOOK: Partial<Record<SupplyLevel, string>> = {
  thin: "border-l-lamp",
  last: "border-l-flare",
  none: "border-l-flare",
};
const TAG: Partial<Record<SupplyLevel, string>> = { thin: "ss-tag ss-tag-lamp", last: "ss-tag ss-tag-flare", none: "ss-tag ss-tag-flare" };

/** What the group is called, which says what pressing one does. */
export const SUPPLY_LABEL = "Good starters left. Press one to show only that position.";

/**
 * How many good players are left at each position beside the starting spots still open
 * (design spec 3, 3A.2). Pressing one shows only that position, and again shows everyone.
 * The room speaks a warning once, so nothing here is a live region.
 */
export const SupplyStrip = memo(function SupplyStrip({
  supply,
  filter,
  onFilter,
  narrow = false,
}: {
  supply: readonly PositionSupply[];
  filter: PoolFilter;
  onFilter: (filter: PoolFilter) => void;
  /** In the tray, where there is never room for four across. */
  narrow?: boolean;
}) {
  if (supply.length === 0) return null;
  // Where a button is narrow its words wrap. Both lines are kept, so a position running thin
  // does not push the list down.
  const wide = (look: string) => (narrow ? "" : look);
  return (
    <div>
      <div role="group" aria-label={SUPPLY_LABEL} className={`grid grid-cols-2 gap-2 ${narrow ? "" : "sm:grid-cols-4"}`}>
        {supply.map((one) => {
          const level = supplyLevel(one);
          const pressed = filter === one.position;
          const share = Math.min(1, one.good / Math.max(1, one.started));
          return (
            <button
              key={one.position}
              type="button"
              aria-pressed={pressed}
              onClick={() => onFilter(pressed ? "ALL" : one.position)}
              // Filled when pressed, as the chips are. The outline is left for keyboard focus.
              className={`min-h-11 border border-l-4 border-line p-2 text-left ${LOOK[level] ?? ""} ${pressed ? "bg-ink text-ground" : "text-ink hover:bg-wash"}`}
            >
              <span className={`flex min-h-[55px] flex-wrap content-start items-center justify-between gap-x-2 gap-y-1 ${wide("xl:min-h-0")}`}>
                <span className="ss-display text-xl">
                  {one.position}
                  <span className="sr-only">{` ${positionNoun(one.position, "plural")}, `}</span>
                </span>
                <span className={TAG[level] ?? `text-xs ${pressed ? "" : "text-ink-muted"}`}>{SUPPLY_WORDS[level]}</span>
              </span>
              <span aria-hidden="true" className="my-1.5 block h-1.5 border-b border-line-soft">
                <span
                  className={`block h-full origin-left duration-200 motion-safe:transition-transform ${pressed ? "bg-ground" : "bg-violet-ink"}`}
                  style={{ transform: `scaleX(${share.toFixed(3)})` }}
                />
              </span>
              <span className={`block min-h-[39px] text-xs ${wide("xl:min-h-0")}`}>
                <span className="sr-only">, </span>
                {`${goodLeftWords(one.good)}, ${openSpotWords(one.owed)}`}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-1 text-xs text-ink-muted">
        Good starters left, beside the spots teams still have to fill. Flex spots are not counted, and superflex counts as a quarterback spot.
      </p>
    </div>
  );
});
