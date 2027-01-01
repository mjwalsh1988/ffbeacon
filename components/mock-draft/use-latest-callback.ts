"use client";

import { useCallback, useRef } from "react";

/**
 * One function for as long as the component is on screen, which always runs the newest
 * render's `fn`. For a handler given to a memoized part, which a new function on each
 * render would draw again. Never call it while drawing.
 */
export function useLatestCallback<Args extends unknown[], Result>(
  fn: (...args: Args) => Result,
): (...args: Args) => Result {
  const latest = useRef(fn);
  latest.current = fn;
  return useCallback((...args: Args) => latest.current(...args), []);
}
