"use client";

import { useCallback, useRef, type RefCallback } from "react";

/**
 * Keeps a part as tall as it has been on this screen width, so the player list under it does
 * not move when what the part says gets shorter. A least height in its classes covers the
 * usual words, and this covers a longer name once it has been shown. It starts again when
 * the window changes width, and does nothing while the part is hidden.
 */
export function useHeldHeight(): RefCallback<HTMLElement> {
  const observer = useRef<ResizeObserver | null>(null);
  return useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el || typeof ResizeObserver === "undefined") return;
    let screen = 0;
    observer.current = new ResizeObserver(() => {
      if (window.innerWidth !== screen) {
        screen = window.innerWidth;
        el.style.minHeight = "";
      }
      const { height } = el.getBoundingClientRect();
      if (height > 0) el.style.minHeight = `${height}px`;
    });
    observer.current.observe(el);
  }, []);
}
