"use client";

import { createContext, useCallback, useEffect, useRef, useState } from "react";
import {
  COCKPIT_SAVED_LINE,
  COCKPIT_SAVE_HEADING_ID,
} from "@/lib/cockpit/member-home";

/**
 * How the one-step form tells the league area that a username was just saved.
 * Null outside the league area, where there is nothing to tell.
 */
export const CockpitLeagueAreaContext = createContext<(() => void) | null>(
  null,
);

/**
 * The league area of the cockpit home, kept mounted across the refresh that
 * follows a saved username.
 *
 * WHY IT EXISTS
 *   Saving a username refreshes the route, and the form the reader was in is
 *   replaced by the league list. The button that had focus is gone, so focus
 *   would fall back to the top of the document and a screen reader would say
 *   nothing. This wrapper sits outside the swapped block, so it survives the
 *   swap: when the form's heading leaves its subtree after a save, it shows
 *   one line directly above the leagues and moves focus to it. Focus lands
 *   where the reader was working and reading carries on into the list.
 *
 * The line is not a live region. Moving focus to it is what announces it, and
 * a live region on top of that would say it twice.
 *
 * Nothing is shown and focus is never moved unless a save happened here.
 */
export function CockpitLeagueArea({ children }: { children: React.ReactNode }) {
  const areaRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLParagraphElement>(null);
  const observerRef = useRef<MutationObserver | null>(null);
  const [saved, setSaved] = useState(false);

  const onSaved = useCallback(() => {
    const area = areaRef.current;
    if (!area || typeof MutationObserver === "undefined") return;
    observerRef.current?.disconnect();
    const observer = new MutationObserver(() => {
      if (area.querySelector(`#${COCKPIT_SAVE_HEADING_ID}`)) return;
      observer.disconnect();
      observerRef.current = null;
      setSaved(true);
    });
    observer.observe(area, { childList: true, subtree: true });
    observerRef.current = observer;
  }, []);

  useEffect(() => {
    if (saved) lineRef.current?.focus();
  }, [saved]);

  useEffect(() => () => observerRef.current?.disconnect(), []);

  return (
    <CockpitLeagueAreaContext.Provider value={onSaved}>
      {saved && (
        <p
          ref={lineRef}
          tabIndex={-1}
          className="mb-4 text-base font-bold text-ink focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {COCKPIT_SAVED_LINE}
        </p>
      )}
      <div ref={areaRef}>{children}</div>
    </CockpitLeagueAreaContext.Provider>
  );
}
