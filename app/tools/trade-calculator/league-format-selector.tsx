"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { ChevronDown, Info, SlidersHorizontal } from "lucide-react";

export interface FormatOption {
  slug: string;
  display: string;
  leagueType: string;
  allowsPicks: boolean;
}

/**
 * Compact league-format control: a small chip in the toolbar row showing the
 * format currently in force, plus a change button that expands the full list
 * underneath. Format drives every player value, so the current one is always
 * visible, but the full set of options only takes up the page when someone asks
 * for it. The list itself is still a real radiogroup (native radios hidden
 * behind ruled rows) so arrow keys and selection semantics come for free.
 *
 * The panel collapses with a grid-rows transition and flips to
 * `visibility: hidden` when closed, which keeps the radios out of the tab order
 * and out of the accessibility tree while it is shut.
 */
export function LeagueFormatSelector({
  formats,
  value,
  onChange,
  preselected = false,
  open,
  onOpenChange,
  leading,
}: {
  formats: FormatOption[];
  value: string;
  onChange: (slug: string) => void;
  /** True while the selection is the one carried over from the reader's header
   * format. A chip that is already filled in with no explanation is confusing,
   * especially read aloud, so we say where it came from until they change it. */
  preselected?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Rendered to the left of the format chip, in the same toolbar row. */
  leading?: ReactNode;
}) {
  const panelId = useId();
  const headingId = useId();
  const noteId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);

  const active = formats.find((f) => f.slug === value);
  const chipLabel = active?.display ?? "Not set yet";

  // Opening the list should land the reader on the option that is already
  // checked, so arrow keys move from where they are rather than from the top.
  useEffect(() => {
    if (!open) return;
    const group = groupRef.current;
    if (!group) return;
    const target =
      group.querySelector<HTMLInputElement>("input[type=radio]:checked") ??
      group.querySelector<HTMLInputElement>("input[type=radio]");
    target?.focus();
  }, [open]);

  function close(returnFocus: boolean) {
    onOpenChange(false);
    if (returnFocus) requestAnimationFrame(() => buttonRef.current?.focus());
  }

  function select(slug: string) {
    onChange(slug);
    close(true);
  }

  return (
    <div
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          close(true);
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-3">
        {leading}
        <button
          ref={buttonRef}
          type="button"
          onClick={() => onOpenChange(!open)}
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={
            active
              ? `League format: ${active.display}. Change format.`
              : "League format not set yet. Choose a format."
          }
          className={`ss-btn ss-btn-outline ss-btn-sm max-w-full !gap-2 !px-3 ${
            active ? "" : "!border-dashed"
          }`}
        >
          <SlidersHorizontal aria-hidden="true" className="h-4 w-4 shrink-0 text-accent" />
          <span
            aria-hidden="true"
            className="ss-label hidden text-ink-subtle sm:inline"
          >
            Format
          </span>
          <span
            aria-hidden="true"
            className="ss-tag min-w-0 truncate"
          >
            {chipLabel}
          </span>
          <span aria-hidden="true" className="text-xs font-bold text-violet-ink">
            Change
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform duration-200 motion-reduce:transition-none ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>

      <div
        id={panelId}
        className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
      >
        <div
          className={`overflow-hidden transition-[visibility] duration-200 motion-reduce:transition-none ${
            open ? "visible" : "invisible"
          }`}
        >
          <section
            aria-labelledby={headingId}
            className="mt-6"
          >
            <h3 id={headingId} className="ss-display text-[22px] text-ink sm:text-[24px]">
              Pick your league format
            </h3>
            <p id={noteId} className="mt-4 flex items-start gap-1.5 text-sm text-ink-muted">
              <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>
                League format changes what every player is worth. Make sure this matches your
                league before you check the trade.
                {preselected
                  ? " We started you on the format you have selected in the site header."
                  : ""}
              </span>
            </p>

            <div
              ref={groupRef}
              role="radiogroup"
              aria-label="League format"
              aria-describedby={noteId}
              className="mt-6 grid grid-cols-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-3"
            >
              {formats.map((f) => {
                const selected = f.slug === value;
                return (
                  <label
                    key={f.slug}
                    className={`group relative flex min-h-[64px] cursor-pointer flex-col justify-center border-b border-line-soft px-1 py-3 ${
                      selected ? "bg-wash" : "hover:bg-wash"
                    } focus-within:outline focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus`}
                  >
                    <input
                      type="radio"
                      name="sc-format"
                      value={f.slug}
                      checked={selected}
                      onChange={() => select(f.slug)}
                      className="sr-only"
                    />
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink">{f.display}</span>
                      <span
                        aria-hidden="true"
                        className={`flex h-5 w-5 shrink-0 items-center justify-center border border-line ${
                          selected ? "bg-ink" : ""
                        }`}
                      >
                        {selected && <span className="h-1.5 w-1.5 bg-ground" />}
                      </span>
                    </span>
                    <span className="mt-1 text-xs text-ink-subtle">
                      {f.leagueType === "dynasty" ? "Dynasty" : "Redraft"}
                      {", "}
                      {f.allowsPicks ? "players and picks" : "players only"}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
