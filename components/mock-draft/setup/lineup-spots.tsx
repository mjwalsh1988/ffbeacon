"use client";

import { useEffect, useRef } from "react";
import { LINEUP_SLOT_KEYS, type LineupSlotKey, type LineupSlots } from "@/lib/mock-draft/types";

/**
 * The starting lineup as one row of cells in the position colors (design spec 3, P16). A
 * spot that is added drops in. The list of steppers under it has every count, so the row
 * is decoration. `compact` is for a row that only reports: smaller cells on a phone.
 */

const CELLS: Record<LineupSlotKey, { letters: string; look: string }> = {
  QB: { letters: "QB", look: "border-ink bg-ink text-ground" },
  RB: { letters: "RB", look: "border-ink bg-violet text-on-violet" },
  WR: { letters: "WR", look: "border-ink bg-wash text-ink" },
  TE: { letters: "TE", look: "border-lamp bg-lamp text-on-lamp" },
  FLEX: { letters: "FLX", look: "border-line text-ink" },
  SUPER_FLEX: { letters: "SF", look: "border-dashed border-ink text-ink" },
  K: { letters: "K", look: "border-line bg-wash text-ink" },
  DEF: { letters: "DEF", look: "border-line bg-wash text-ink" },
};

export function LineupSpots({ lineup, compact = false }: { lineup: LineupSlots; compact?: boolean }) {
  const before = useRef(lineup);
  useEffect(() => {
    before.current = lineup;
  }, [lineup]);
  const spots = LINEUP_SLOT_KEYS.flatMap((slot) =>
    Array.from({ length: lineup[slot] }, (_, index) => ({ slot, index, added: index >= before.current[slot] })),
  );
  return (
    <div aria-hidden="true" className={`flex flex-wrap ${compact ? "gap-[3px] sm:gap-1.5" : "min-h-9 gap-1.5"}`}>
      {spots.map(({ slot, index, added }) => (
        <span
          key={`${slot}-${index}`}
          className={`ss-fig flex items-center justify-center border text-xs font-semibold ${
            compact ? "h-6 min-w-[22px] px-0.5 sm:h-9 sm:min-w-11 sm:px-1.5" : "h-9 min-w-11 px-1.5"
          } ${CELLS[slot].look} ${added ? "md-cell-in" : ""}`}
        >
          {CELLS[slot].letters}
        </span>
      ))}
    </div>
  );
}
