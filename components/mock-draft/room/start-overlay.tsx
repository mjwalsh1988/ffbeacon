"use client";

import { useEffect, useState } from "react";
import { SQUARE } from "./draft-path";

const LASTS_MS = 900;

/**
 * "Round 1" over the clock band as a draft starts, with the teams dropping into place
 * (design spec 3, P15). It lies over the band and holds nothing up. The caller leaves it
 * out for a late arrival and when the reader picks first, and the styles leave it out
 * under reduced motion. The room says the start itself, so this is hidden.
 */
export function StartOverlay({ teams, mySeat }: { teams: number; mySeat: number | null }) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setOver(true), LASTS_MS);
    return () => clearTimeout(timer);
  }, []);
  if (over) return null;
  return (
    <div
      aria-hidden="true"
      data-start-overlay=""
      className="md-start pointer-events-none absolute inset-x-0 top-0 z-10 flex min-h-full flex-wrap items-center gap-x-6 gap-y-2 bg-violet px-4 py-3 text-on-violet sm:px-6"
    >
      <span className="ss-display text-[64px] text-on-violet sm:text-[96px]">Round 1</span>
      <span className="flex flex-wrap gap-1">
        {Array.from({ length: teams }, (_, index) => (
          <span
            key={index}
            className={`md-cell-in ${SQUARE} ${index + 1 === mySeat ? "border-lamp bg-lamp text-on-lamp" : "border-on-violet text-on-violet"}`}
            style={{ animationDelay: `${index * 30}ms` }}
          >
            {index + 1}
          </span>
        ))}
      </span>
    </div>
  );
}
