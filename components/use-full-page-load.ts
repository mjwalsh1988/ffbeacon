"use client";

import { useEffect, useState } from "react";

/**
 * The working state for a control that ends in a full page load.
 *
 * A client navigation to the same path with other search params fetched the
 * new page and did not show it, so these controls load the page instead. The
 * working state then lasts until the document is replaced. A reader who comes
 * Back can get this document again from the browser's cache with its state
 * intact, so a restored page starts idle.
 */
export function useFullPageLoad(): [boolean, (working: boolean) => void] {
  const [working, setWorking] = useState(false);

  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setWorking(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  return [working, setWorking];
}
