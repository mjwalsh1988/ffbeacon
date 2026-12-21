"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";

/** How long to wait for a target that is still streaming in. */
const WAIT_MS = 5_000;

/**
 * Moves focus to the element the URL fragment names, after the league bar's
 * "Use {league name}" link is followed.
 *
 * WHY IT EXISTS
 *   That link is a navigation to the same page with the league added. Once it
 *   is followed the bar no longer offers it, so the link the reader was on is
 *   gone and focus would fall back to the top of the document. The link ends
 *   in a fragment naming a heading (tabIndex -1) in the part of the page it
 *   changed. A same-page navigation scrolls to a fragment but does not focus
 *   it, so this does.
 *
 * It lives in the strip, which stays mounted across that navigation. It acts
 * only when the search params change while it is mounted, never on the first
 * render: a page opened with a fragment is left to the browser. Renders
 * nothing.
 */
export function LeagueBarHashFocus() {
  const search = useSearchParams().toString();
  const mounted = useRef(false);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    let id = "";
    try {
      id = decodeURIComponent(window.location.hash.slice(1));
    } catch {
      return;
    }
    if (!id) return;

    const focusTarget = (): boolean => {
      const target = document.getElementById(id);
      if (!target) return false;
      target.focus();
      return true;
    };
    if (focusTarget()) return;

    // The target can sit behind a Suspense boundary that has not arrived yet.
    const observer = new MutationObserver(() => {
      if (focusTarget()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const timer = window.setTimeout(() => observer.disconnect(), WAIT_MS);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [search]);

  return null;
}
