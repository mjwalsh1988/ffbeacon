"use client";

/**
 * The masthead's scoring tags, each a button that opens the exact numbers
 * behind it. A disclosure, opened by click, Enter or Space only: one panel at
 * a time, closed by Escape, a press outside, focus moving to another control,
 * or a change of screen width.
 */

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type SetStateAction,
} from "react";
import { useTooltipDismiss } from "@/components/info-tooltip";
import type { FormatTag } from "@/lib/league-format-tags";

/** Gap kept between the panel and the edge of the viewport, in CSS px. */
const VIEWPORT_MARGIN = 8;

export function ScoringTagList({ tags }: { tags: FormatTag[] }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const baseId = useId();
  const openItemRef = useRef<HTMLLIElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // The dismiss hook only ever closes. Focus goes back to the tag's button
  // when it was somewhere inside the open item.
  const setOpen = useCallback((next: SetStateAction<boolean>) => {
    if (next !== false) return;
    const item = openItemRef.current;
    if (item?.contains(document.activeElement)) item.querySelector("button")?.focus();
    setOpenKey(null);
  }, []);
  useTooltipDismiss(openKey !== null, setOpen, openItemRef);

  // A rotated phone would leave the nudge stale. Width only: a mobile browser
  // also fires resize when its toolbar slides away during a scroll.
  useEffect(() => {
    if (openKey === null) return;
    const width = document.documentElement.clientWidth;
    const onResize = () => {
      if (document.documentElement.clientWidth !== width) setOpenKey(null);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [openKey]);

  // Nudge a panel that would run off the screen, as on a 360px phone.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    const viewport = document.documentElement.clientWidth;
    let shift = 0;
    if (rect.right > viewport - VIEWPORT_MARGIN) shift = viewport - VIEWPORT_MARGIN - rect.right;
    if (rect.left + shift < VIEWPORT_MARGIN) shift = VIEWPORT_MARGIN - rect.left;
    if (shift) panel.style.translate = `${shift}px 0`;
  }, [openKey]);

  return (
    <ul className="flex flex-wrap gap-1.5" role="list">
      {tags.map((tag) => {
        const open = openKey === tag.key;
        const panelId = `${baseId}-${tag.key}`;
        if (!tag.details) {
          return (
            <li key={tag.key} className="ss-tag self-center">
              {tag.label}
            </li>
          );
        }
        return (
          <li
            key={tag.key}
            ref={open ? openItemRef : undefined}
            className="relative"
            onBlur={(e) => {
              const next = e.relatedTarget;
              if (open && next && !e.currentTarget.contains(next)) setOpenKey(null);
            }}
          >
            <button
              type="button"
              aria-expanded={open}
              aria-controls={open ? panelId : undefined}
              onClick={() => setOpenKey(open ? null : tag.key)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <span className="ss-tag">{tag.label}</span>
              <span className="sr-only"> scoring details</span>
              <span aria-hidden="true" className="ss-down !text-ink-muted before:!mr-0" />
            </button>
            {open && (
              <div
                ref={panelRef}
                id={panelId}
                className="absolute left-0 top-full z-50 w-64 max-w-[calc(100vw-1rem)] whitespace-normal break-words border border-line bg-ground p-3 text-left text-sm leading-relaxed text-ink"
              >
                <p className="font-bold">{tag.label}</p>
                <dl className="mt-2 space-y-2">
                  {tag.details.lines.map((line) => (
                    <div key={line.label}>
                      <dt className="text-ink-muted">{line.label}</dt>
                      <dd className="font-mono text-xs font-semibold tabular-nums">{line.value}</dd>
                    </div>
                  ))}
                </dl>
                {tag.details.note && <p className="mt-2 text-ink-muted">{tag.details.note}</p>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
