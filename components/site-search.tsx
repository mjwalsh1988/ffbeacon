"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter, usePathname } from "next/navigation";
import { Search, X } from "lucide-react";
import { SEARCHABLE_TOOLS } from "@/lib/site";
import { listedTools } from "@/lib/listed-tools";
import { NO_ACTIVE_OPTION, nextComboboxIndex } from "@/lib/keyboard-navigation";

const FETCH_HEADERS = { "x-requested-with": "ff-beacon" } as const;
const MIN_QUERY_LENGTH = 2;

// The result rows are their own chunk, fetched on the first sign of intent. The
// trigger, the dialog, the field and the announcements stay in the first load.
const loadResultList = () => import("@/components/site-search-results");
type ResultList = Awaited<ReturnType<typeof loadResultList>>["SearchResultList"];

import type { AnyResult, ArticleResult, PlayerResult, ToolResult } from "@/components/site-search-types";

function resultHref(r: AnyResult): string {
  switch (r.kind) {
    case "player":
      return `/players/${r.slug}`;
    case "article":
      return `/brief/${r.slug}`;
    case "tool":
      return r.tool.href;
  }
}

/** The sentence for whichever lookups did not answer, or null when both did. */
function failureSentence(players: boolean, articles: boolean): string | null {
  if (!players && !articles) return null;
  const what = players && articles ? "Search" : players ? "Player search" : "Article search";
  return `${what} is not answering right now. Try again.`;
}

/** Match the static tools list locally. Matches the label, description, or any
 * keyword so "trade" finds Signal Check and "waiver" finds the FAAB calculator. */
function matchTools(query: string, mockDraft: boolean): ToolResult[] {
  const q = query.toLowerCase();
  return listedTools(SEARCHABLE_TOOLS, mockDraft).filter((t) => {
    const haystack = [t.label, t.description, ...t.keywords].join(" ").toLowerCase();
    return haystack.includes(q);
  }).map((tool) => ({ kind: "tool" as const, tool }));
}

export function SiteSearch({
  mockDraft = false,
}: {
  /** Whether the mock draft switch is on, read by the server parent. */
  mockDraft?: boolean;
} = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  const [query, setQuery] = useState("");
  const [players, setPlayers] = useState<PlayerResult[]>([]);
  const [articles, setArticles] = useState<ArticleResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Raised by "Try again", to run the same query once more.
  const [attempt, setAttempt] = useState(0);
  // No option is active until the reader presses Down (lib/keyboard-navigation).
  const [activeIdx, setActiveIdx] = useState(NO_ACTIVE_OPTION);

  const [SearchResultList, setResultList] = useState<ResultList | null>(null);
  const [listFailed, setListFailed] = useState(false);
  const warm = useCallback(() => {
    setListFailed(false);
    loadResultList()
      .then((mod) => setResultList(() => mod.SearchResultList))
      .catch(() => setListFailed(true));
  }, []);
  // However the dialog was opened, the shortcut included. "Try again" raises
  // attempt, which asks for a failed download again.
  useEffect(() => {
    if (open) warm();
  }, [open, attempt, warm]);

  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const inputId = useId();
  const listboxId = useId();
  const statusId = useId();
  const titleId = useId();
  const hintId = useId();

  const trimmed = query.trim();
  const longEnough = trimmed.length >= MIN_QUERY_LENGTH;

  const tools = useMemo(
    () => (longEnough ? matchTools(trimmed, mockDraft) : []),
    [trimmed, longEnough, mockDraft],
  );

  // Display order: players, articles, tools. The flat list drives keyboard
  // navigation and must match the render order so Arrow keys track the eye.
  const flat: AnyResult[] = useMemo(
    () => [...players, ...articles, ...tools],
    [players, articles, tools],
  );

  // SSR-safe portal: document only exists after hydration.
  useEffect(() => setMounted(true), []);

  // Debounced fetch of DB-backed results (players + articles).
  useEffect(() => {
    if (!open) return;
    if (!longEnough) {
      setPlayers([]);
      setArticles([]);
      setLoading(false);
      setFailure(null);
      return;
    }
    let canceled = false;
    setLoading(true);
    setFailure(null);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: trimmed });
        const res = await fetch(`/api/search?${params.toString()}`, {
          headers: FETCH_HEADERS,
        });
        if (!res.ok) throw new Error(`search answered ${res.status}`);
        const data = (await res.json()) as {
          players?: PlayerResult[];
          articles?: ArticleResult[];
          failed?: { players?: boolean; articles?: boolean };
        };
        if (!canceled) {
          setPlayers(data.players ?? []);
          setArticles(data.articles ?? []);
          setFailure(
            failureSentence(Boolean(data.failed?.players), Boolean(data.failed?.articles)),
          );
        }
      } catch {
        if (!canceled) {
          setPlayers([]);
          setArticles([]);
          setFailure(failureSentence(true, true));
        }
      } finally {
        if (!canceled) setLoading(false);
      }
    }, 200);
    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [trimmed, longEnough, open, attempt]);

  // Clear the active option whenever the result set changes. The reader has
  // typed, not chosen, and the next Down arrow lands on the FIRST result.
  useEffect(() => {
    setActiveIdx(NO_ACTIVE_OPTION);
  }, [flat]);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setPlayers([]);
    setArticles([]);
    setFailure(null);
    setActiveIdx(NO_ACTIVE_OPTION);
  }, []);

  // Backstop: close on any completed route change. go() already closes on a
  // result selection, so this only catches the paths that bypass it (browser
  // back/forward while the palette is open, a navigation started elsewhere).
  // Without it the palette can outlive the page it was opened on, and because
  // the open state also holds body scroll locked, that reads as a frozen page
  // that only a refresh clears. The navigation drawer and the Beacon Brief drawer
  // already do this; the palette was the one overlay that did not.
  const lastPathname = useRef(pathname);
  useEffect(() => {
    if (lastPathname.current === pathname) return;
    lastPathname.current = pathname;
    close();
  }, [pathname, close]);

  // Keyboard-open shortcut (Cmd/Ctrl+K), a widely-expected convention.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // The header renders one trigger for the masthead and one for the phone
      // header, and CSS hides one of them. Only the visible one answers.
      if (!triggerRef.current || triggerRef.current.offsetParent === null) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Focus management + focus trap while the dialog is open. Restores focus to
  // the trigger on close.
  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    // Focus the input right away so the user can type immediately. The portal is
    // already mounted by the time this effect runs, so focus synchronously and
    // re-assert on the next frame as a fallback in case the first call is
    // interrupted by the layout shift from hiding body scroll.
    inputRef.current?.focus();
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    document.body.style.overflow = "hidden";

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input, [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.tabIndex !== -1);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      previouslyFocused?.focus();
    };
  }, [open, close]);

  // Keyboard (Enter) navigation. There is no anchor click here, so navigate
  // programmatically, then close. Mouse clicks navigate through the result's
  // <Link> instead (see OptionRow) to avoid a duplicate navigation.
  function go(r: AnyResult) {
    router.push(resultHref(r));
    close();
  }

  function onInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const key = e.key;
      // Only rows that are drawn can be chosen.
      const count = hasResults ? flat.length : 0;
      setActiveIdx((i) => nextComboboxIndex(i, key, count));
    } else if (e.key === "Enter") {
      const active = hasResults && activeIdx >= 0 ? flat[activeIdx] : undefined;
      if (active) {
        e.preventDefault();
        go(active);
      }
    }
  }

  // Results count and are announced only once their rows can be drawn.
  const waiting = loading || (flat.length > 0 && !SearchResultList && !listFailed);
  const shownFailure =
    failure ??
    (listFailed && flat.length > 0 ? "Search is not answering right now. Try again." : null);
  const hasResults = flat.length > 0 && SearchResultList !== null;
  const statusText = !longEnough
    ? `Type at least ${MIN_QUERY_LENGTH} characters to search.`
    : waiting
      ? "Searching"
      : [
          shownFailure,
          shownFailure && !hasResults
            ? null
            : `${flat.length} ${flat.length === 1 ? "result" : "results"} for "${trimmed}"`,
        ]
          .filter(Boolean)
          .join(" ");

  const optionId = (i: number) => `${listboxId}-opt-${i}`;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        onPointerEnter={warm}
        onFocus={warm}
        onTouchStart={warm}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Search players, articles, and tools"
        className="inline-flex min-h-[44px] items-center px-1 text-base font-bold text-ink hover:text-accent"
      >
        Search
      </button>

      {open &&
        mounted &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="fixed inset-0 z-[70] flex items-start justify-center p-4 sm:p-6"
          >
            {/* Click-away backdrop. Kept out of the tab order and the a11y tree
                because the visible X button and Escape already close the
                dialog, so this is a pointer-only convenience. */}
            <button
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              onClick={close}
              className="absolute inset-0 bg-ground/80"
            />
            <div
              ref={dialogRef}
              className="relative mt-[8vh] flex max-h-[80vh] w-full max-w-xl flex-col overflow-hidden border border-line bg-ground"
            >
              <h2 id={titleId} className="sr-only">
                Search FF Beacon
              </h2>

              {/* Search field row */}
              <div className="flex items-center gap-3 border-b border-line-soft px-4 py-2">
                <Search
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 text-ink-subtle"
                />
                <input
                  ref={inputRef}
                  id={inputId}
                  type="text"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={hasResults}
                  aria-controls={hasResults ? listboxId : undefined}
                  aria-activedescendant={
                    hasResults && activeIdx >= 0 ? optionId(activeIdx) : undefined
                  }
                  aria-describedby={hintId}
                  autoComplete="off"
                  spellCheck={false}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={onInputKeyDown}
                  aria-label="Search players, articles, and tools"
                  placeholder="Search players, articles, and tools"
                  className="ss-field flex-1"
                />
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close search"
                  className="ss-btn ss-btn-outline ss-btn-sm !min-w-[44px] shrink-0 !px-0"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>

              <p id={hintId} className="sr-only">
                Results appear as you type. Use the up and down arrow keys to move
                between results and press Enter to open the highlighted result, or
                select any result directly.
              </p>
              <p id={statusId} aria-live="polite" role="status" className="sr-only">
                {statusText}
              </p>

              {/* Results */}
              <div className="ss-scroll min-h-0 flex-1 overflow-y-auto">
                {shownFailure && !waiting && (
                  <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <p className="text-sm text-signal-danger">{shownFailure}</p>
                    <button
                      type="button"
                      onClick={() => {
                        // This button goes away, so focus goes back to the box first.
                        inputRef.current?.focus();
                        setAttempt((n) => n + 1);
                      }}
                      className="ss-btn ss-btn-outline ss-btn-sm min-h-11"
                    >
                      Try again
                    </button>
                  </div>
                )}
                {!longEnough ? (
                  <p className="px-4 py-6 text-sm text-ink-subtle">
                    Type at least {MIN_QUERY_LENGTH} characters to search players,
                    articles, and tools.
                  </p>
                ) : waiting && !hasResults ? (
                  <p className="px-4 py-6 text-sm text-ink-subtle">Searching...</p>
                ) : !hasResults ? (
                  shownFailure ? null : (
                  <p className="px-4 py-6 text-sm text-ink-subtle">
                    No matches for &quot;{trimmed}&quot;. Try a player name, an
                    article title, or a tool.
                  </p>
                  )
                ) : (
                  <SearchResultList
                    listboxId={listboxId}
                    players={players}
                    articles={articles}
                    tools={tools}
                    activeIdx={activeIdx}
                    setActiveIdx={setActiveIdx}
                    go={go}
                  />
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
