"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Search, X, ArrowLeft } from "lucide-react";
import {
  GIF_ALT_MAX,
  graphemeLength,
  type SignalGifInput,
} from "@/lib/signal";
import type { GiphyResult } from "@/lib/signal/giphy";

/**
 * GIF picker backed by the server-side GIPHY proxy (/api/signal/gif/search). It is
 * fully keyboard operable and announces state through a polite live region.
 *
 * Two stages:
 *   1. search  - a labeled query box (debounced) and a grid of result buttons,
 *      each labeled with the GIF's resolved description.
 *   2. describe - after a GIF is chosen, a required description field pre-filled
 *      with GIPHY's resolved alt (alt_text, else title). The user can edit it.
 *      Because GIPHY's alt_text is not guaranteed on the free tier, the field is
 *      always required (Insert stays disabled while it is empty): a GIF is never
 *      inserted without accessible text.
 *
 * A visible "Powered by GIPHY" attribution is rendered with the results (required
 * for production-key approval). On insert, the parent returns focus to the composer
 * textarea.
 */

const SEARCH_DEBOUNCE_MS = 450;
const PAGE_SIZE = 24;

export function GifPicker({
  onInsert,
  onClose,
}: {
  onInsert: (gif: SignalGifInput) => void;
  onClose: () => void;
}) {
  const [stage, setStage] = useState<"search" | "describe">("search");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GiphyResult[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<GiphyResult | null>(null);
  const [altDraft, setAltDraft] = useState("");

  const regionId = useId();
  const searchId = useId();
  const altId = useId();
  const altHelpId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const altRef = useRef<HTMLInputElement>(null);

  // Focus the search box when the picker opens.
  useEffect(() => {
    requestAnimationFrame(() => searchRef.current?.focus());
  }, []);

  // Debounced search whenever the query changes (search-on-query only; no trending).
  useEffect(() => {
    const q = query.trim();
    if (q.length === 0) {
      setResults([]);
      setHasMore(false);
      setOffset(0);
      setStatus("");
      return;
    }
    const handle = setTimeout(() => {
      void runSearch(q, 0, false);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  async function runSearch(q: string, nextOffset: number, append: boolean) {
    setLoading(true);
    setError(null);
    if (!append) setStatus("Searching...");
    try {
      const res = await fetch(
        `/api/signal/gif/search?q=${encodeURIComponent(q)}&offset=${nextOffset}`,
        { headers: { "x-requested-with": "ff-beacon" } },
      );
      const data = (await res.json().catch(() => ({}))) as {
        results?: GiphyResult[];
        hasMore?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Could not search GIFs. Please try again.");
        setStatus("");
        return;
      }
      const incoming = data.results ?? [];
      setResults((prev) => (append ? [...prev, ...incoming] : incoming));
      setHasMore(Boolean(data.hasMore));
      setOffset(nextOffset);
      const total = (append ? results.length : 0) + incoming.length;
      setStatus(
        total === 0
          ? "No GIFs found. Try a different search."
          : `Showing ${total} GIF${total === 1 ? "" : "s"}.`,
      );
    } catch {
      setError("Could not search GIFs. Please try again.");
      setStatus("");
    } finally {
      setLoading(false);
    }
  }

  const choose = (gif: GiphyResult) => {
    setSelected(gif);
    setAltDraft(gif.alt);
    setStage("describe");
    setError(null);
    requestAnimationFrame(() => altRef.current?.focus());
  };

  const backToSearch = () => {
    setStage("search");
    setSelected(null);
    setError(null);
    requestAnimationFrame(() => searchRef.current?.focus());
  };

  const altChars = graphemeLength(altDraft);
  const altEmpty = altDraft.trim().length === 0;
  const altTooLong = altDraft.trim().length > GIF_ALT_MAX;

  const insert = () => {
    if (!selected || altEmpty || altTooLong) return;
    onInsert({
      giphy_id: selected.id,
      url: selected.url,
      preview_url: selected.preview_url,
      alt: altDraft.trim(),
      width: selected.width,
      height: selected.height,
    });
  };

  return (
    <section
      aria-label="GIF search"
      className="mt-3 border-t border-line-soft pt-3"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
          Powered by GIPHY
        </p>
        <button
          type="button"
          onClick={onClose}
          className="ss-btn ss-btn-outline ss-btn-sm"
        >
          <X aria-hidden="true" className="h-3.5 w-3.5" />
          Close GIF search
        </button>
      </div>

      <p
        id={regionId}
        aria-live="polite"
        role="status"
        className="sr-only"
      >
        {status}
      </p>
      {/* Single assertive live region for errors: the wrapper IS the live
          region, so the inner paragraph must not also carry role="alert" (that
          nests two live regions and double-announces on NVDA). */}
      <div aria-live="assertive">
        {error && (
          <p className="mt-2 text-sm text-signal-danger">{error}</p>
        )}
      </div>

      {stage === "search" ? (
        <div className="mt-2">
          <label htmlFor={searchId} className="block text-sm font-medium text-ink">
            Search GIFs
          </label>
          <div className="relative mt-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-field"
            />
            <input
              ref={searchRef}
              id={searchId}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-describedby={regionId}
              placeholder="Search for a GIF"
              className="ss-field pl-10"
            />
          </div>

          {results.length > 0 && (
            <ul
              role="list"
              className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3"
            >
              {results.map((gif) => (
                <li key={gif.id}>
                  <button
                    type="button"
                    onClick={() => choose(gif)}
                    aria-label={
                      gif.alt
                        ? `Choose GIF: ${gif.alt}`
                        : "Choose GIF (no description provided)"
                    }
                    className="block w-full overflow-hidden border border-line"
                  >
                    {/* Decorative here: the button's aria-label carries the text. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={gif.preview_url}
                      alt=""
                      loading="lazy"
                      className="h-28 w-full object-cover"
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {hasMore && (
            <div className="mt-3">
              <button
                type="button"
                disabled={loading}
                onClick={() => void runSearch(query.trim(), offset + PAGE_SIZE, true)}
                className="ss-btn ss-btn-outline ss-btn-sm"
              >
                {loading ? "Loading..." : "Show more GIFs"}
              </button>
            </div>
          )}

          <p aria-hidden="true" className="mt-2 min-h-[1rem] text-xs text-ink-muted">
            {status}
          </p>
        </div>
      ) : (
        selected && (
          <div className="mt-2">
            <div className="flex gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={selected.preview_url}
                alt=""
                className="h-24 w-24 shrink-0 object-cover"
              />
              <div className="min-w-0 flex-1">
                <label htmlFor={altId} className="block text-sm font-medium text-ink">
                  Describe this GIF (required)
                </label>
                <input
                  ref={altRef}
                  id={altId}
                  type="text"
                  value={altDraft}
                  maxLength={GIF_ALT_MAX}
                  onChange={(e) => setAltDraft(e.target.value)}
                  aria-describedby={altHelpId}
                  aria-invalid={altEmpty || altTooLong}
                  placeholder="What happens in this GIF?"
                  className="mt-1 ss-field py-2"
                />
                <p id={altHelpId} className="mt-1 text-xs text-ink-muted">
                  {altChars} of {GIF_ALT_MAX} characters. This is read aloud to
                  people using a screen reader.
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
              <button
                type="button"
                disabled={altEmpty || altTooLong}
                onClick={insert}
                className="ss-btn ss-btn-violet ss-btn-sm"
              >
                Insert GIF
              </button>
              <button
                type="button"
                onClick={backToSearch}
                className="ss-btn ss-btn-outline ss-btn-sm"
              >
                <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                Back to results
              </button>
            </div>
          </div>
        )
      )}
    </section>
  );
}
