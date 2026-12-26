"use client";

/**
 * Player guess combobox: the WAI-ARIA combobox the daily games use to name a
 * player. Extracted from app/games/signal-scout/guess-combobox.tsx so Signal
 * Scout and Long Shot share one implementation (Long Shot plan 18.3).
 *
 * useId-wired ids, role=combobox input with aria-activedescendant, a
 * debounced fetch with a canceled flag, outside-click close, arrow, Enter
 * and Escape handling, onMouseDown commit, and a status that speaks only about
 * search results (sr-only unless it has to explain an old list). A rate_limited
 * answer keeps the last good results on screen and the search is tried again
 * twice. Enter picks nothing while the list belongs to earlier text.
 *
 * The listbox renders at most MAX_OPTIONS options so arrowing through results
 * under a clock is bounded.
 *
 * ANTI-CHEAT NOTE: the injected search function returns public player data
 * only. This component never receives or renders anything about a round's
 * answer.
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { NflTeamLogo } from "@/components/nfl-team-logo";
import { PlayerHeadshot } from "@/components/player-headshot";

export interface SearchPlayerResult {
  id: string;
  name: string;
  position: string | null;
  team: string | null;
  sleeperId: string | null;
  /** Shown in place of the team: a retired player's years and franchises (Long Shot history). */
  note?: string;
}

export type SearchOutcome = { ok: true; results: SearchPlayerResult[] } | { ok: false; code: string };

export const MAX_OPTIONS = 8;

/** How long to wait before each retry of a rate limited search. */
export const RATE_RETRY_DELAYS_MS = [2000, 4000] as const;

/** "rate_limited" has a retry coming; "rate_limit_final" does not. */
export type SearchPhase = "idle" | "loading" | "ok" | "rate_limited" | "rate_limit_final" | "error";

const RATE_WAIT_TEXT = "Hold on, searching soon";
const RATE_FINAL_TEXT = "Too many searches. Change the text to try again.";

export function firstSelectableIndex(results: readonly SearchPlayerResult[], ruledOut: ReadonlySet<string>): number {
  return results.findIndex((r) => !ruledOut.has(r.id));
}

export function nextSelectableIndex(
  results: readonly SearchPlayerResult[],
  ruledOut: ReadonlySet<string>,
  from: number,
  dir: 1 | -1,
): number {
  let i = from;
  for (let step = 0; step < results.length; step++) {
    i += dir;
    if (i < 0 || i >= results.length) return from;
    if (!ruledOut.has(results[i].id)) return i;
  }
  return from;
}

/** Pure: the next (results, phase) after a search answers. */
export function applySearchOutcome(
  prev: { results: SearchPlayerResult[]; phase: SearchPhase },
  outcome: SearchOutcome,
): { results: SearchPlayerResult[]; phase: SearchPhase } {
  if (outcome.ok) return { results: outcome.results.slice(0, MAX_OPTIONS), phase: "ok" };
  if (outcome.code === "rate_limited") return { results: prev.results, phase: "rate_limited" };
  return { results: [], phase: "error" };
}

export type KeyAction =
  | { type: "move"; index: number }
  | { type: "commit"; index: number }
  | { type: "close" }
  | { type: "none" };

/** Pure: what a key press does to the combobox. */
export function comboboxKeyAction(
  key: string,
  state: {
    open: boolean;
    activeIdx: number;
    results: readonly SearchPlayerResult[];
    ruledOut: ReadonlySet<string>;
    /** The results answer earlier text than what is typed now. */
    stale?: boolean;
  },
): KeyAction {
  const { open, activeIdx, results, ruledOut, stale } = state;
  if (key === "ArrowDown") return { type: "move", index: nextSelectableIndex(results, ruledOut, activeIdx, 1) };
  if (key === "ArrowUp") return { type: "move", index: nextSelectableIndex(results, ruledOut, activeIdx, -1) };
  if (key === "Enter") {
    const r = results[activeIdx];
    return open && !stale && activeIdx >= 0 && r && !ruledOut.has(r.id)
      ? { type: "commit", index: activeIdx }
      : { type: "none" };
  }
  if (key === "Escape") return open ? { type: "close" } : { type: "none" };
  return { type: "none" };
}

/**
 * Pure: the color classes of one option. The highlighted row is filled with
 * ink, so nothing inside it may set a text color of its own: the name and the
 * position line take the row's ground color.
 */
export function optionTone(isActive: boolean, ruledOut: boolean): { row: string; meta: string } {
  if (ruledOut) return { row: "cursor-not-allowed opacity-50", meta: "text-ink-subtle" };
  // The outline is for forced-colors mode, which drops the fill.
  if (isActive) {
    return {
      row: "cursor-pointer bg-ink text-ground forced-colors:outline forced-colors:outline-2 forced-colors:outline-offset-[-2px]",
      meta: "",
    };
  }
  return { row: "cursor-pointer text-ink hover:bg-wash", meta: "text-ink-subtle" };
}

export interface PlayerGuessComboboxProps {
  disabled: boolean;
  ruledOutIds: string[];
  label: string;
  helpText: string;
  debounceMs: number;
  minLength: number;
  /** Adds the team crest beside the headshot in each option (Long Shot). */
  showTeamLogos: boolean;
  /**
   * Show the team code after the position (default true; a null team reads
   * "FA"). The Long Shot demo passes false, because its shipped candidates
   * carry no team and "FA" would be a claim about a real player.
   */
  showTeam?: boolean;
  search: (q: string, signal: AbortSignal) => Promise<SearchOutcome>;
  onSelect: (player: SearchPlayerResult) => void;
  /** Optional: told whenever the typed text changes, so a parent can clear a stale choice. */
  onQueryChange?: (q: string) => void;
}

export function PlayerGuessCombobox({
  disabled,
  ruledOutIds,
  label,
  helpText,
  debounceMs,
  minLength,
  showTeamLogos,
  showTeam = true,
  search,
  onSelect,
  onQueryChange,
}: PlayerGuessComboboxProps) {
  const inputId = useId();
  const listboxId = useId();
  const helpId = useId();
  const statusId = useId();

  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<SearchPlayerResult[]>([]);
  const [phase, setPhase] = useState<SearchPhase>("idle");
  // The typed text the results on screen answer.
  const [resultsFor, setResultsFor] = useState("");
  const [activeIdx, setActiveIdx] = useState(-1);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef(search);
  const resultsRef = useRef(results);
  useEffect(() => {
    searchRef.current = search;
    resultsRef.current = results;
  });

  const trimmed = query.trim();
  // Letters and digits count toward the floor, punctuation does not: "C.J."
  // is two letters, and opening the list for it would promise a match the
  // search cannot give.
  const longEnough = trimmed.replace(/[^\p{L}\p{N}]/gu, "").length >= minLength;
  const ruledOutSet = useMemo(() => new Set(ruledOutIds), [ruledOutIds]);

  useEffect(() => {
    setActiveIdx(firstSelectableIndex(results, ruledOutSet));
  }, [results, ruledOutSet]);

  useEffect(() => {
    if (!longEnough) {
      setResults([]);
      setPhase("idle");
      return;
    }
    let canceled = false;
    const controller = new AbortController();
    let retries = 0;
    let timer: ReturnType<typeof setTimeout>;
    setPhase("loading");
    async function run() {
      try {
        const outcome = await searchRef.current(trimmed, controller.signal);
        if (canceled) return;
        const next = applySearchOutcome({ results: resultsRef.current, phase: "loading" }, outcome);
        setResults(next.results);
        setPhase(next.phase);
        if (outcome.ok) setResultsFor(trimmed);
        if (next.phase !== "rate_limited") return;
        if (retries < RATE_RETRY_DELAYS_MS.length) timer = setTimeout(run, RATE_RETRY_DELAYS_MS[retries++]);
        else setPhase("rate_limit_final");
      } catch (err) {
        if (canceled) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setResults([]);
        setPhase("error");
      }
    }
    timer = setTimeout(run, debounceMs);
    return () => {
      canceled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed, longEnough, debounceMs]);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  function commit(r: SearchPlayerResult) {
    if (ruledOutSet.has(r.id)) return;
    onSelect(r);
    setQuery("");
    setResults([]);
    setPhase("idle");
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    const stale = resultsFor !== trimmed;
    // An ignored Enter must not fall through to a surrounding form either.
    if (e.key === "Enter" && stale && showList) e.preventDefault();
    const action = comboboxKeyAction(e.key, { open, activeIdx, results, ruledOut: ruledOutSet, stale });
    if (action.type === "move") {
      e.preventDefault();
      setOpen(true);
      setActiveIdx(action.index);
    } else if (action.type === "commit") {
      e.preventDefault();
      commit(results[action.index]);
    } else if (action.type === "close") {
      e.preventDefault();
      setOpen(false);
    }
  }

  const showList = open && longEnough;
  const rateText = phase === "rate_limited" ? RATE_WAIT_TEXT : phase === "rate_limit_final" ? RATE_FINAL_TEXT : null;
  const statusText = !longEnough
    ? ""
    : phase === "loading"
      ? "Searching"
      : phase === "error"
        ? "Search failed. Keep typing to retry."
        : rateText !== null
          ? rateText
          : results.length === 0
            ? "No players found"
            : `${results.length} ${results.length === 1 ? "result" : "results"}`;

  return (
    <div ref={wrapperRef} className="relative">
      <label htmlFor={inputId} className="ss-field-label">
        {label}
      </label>
      <input
        id={inputId}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listboxId}
        aria-activedescendant={showList && activeIdx >= 0 ? `${listboxId}-opt-${activeIdx}` : undefined}
        aria-describedby={`${helpId} ${statusId}`}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          onQueryChange?.(e.target.value);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder="Search for a player"
        className="ss-field"
      />
      <p id={helpId} className="mt-1 text-[13px] text-ink-muted">
        {helpText}
      </p>
      <p
        id={statusId}
        aria-live="polite"
        // Shown when an old list is still up, so the reason is not only spoken.
        className={longEnough && rateText !== null && results.length > 0 ? "mt-1 text-[13px] text-ink-muted" : "sr-only"}
      >
        {statusText}
      </p>

      {showList && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Player search results"
          className="absolute left-0 right-0 z-30 mt-1 max-h-72 ss-scroll overflow-y-auto border border-line bg-ground"
        >
          {results.length === 0 ? (
            <li className="px-3 py-3 text-sm text-ink-subtle">
              {phase === "loading"
                ? "Searching..."
                : rateText !== null
                  ? rateText
                  : phase === "error"
                    ? "Search failed. Keep typing to retry."
                    : `No players found for "${trimmed}".`}
            </li>
          ) : (
            results.map((r, i) => {
              const ruledOut = ruledOutSet.has(r.id);
              const isActive = i === activeIdx;
              const tone = optionTone(isActive, ruledOut);
              return (
                <li
                  key={r.id}
                  id={`${listboxId}-opt-${i}`}
                  role="option"
                  aria-selected={isActive}
                  aria-disabled={ruledOut ? true : undefined}
                  onMouseEnter={() => {
                    if (!ruledOut) setActiveIdx(i);
                  }}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commit(r);
                  }}
                  className={`flex min-h-11 items-center gap-3 border-b border-line-soft px-3 py-2 text-[15px] ${tone.row}`}
                >
                  <PlayerHeadshot sleeperId={r.sleeperId} name="" size={28} />
                  {showTeamLogos && (
                    <span className="inline-flex h-[14px] w-[14px] shrink-0 items-center justify-center">
                      <NflTeamLogo team={r.team} size={14} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    <span>{r.name}</span>
                    <span className={`ml-2 text-xs ${tone.meta}`}>
                      {r.position ?? "?"}
                      {r.note ? `, ${r.note}` : showTeam ? `, ${r.team ?? "FA"}` : ""}
                    </span>
                  </span>
                  {ruledOut && (
                    <span className="shrink-0 border border-line px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                      Ruled out
                    </span>
                  )}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
