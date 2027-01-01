"use client";

import { useId, type Ref } from "react";
import type { PoolFilter } from "@/lib/mock-draft/orderings";

/** Search and filter chips (design spec 6.3). */

/** The order the chips are drawn in. */
const CHIP_ORDER: PoolFilter[] = [
  "ALL",
  "QB",
  "RB",
  "WR",
  "TE",
  "ROOKIES",
  "ROOKIE_PICKS",
  "K",
  "DEF",
];

const CHIPS: Record<PoolFilter, { label: string; spoken?: string }> = {
  ALL: { label: "All" },
  QB: { label: "QB", spoken: " quarterbacks" },
  RB: { label: "RB", spoken: " running backs" },
  WR: { label: "WR", spoken: " wide receivers" },
  TE: { label: "TE", spoken: " tight ends" },
  ROOKIES: { label: "Rookies" },
  ROOKIE_PICKS: { label: "Rookie picks" },
  K: { label: "K", spoken: " kickers" },
  DEF: { label: "DEF", spoken: " defenses" },
};

const NONE: readonly string[] = [];

export function ListFilters({
  search,
  onSearch,
  filters,
  filter,
  onFilter,
  inputRef,
  onStrip = NONE,
}: {
  search: string;
  onSearch: (value: string) => void;
  filters: readonly PoolFilter[];
  filter: PoolFilter;
  onFilter: (filter: PoolFilter) => void;
  inputRef?: Ref<HTMLInputElement>;
  /**
   * Positions that SupplyStrip already has a button for. Below lg their chips are left out,
   * so a phone has one place to choose a position.
   */
  onStrip?: readonly string[];
}) {
  const id = useId();
  return (
    <div className="space-y-3">
      <div>
        <label className="ss-field-label" htmlFor={id}>
          Search players
        </label>
        <input
          id={id}
          ref={inputRef}
          type="search"
          className="ss-field"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
      </div>
      <div role="group" aria-label="Show" className="flex flex-wrap gap-y-1 pl-0.5">
        {CHIP_ORDER.filter((chip) => filters.includes(chip)).map((chip) => (
          <button
            key={chip}
            type="button"
            className={`ss-seg -ml-0.5 ${onStrip.includes(chip) ? "!hidden lg:!inline-flex" : ""}`}
            aria-pressed={chip === filter}
            onClick={() => onFilter(chip)}
          >
            {CHIPS[chip].label}
            {CHIPS[chip].spoken && <span className="sr-only">{CHIPS[chip].spoken}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
