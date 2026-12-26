"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReservedFreeAgent } from "@/lib/faab/free-agents";
import { injuryWords, reserveClause } from "@/lib/injury-reserve";
import { NO_ACTIVE_OPTION, nextComboboxIndex } from "@/lib/keyboard-navigation";
import { isDefender, positionNoun } from "@/lib/site";

export type FaabPlayer = {
  slug: string;
  /** FF Beacon player id. Drives the rest-of-season read. Null when unresolved. */
  player_id: string | null;
  name: string;
  position: string;
  team: string | null;
  /** Sleeper player id from players.external_ids.sleeper. Drives the headshot
   * and the league-mode lookup; null when we have no Sleeper mapping. */
  sleeper_id: string | null;
  overall_rank: number;
  /** Per-position rank from rankings.position_rank for the resolved
   * (format, source) pair. Surfaced in the selected-player card. */
  position_rank: number;
  value: number | null;
  /**
   * True for a defender added while the IDP switch is on (plan R-6). No value
   * source ranks one, so the list says "not ranked" rather than a number.
   */
  unranked?: boolean;
  /** Sleeper injury_status, verbatim. Absent or null when healthy. */
  injury_status?: string | null;
};

const MAX_SUGGESTIONS = 40;
const STATUS_DEBOUNCE_MS = 400;
const MAX_RESERVE_ANSWERS = 3;

/** Apostrophes of every kind, periods and hyphens: punctuation nobody types reliably. */
const NAME_NOISE = new RegExp(
  `[${String.fromCharCode(39, 96, 180, 697, 700, 8208, 8209, 8216, 8217, 8219, 8242, 65287)}.-]`,
  "g",
);

/** With other matches on screen, a shorter query would name players at random. */
const MIN_RESERVE_QUERY_WITH_MATCHES = 3;

/** A name or a query as they are compared. */
export function searchKey(text: string): string {
  return text.toLowerCase().replace(NAME_NOISE, "").replace(/\s+/g, " ").trim();
}

/** The words a screen reader hears once typing settles. */
export function matchStatusText(count: number): string {
  if (count === 0) return "No players match";
  return count === 1 ? "1 player matches" : `${count} players match`;
}

/**
 * Why a typed name is not in the list: one sentence for each left out player it
 * matches (on a reserve list, suspended or without a team), three at most.
 */
export function reserveMatchText(
  query: string,
  onReserve: readonly ReservedFreeAgent[],
  week: number | null,
): string {
  const q = searchKey(query);
  if (!q || week === null) return "";
  return onReserve
    .filter((p) => searchKey(p.name).includes(q))
    .slice(0, MAX_RESERVE_ANSWERS)
    .map(
      (p) =>
        `${p.name} ${reserveClause(p.status)} and has no projection for week ${week}, so this list leaves the player out.`,
    )
    .join(" ");
}

/** Only a mouse or touch pick defocuses; an Enter pick keeps focus in the input. */
export function shouldBlurAfterPick(fromPointer: boolean): boolean {
  return fromPointer;
}

/**
 * Accessible combobox/listbox replacement for the old <datalist>. The native
 * datalist was the source of the bugs the user reported:
 *   - On iOS Safari / Chrome Android, datalist suggestions either don't render
 *     or only display the `value` attribute (so no metadata is visible).
 *   - On desktop, the browser-rendered popup can't be styled, and with 300
 *     options it occasionally renders pinned to the viewport edge instead of
 *     anchored below the input.
 *
 * This custom combobox follows the WAI-ARIA combobox-with-listbox pattern:
 *   role="combobox" on the input, aria-controls + aria-expanded wired to the
 *   listbox, aria-activedescendant tracks the highlighted option, and the
 *   listbox is positioned absolutely directly under the input.
 *
 * Lives in its own file because both paths through the calculator need it: the
 * connected-league flow and the manual one each search the same player list.
 */
export function PlayerCombobox({
  players,
  query,
  onQueryChange,
  selected,
  onSelect,
  formatName,
  label = "Player",
  helpText,
  onReserve,
  week = null,
}: {
  players: FaabPlayer[];
  query: string;
  onQueryChange: (q: string) => void;
  selected: FaabPlayer | null;
  onSelect: (player: FaabPlayer | null) => void;
  formatName: string;
  label?: string;
  /** Overrides the default "top 300 ranked" line. League mode searches a
   * league's actual free agents, so that description would be wrong there. */
  helpText?: string;
  /** Players left out of a league's list, with the status that says why. */
  onReserve?: readonly ReservedFreeAgent[];
  /** The week they were judged on, also used for the status words. */
  week?: number | null;
}) {
  const inputId = useId();
  const listboxId = useId();
  const helpId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  // No option is active until the reader presses an arrow (lib/keyboard-navigation).
  const [activeIdx, setActiveIdx] = useState(NO_ACTIVE_OPTION);

  const matches = useMemo(() => {
    const q = searchKey(query);
    if (!q) {
      // Empty query: show the top-ranked players so users see something
      // immediately when they tap the field.
      return players.slice(0, MAX_SUGGESTIONS);
    }
    // Rank substring matches by overall_rank ascending so the most relevant
    // player shows up first. Cap to keep the DOM small.
    const out: FaabPlayer[] = [];
    for (const p of players) {
      if (searchKey(p.name).includes(q)) out.push(p);
      if (out.length >= MAX_SUGGESTIONS) break;
    }
    return out;
  }, [players, query]);

  // Typing and picking reset the highlight below. This covers a player list that
  // shrinks under it.
  useEffect(() => {
    if (activeIdx >= matches.length) setActiveIdx(NO_ACTIVE_OPTION);
  }, [matches.length, activeIdx]);

  // Leaving the box drops the highlight as well, so reopening it cannot leave a
  // stale option for Enter to pick.
  // Click-outside closes the listbox.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent | TouchEvent) => {
      const node = wrapperRef.current;
      if (!node) return;
      if (node.contains(event.target as Node)) return;
      setOpen(false);
      setActiveIdx(NO_ACTIVE_OPTION);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [open]);

  // The polite status line a screen reader hears while the list narrows. It is
  // set after typing settles, so one announcement covers a burst of keys.
  const [statusText, setStatusText] = useState("");
  const typedRef = useRef(false);
  const matchCount = matches.length;
  const reserveText =
    onReserve && (matchCount === 0 || searchKey(query).length >= MIN_RESERVE_QUERY_WITH_MATCHES)
      ? reserveMatchText(query, onReserve, week)
      : "";
  useEffect(() => {
    if (!typedRef.current) return;
    const timer = setTimeout(() => {
      setStatusText(
        (selected && query === selected.name) || !query.trim()
          ? ""
          : matchCount === 0
            ? reserveText || matchStatusText(0)
            : [matchStatusText(matchCount), reserveText].filter(Boolean).join(". "),
      );
    }, STATUS_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, matchCount, selected, reserveText]);

  const commit = useCallback(
    (player: FaabPlayer, fromPointer: boolean) => {
      onSelect(player);
      setOpen(false);
      setActiveIdx(NO_ACTIVE_OPTION);
      // Defocus after a mouse or touch pick so the on-screen keyboard collapses;
      // users wanted to see the recommendation after selecting. A keyboard pick
      // keeps focus in the input so the reader does not lose their place.
      if (shouldBlurAfterPick(fromPointer)) inputRef.current?.blur();
    },
    [onSelect],
  );

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const key = event.key;
      setOpen(true);
      setActiveIdx((i) => nextComboboxIndex(i, key, matches.length));
    } else if (event.key === "Enter") {
      if (open && matches[activeIdx]) {
        event.preventDefault();
        commit(matches[activeIdx], false);
      }
    } else if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        setOpen(false);
        setActiveIdx(NO_ACTIVE_OPTION);
      }
    } else if (event.key === "Home") {
      if (open) {
        event.preventDefault();
        setActiveIdx(0);
      }
    } else if (event.key === "End") {
      if (open) {
        event.preventDefault();
        setActiveIdx(matches.length - 1);
      }
    }
  };

  const showClear = query.length > 0 || selected != null;

  return (
    <div
      ref={wrapperRef}
      className="relative"
      // Focus leaving the whole combobox (Tab or Shift+Tab) closes the list so
      // it never covers the control that focus lands on.
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (next && wrapperRef.current?.contains(next)) return;
        setOpen(false);
        setActiveIdx(NO_ACTIVE_OPTION);
      }}
    >
      <label htmlFor={inputId} className="ss-field-label">
        {label}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-activedescendant={
            open && matches[activeIdx] ? `${listboxId}-opt-${activeIdx}` : undefined
          }
          aria-describedby={helpId}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="words"
          spellCheck={false}
          inputMode="search"
          value={query}
          onChange={(event) => {
            typedRef.current = true;
            onQueryChange(event.target.value);
            setOpen(true);
            setActiveIdx(NO_ACTIVE_OPTION);
            // Editing invalidates the current selection; the caller re-resolves
            // on the next commit.
            if (selected && event.target.value !== selected.name) {
              onSelect(null);
            }
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Start typing a player name"
          className="ss-field pr-12"
        />
        {showClear && (
          <button
            type="button"
            onClick={() => {
              onQueryChange("");
              onSelect(null);
              setActiveIdx(NO_ACTIVE_OPTION);
              setOpen(true);
              inputRef.current?.focus();
            }}
            aria-label={
              selected
                ? `Clear ${selected.name} and search for a different player`
                : "Clear search field"
            }
            title="Clear"
            className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center font-bold text-on-field hover:underline"
          >
            <span aria-hidden="true">X</span>
          </button>
        )}
      </div>

      <p id={helpId} className="mt-1 text-sm text-ink-subtle">
        {helpText ?? `Top ranked players, ${formatName} format.`}
      </p>

      <p role="status" aria-live="polite" className="sr-only">
        {statusText}
      </p>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Player suggestions"
          // A scrolling box is a Tab stop of its own in Chrome. The options are
          // reached with the arrow keys from the input, so the list stays out
          // of the Tab order.
          tabIndex={-1}
          // A click on the scrollbar or on the "no match" line must not move
          // focus onto the list: the arrow keys, Enter and Escape are handled
          // on the input.
          onMouseDown={(event) => event.preventDefault()}
          className="ss-scroll absolute left-0 right-0 z-30 mt-1 max-h-72 overflow-y-auto border border-line bg-ground"
        >
          {matches.length === 0 ? (
            <li role="presentation" className="px-3 py-3 text-base text-ink-subtle">
              {reserveText || <>No players match &quot;{query}&quot;.</>}
            </li>
          ) : (
            matches.map((p, i) => {
              const isActive = i === activeIdx;
              // A reserve player in the list has a projection for the week.
              const injury = injuryWords(p.injury_status, week ?? 0, week !== null);
              return (
                <li
                  key={p.slug}
                  id={`${listboxId}-opt-${i}`}
                  role="option"
                  aria-selected={isActive}
                  // Mouse-over highlights so cursor + keyboard stay in sync.
                  onMouseEnter={() => setActiveIdx(i)}
                  // onMouseDown (not click) so the input doesn't blur before
                  // we get the chance to handle selection.
                  onMouseDown={(event) => {
                    event.preventDefault();
                    commit(p, true);
                  }}
                  className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 border-b border-line px-3 py-2 text-base ${
                    isActive ? "bg-ink text-ground" : "text-ink-muted"
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">
                      <span className={isActive ? "font-bold" : "text-ink"}>{p.name}</span>
                      <span className={`ml-2 text-sm ${isActive ? "" : "text-ink-subtle"}`}>
                        {p.position}
                        {isDefender(p.position) ? (
                          <span className="sr-only">, {positionNoun(p.position)}</span>
                        ) : null}
                        {p.team ? `, ${p.team}` : ""}
                      </span>
                    </span>
                    {injury ? <span className="block text-sm">{injury}</span> : null}
                  </span>
                  <span
                    className={`ss-fig flex-shrink-0 text-sm ${isActive ? "" : "text-ink-subtle"}`}
                  >
                    {/* No value source ranks a defender (plan R-6), so he gets
                        words rather than a rank number that would read as one. */}
                    {p.unranked ? "not ranked" : `#${p.overall_rank}`}
                  </span>
                </li>
              );
            })
          )}
          {matches.length > 0 && reserveText ? (
            <li role="presentation" className="px-3 py-3 text-base text-ink-subtle">
              {reserveText}
            </li>
          ) : null}
        </ul>
      )}
    </div>
  );
}
