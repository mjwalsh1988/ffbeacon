"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Show pick celebrations, in the announcement settings. */
export const CELEBRATE_KEY = "md-celebrate";
/** Show steals and reaches, over the board. */
export const MARKS_KEY = "md-marks";

/** Every part of the page that reads a switch, so one press changes them all. */
const readers = new Set<() => void>();

/** What was chosen where storage is blocked, for as long as the page is open. */
const held = new Map<string, boolean>();

function read(key: string): boolean {
  const kept = held.get(key);
  if (kept !== undefined) return kept;
  try {
    return window.localStorage?.getItem(key) !== "off";
  } catch {
    return true;
  }
}

/** A choice about the screen that stays in this browser. On until switched off. */
export function useStoredSwitch(key: string): [boolean, (on: boolean) => void] {
  const subscribe = useCallback((onChange: () => void) => {
    readers.add(onChange);
    window.addEventListener("storage", onChange);
    return () => {
      readers.delete(onChange);
      window.removeEventListener("storage", onChange);
    };
  }, []);
  const on = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => true,
  );
  const set = useCallback(
    (next: boolean) => {
      try {
        window.localStorage.setItem(key, next ? "on" : "off");
        held.delete(key);
      } catch {
        held.set(key, next);
      }
      for (const tell of [...readers]) tell();
    },
    [key],
  );
  return [on, set];
}
