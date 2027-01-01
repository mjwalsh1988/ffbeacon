"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { DisclosureMark } from "./disclosure-mark";

/**
 * A real radio group drawn as tiles (design spec 3.3), so arrow keys work with
 * no script. A tile's title names the radio and its help line describes it.
 */

export interface ChoiceTile {
  value: string;
  title: string;
  help?: string;
}

export interface ChoiceTilesProps {
  /** Id of the fieldset. The radios take ids and a name from it. */
  id: string;
  legend: string;
  options: readonly ChoiceTile[];
  /** Null when no tile matches. */
  value: string | null;
  onChange: (value: string) => void;
  error?: string | null;
  /** More tiles of the same group, behind a disclosure. */
  advanced?: { summary: string; options: readonly ChoiceTile[] };
}

export function ChoiceTiles(props: ChoiceTilesProps) {
  const { id, value, error, advanced } = props;
  const [open, setOpen] = useState(false);
  const forced = advanced?.options.find((option) => option.value === value);
  const all = [...props.options, ...(advanced?.options ?? [])];
  // Titles start at one height. With no help line under any of them they are centered.
  const withHelp = all.some((option) => option.help);
  // One radio carries the error, so arrowing through does not repeat it.
  const errorOn = (all.find((option) => option.value === value) ?? all[0])?.value;

  const tile = (option: ChoiceTile) => {
    const chosen = option.value === value;
    const key = `${id}-${option.value}`;
    const describedBy = [option.help && `${key}-help`, error && option.value === errorOn && `${id}-error`].filter(Boolean).join(" ");
    return (
      <label
        key={option.value}
        className={`relative flex cursor-pointer flex-col gap-1 ${withHelp ? "min-h-[76px] justify-start" : "min-h-[56px] justify-center"} border-2 px-3 py-2.5 pr-8 has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${
          chosen ? "border-ink bg-lamp text-on-lamp dark:border-lamp" : "border-line text-ink hover:bg-wash"
        }`}
      >
        <input
          type="radio"
          className="sr-only"
          name={id}
          value={option.value}
          checked={chosen}
          aria-labelledby={`${key}-title`}
          aria-describedby={describedBy || undefined}
          onChange={() => props.onChange(option.value)}
        />
        <span id={`${key}-title`} className="ss-display text-2xl">
          {option.title}
        </span>
        {option.help && (
          <span id={`${key}-help`} className={`text-[13px] ${chosen ? "text-on-lamp" : "text-ink-muted"}`}>
            {option.help}
          </span>
        )}
        {chosen && <Check aria-hidden="true" className="absolute right-2 top-2 h-4 w-4" />}
      </label>
    );
  };

  // Two choices fill the row. Three and six make even rows of three.
  const count = props.options.length;
  const grid = `grid grid-cols-2 gap-2.5 ${count === 2 ? "" : count % 3 === 0 ? "xl:grid-cols-3" : "xl:grid-cols-4"}`;

  return (
    <fieldset
      id={id}
      role="radiogroup"
      aria-labelledby={`${id}-legend`}
      aria-invalid={error ? true : undefined}
      className="min-w-0 space-y-2"
    >
      <legend id={`${id}-legend`} className="mb-2 text-[15px] font-bold text-ink">{props.legend}</legend>
      <div className={grid}>{props.options.map(tile)}</div>
      {advanced && (
        <details
          className="group"
          open={open || forced !== undefined}
          onToggle={(event) => setOpen(event.currentTarget.open)}
        >
          <summary
            className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-bold text-ink underline underline-offset-4 [&::-webkit-details-marker]:hidden"
            onClick={(event) => {
              // It cannot close over the choice in use.
              if (forced) event.preventDefault();
            }}
          >
            <DisclosureMark />
            <span>
              {forced ? `${advanced.summary}, open while ${forced.title} is chosen` : advanced.summary}
            </span>
          </summary>
          <div className={grid}>{advanced.options.map(tile)}</div>
        </details>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm text-flare-ink">
          {error}
        </p>
      )}
    </fieldset>
  );
}
