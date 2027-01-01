"use client";

import { useRef } from "react";
import type { RosterSpot } from "@/lib/mock-draft/roster";
import type { SlotLabel } from "@/lib/on-the-clock/recommend";

/** The fill of a taken spot, matching the position tags. */
const FILLS: Record<string, string> = {
  QB: "border-ink bg-ink text-ground",
  // The reader's own heading is violet too, so the cell has an edge and a center of its own.
  RB: "border-ink bg-violet text-on-violet",
  WR: "border-ink bg-wash text-ink",
  TE: "border-lamp bg-lamp text-on-lamp",
};
const OTHER_FILL = "border-line bg-wash text-ink";
const OPEN = "border-dashed border-line text-ink-subtle";

/**
 * A lineup as a row of small cells in lineup order, filled in the color of the position
 * that took the spot and dashed while it is open. The roster itself is listed beside it,
 * so the row is decoration.
 */
export function LineupRow({ starters, className = "" }: { starters: readonly RosterSpot[]; className?: string }) {
  return (
    <span aria-hidden="true" className={`flex flex-wrap gap-1 ${className}`}>
      {starters.map((spot, index) => (
        <span
          key={index}
          className={`flex h-4 w-4 items-center justify-center border ${spot.player ? (FILLS[spot.player.position] ?? OTHER_FILL) : OPEN}`}
        >
          {spot.player?.position === "RB" && <span className="h-2 w-2 bg-on-violet" />}
        </span>
      ))}
    </span>
  );
}

const LETTERS: Record<SlotLabel, string> = {
  QB: "QB",
  RB: "RB",
  WR: "WR",
  TE: "TE",
  FLEX: "FLX",
  SUPER_FLEX: "SF",
  K: "K",
  DEF: "DEF",
};

/** More cells than this are too narrow for their letters in the room's side column. */
const ONE_ROW = 10;

/**
 * The same row big enough to hold each spot's letters. A spot that fills after the row is
 * on screen drops in. The cells share the width, in one row or in two even ones, so no spot is
 * left alone on a second line. `markIndex` is the spot a player would take: it blinks three times.
 */
export function LineupCells({
  starters,
  markIndex = null,
  className = "",
}: {
  starters: readonly RosterSpot[];
  markIndex?: number | null;
  className?: string;
}) {
  const atFirst = useRef(new Set(starters.flatMap((spot) => (spot.player ? [spot.player.entryId] : []))));
  const columns = starters.length > ONE_ROW ? Math.ceil(starters.length / 2) : starters.length;
  return (
    <span
      aria-hidden="true"
      className={`grid gap-1 ${className}`}
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 2.5rem))` }}
    >
      {starters.map(({ slot, player }, index) => {
        const look = player ? (FILLS[player.position] ?? OTHER_FILL) : OPEN;
        const moves =
          index === markIndex ? "md-blink outline outline-3 outline-lamp" : player && !atFirst.current.has(player.entryId) ? "md-cell-in" : "";
        return (
          <span
            // A new key on a new player draws the cell again, which is what makes it drop in.
            key={`${index}-${player?.entryId ?? "open"}`}
            className={`ss-fig flex h-7 min-w-0 items-center justify-center border text-[11px] font-semibold ${look} ${moves}`}
          >
            {LETTERS[slot]}
          </span>
        );
      })}
    </span>
  );
}
