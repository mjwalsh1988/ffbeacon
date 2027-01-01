"use client";

import { useEffect, useRef } from "react";

/**
 * A card dialog gives focus back to the name that opened it. That name can be
 * gone by then (its player was drafted, its message removed), which leaves focus
 * on the page body. This runs `onLost` when that happens.
 */
export function useLostFocusOnClose(onLost: (() => void) | undefined) {
  const latest = useRef(onLost);
  latest.current = onLost;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Strict mode runs the cleanup once on mount; the card is still open then.
    if (timer.current !== null) clearTimeout(timer.current);
    return () => {
      timer.current = setTimeout(() => {
        const now = document.activeElement;
        if (!now || now === document.body) latest.current?.();
      }, 0);
    };
  }, []);
}
