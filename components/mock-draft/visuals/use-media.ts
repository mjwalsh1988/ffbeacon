"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Where the draft tray stands beside the board instead of over it. */
export const DOCKED_TRAY = "(min-width: 1280px) and (min-height: 480px)";

/** Whether a media query matches now. False on the server and where there is no matchMedia. */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia?.(query);
      media?.addEventListener?.("change", onChange);
      return () => media?.removeEventListener?.("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  );
}
