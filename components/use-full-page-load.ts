"use client";

import { useEffect, useState } from "react";

/** How long a control waits for the next document before it works again. */
export const RELEASE_AFTER_MS = 10_000;

/**
 * The working state for a control that ends in a full page load.
 *
 * A client navigation to the same path with other search params fetched the
 * new page and did not show it, so these controls load the page instead. The
 * working state then lasts until the document is replaced. A reader who comes
 * Back can get this document again from the browser's cache with its state
 * intact, so a restored page starts idle. A reader can also stop the load
 * (Escape), or the request may never answer, and nothing reports either, so the
 * state is released after a while.
 */
export function useFullPageLoad(): [boolean, (working: boolean) => void] {
  const [working, setWorking] = useState(false);

  useEffect(() => {
    // The test renderer runs effects with no window.
    if (typeof window === "undefined") return;
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setWorking(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  useEffect(() => {
    if (!working) return;
    const timer = setTimeout(() => setWorking(false), RELEASE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [working]);

  return [working, setWorking];
}
