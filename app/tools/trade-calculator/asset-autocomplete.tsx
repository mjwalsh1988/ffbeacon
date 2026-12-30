"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Plus, Info } from "lucide-react";
import { NO_ACTIVE_OPTION, nextComboboxIndex } from "@/lib/keyboard-navigation";
import { PLAYER_SEARCH_FAILED } from "@/lib/player-search-messages";

const FETCH_HEADERS = { "x-requested-with": "ff-beacon" } as const;

/**
 * True when the typed query looks like a draft pick. A bare 20xx year is enough,
 * matching the server's loose pick suggestions. Used only to decide whether to
 * nudge the user toward a dynasty format, never to build picks.
 */
function looksLikePick(q: string): boolean {
  return /\b20\d{2}\b/.test(q);
}

export type SearchResult =
  | {
      kind: "player";
      playerId: string;
      name: string;
      position: string | null;
      team: string | null;
      sleeperId: string | null;
    }
  | {
      kind: "pick";
      season: number;
      round: number;
      pickPosition: "early" | "mid" | "late" | null;
      label: string;
    };

function resultKey(r: SearchResult): string {
  return r.kind === "player"
    ? `player:${r.playerId}`
    : `pick:${r.season}:${r.round}:${r.pickPosition ?? "unknown"}`;
}

function resultName(r: SearchResult): string {
  return r.kind === "player" ? r.name : r.label;
}

function resultDetail(r: SearchResult): string {
  if (r.kind === "player") {
    return [r.position, r.team].filter(Boolean).join(", ");
  }
  return "Draft pick";
}

export function AssetAutocomplete({
  sideLabel,
  formatSlug,
  allowsPicks,
  minLength,
  onSelect,
}: {
  sideLabel: string;
  formatSlug: string;
  allowsPicks: boolean;
  minLength: number;
  onSelect: (result: SearchResult) => void;
}) {
  const inputId = useId();
  const listboxId = useId();
  const helpId = useId();
  const statusId = useId();

  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  // Set when the search did not answer, which is not the same as no matches.
  const [failed, setFailed] = useState(false);
  // No option is active until the reader presses Down (lib/keyboard-navigation).
  const [activeIdx, setActiveIdx] = useState(NO_ACTIVE_OPTION);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const trimmed = query.trim();
  const longEnough = trimmed.length >= minLength;
  // Picks are dynasty-only. When the user types a pick-shaped query on a redraft
  // (or not-yet-selected) format, nudge them toward a dynasty format instead of
  // silently returning players only.
  const showPickHint = !allowsPicks && looksLikePick(trimmed);

  // Debounced search.
  useEffect(() => {
    if (!longEnough) {
      setResults([]);
      setLoading(false);
      return;
    }
    let canceled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: trimmed, format: formatSlug });
        const res = await fetch(`/api/signal-check/search?${params.toString()}`, {
          headers: FETCH_HEADERS,
        });
        if (!res.ok) throw new Error(`search answered ${res.status}`);
        const data = (await res.json()) as { results?: SearchResult[] };
        if (!canceled) {
          setFailed(false);
          setResults(data.results ?? []);
          setActiveIdx(NO_ACTIVE_OPTION);
        }
      } catch {
        if (!canceled) {
          setFailed(true);
          setResults([]);
        }
      } finally {
        if (!canceled) setLoading(false);
      }
    }, 250);
    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [trimmed, longEnough, formatSlug]);

  // Close on outside click.
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  function commit(result: SearchResult) {
    onSelect(result);
    setQuery("");
    setResults([]);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const key = e.key;
      setOpen(true);
      setActiveIdx((i) => nextComboboxIndex(i, key, results.length));
    } else if (e.key === "Enter") {
      if (open && activeIdx >= 0 && results[activeIdx]) {
        e.preventDefault();
        commit(results[activeIdx]);
      }
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        setOpen(false);
        setActiveIdx(NO_ACTIVE_OPTION);
      }
    }
  }

  const showPanel = open && longEnough;
  // The listbox exists only when it has options to hold. "Searching" and "No
  // matches" are not options, and inside a listbox they read as one.
  const showList = showPanel && !loading && results.length > 0;
  const statusText = !longEnough
    ? ""
    : loading
      ? "Searching"
      : failed
        ? PLAYER_SEARCH_FAILED
        : results.length === 0
          ? `No matches for ${trimmed}`
          : `${results.length} ${results.length === 1 ? "result" : "results"}`;

  return (
    <div ref={wrapperRef} className="relative">
      <label htmlFor={inputId} className="ss-field-label">
        Add an asset to {sideLabel}
      </label>
      <input
        id={inputId}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={showList ? listboxId : undefined}
        aria-activedescendant={
          showList && activeIdx >= 0 && results[activeIdx] ? `${listboxId}-opt-${activeIdx}` : undefined
        }
        aria-describedby={`${helpId} ${statusId}`}
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder="Search players, or a year like 2027 for picks"
        className="ss-field"
      />
      <p id={helpId} className="mt-1 text-xs text-ink-subtle">
        Type at least {minLength} characters. Players, plus draft picks in dynasty formats.
      </p>
      <p id={statusId} aria-live="polite" className="sr-only">
        {statusText}
      </p>

      {showPickHint && (
        <div
          role="note"
          aria-live="polite"
          className="mt-2 flex items-start gap-2 py-3 text-xs leading-relaxed text-ink-muted"
        >
          <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <span>
            Draft picks are only available in dynasty formats. Choose a dynasty league format above
            to add picks to this trade.
          </span>
        </div>
      )}

      {showPanel && !showList && (
        // The sighted twin of the live status line above. Plain text, outside
        // any listbox; the status line is what a screen reader hears.
        <div className="ss-form-box absolute left-0 right-0 z-30 mt-1 !p-3 text-sm text-ink-subtle">
          {loading ? (
            "Searching..."
          ) : failed ? (
            PLAYER_SEARCH_FAILED
          ) : (
            <>No matches for &quot;{trimmed}&quot;.</>
          )}
        </div>
      )}

      {showList && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={`Asset search results for ${sideLabel}`}
          className="ss-form-box absolute left-0 right-0 z-30 mt-1 max-h-72 overflow-y-auto !p-0"
        >
          {results.map((r, i) => {
              const isActive = i === activeIdx;
              return (
                <li
                  key={resultKey(r)}
                  id={`${listboxId}-opt-${i}`}
                  role="option"
                  aria-selected={isActive}
                  onMouseEnter={() => setActiveIdx(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commit(r);
                  }}
                  className={`flex min-h-11 cursor-pointer items-center gap-3 border-b border-line-soft px-3 py-2 text-sm last:border-b-0 ${
                    isActive ? "ss-option-active" : "text-ink-muted"
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">
                    <span className="text-ink">{resultName(r)}</span>
                    <span className="ml-2 text-xs text-ink-subtle">{resultDetail(r)}</span>
                  </span>
                  <Plus aria-hidden="true" className="h-4 w-4 shrink-0 text-accent" />
                </li>
              );
            })}
        </ul>
      )}
    </div>
  );
}
