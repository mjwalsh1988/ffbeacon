"use client";

import { useId, type Ref } from "react";
import { Search } from "lucide-react";
import type { PoolFilter } from "@/lib/mock-draft/orderings";

/** Search and filter chips (design spec 6.3). */

/** The order the chips are drawn in. */
const CHIP_ORDER: PoolFilter[] = ["ALL", "QB", "RB", "WR", "TE", "ROOKIES", "ROOKIE_PICKS", "K", "DEF"];

const CHIPS: Record<PoolFilter, { label: string; spoken?: string; short?: [hidden: string, shown: string] }> = {
  ALL: { label: "All" },
  QB: { label: "QB", spoken: " quarterbacks" },
  RB: { label: "RB", spoken: " running backs" },
  WR: { label: "WR", spoken: " wide receivers" },
  TE: { label: "TE", spoken: " tight ends" },
  ROOKIES: { label: "Rookies" },
  ROOKIE_PICKS: { label: "Rookie picks", short: ["Rookie ", "picks"] },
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
  part,
  tight = false,
  placeholder = "Search players",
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
  /** Draws one of the two. Left out, both. */
  part?: "search" | "chips";
  /** In the tray: the search label is hidden text beside a picture, and the chips are narrower. */
  tight?: boolean;
  /** In the tray, where the box can be too narrow for all of the label. */
  placeholder?: string;
}) {
  const id = useId();
  const searchField = (
    <div className={tight ? "relative" : undefined}>
      <label className={tight ? "sr-only" : "ss-field-label"} htmlFor={id}>
        Search players
      </label>
      <input
        id={id}
        ref={inputRef}
        type="search"
        className={tight ? "ss-field !min-h-11 !pl-10 !pr-2" : "ss-field"}
        placeholder={tight ? placeholder : undefined}
        value={search}
        onChange={(event) => onSearch(event.target.value)}
      />
      {tight && (
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-field"
        />
      )}
    </div>
  );
  const chips = (
    <div role="group" aria-label="Show" className="flex flex-wrap gap-y-1 pl-0.5">
      {CHIP_ORDER.filter((chip) => filters.includes(chip)).map((chip) => (
        <button
          key={chip}
          type="button"
          className={`ss-seg -ml-0.5 ${onStrip.includes(chip) ? "!hidden lg:!inline-flex" : ""} ${tight ? "!min-w-11 !px-2.5" : ""}`}
          aria-pressed={chip === filter}
          onClick={() => onFilter(chip)}
        >
          {tight && CHIPS[chip].short ? (
            <>
              <span className="sr-only">{CHIPS[chip].short[0]}</span>
              <span className="inline-block first-letter:uppercase">{CHIPS[chip].short[1]}</span>
            </>
          ) : (
            CHIPS[chip].label
          )}
          {CHIPS[chip].spoken && <span className="sr-only">{CHIPS[chip].spoken}</span>}
        </button>
      ))}
    </div>
  );
  if (part) return part === "search" ? searchField : chips;
  return (
    <div className="space-y-3">
      {searchField}
      {chips}
    </div>
  );
}
