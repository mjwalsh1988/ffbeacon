"use client";

import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import {
  TRADE_POSITION_LABEL,
  type TradePosition,
} from "@/lib/trade-finder/types";

/**
 * Name the positions you would send, and the ones you want back.
 *
 * WHY CHIPS AND NOT A MULTI-SELECT
 *   A `<select multiple>` is the shape this looks like, and it is the worst
 *   control on the platform: on a phone it is a scrolling box with no obvious
 *   way to choose two things, and with a keyboard it needs modifier-click or
 *   ctrl-space, which nobody discovers. Six toggle buttons carrying
 *   `aria-pressed` say exactly the same thing, are one press each on touch, and
 *   are already how the rest of this feature expresses a two-state control.
 *
 * WHY COLOR IS NEVER THE SIGNAL
 *   Each button is an ss-seg: which ones are ON is carried by the ink fill and
 *   `aria-pressed`, and the position is written on the button in letters and
 *   in words for a screen reader.
 *
 * WHY THE GROUPS ARE A LEAGUE'S OWN
 *   The page passes only the positions this league actually rosters, so a
 *   twelve-team league with no kicker slot is never offered a kicker chip that
 *   could only ever return nothing.
 *
 * Every chip's accessible name is the full position, not the abbreviation:
 * "Running back" rather than "RB", which several screen readers spell out one
 * letter at a time.
 */

export function PositionFilter({
  side,
  positions,
  selected,
  onToggle,
  onClear,
}: {
  /** Which half of the deal this row constrains. Drives icon, hue, and wording. */
  side: "in" | "out";
  /** The groups this league rosters, in display order. */
  positions: TradePosition[];
  selected: TradePosition[];
  onToggle: (position: TradePosition) => void;
  onClear: () => void;
}) {
  const incoming = side === "in";
  const Icon = incoming ? ArrowDownLeft : ArrowUpRight;
  const heading = incoming ? "You receive" : "You send";
  const groupLabel = incoming
    ? "Positions you want to receive"
    : "Positions you are willing to send";
  const chosen = new Set(selected);

  return (
    <div role="group" aria-label={groupLabel}>
      <div className="flex items-center justify-between gap-2">
        <p
          className={`ss-label flex items-center gap-1.5 font-bold ${
            incoming ? "text-accent" : "text-violet-ink"
          }`}
        >
          <Icon aria-hidden="true" className="h-3.5 w-3.5" />
          {heading}
        </p>
        {/* Only drawn when there is something to clear, so the row does not
            carry a dead control most of the time. Its name says which row it
            empties: a page with two of these would otherwise offer a screen
            reader two buttons called "Clear". */}
        {selected.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-ink-muted underline underline-offset-2 hover:text-ink"
          >
            <span className="sr-only">{`Clear ${groupLabel.toLowerCase()}`}</span>
            <span aria-hidden="true">Clear</span>
          </button>
        )}
      </div>

      <div className="mt-1.5 flex flex-wrap">
        {positions.map((position) => {
          const on = chosen.has(position);
          return (
            <button
              key={position}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(position)}
              // 44px tall so it stays a real tap target on a phone, which is
              // where most of this feature is used.
              className="ss-seg -ml-0.5 mb-0.5 first:ml-0"
            >
              <span aria-hidden="true" className="ss-fig text-xs">
                {position}
              </span>
              <span className="sr-only">{TRADE_POSITION_LABEL[position]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
