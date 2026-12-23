"use client";

/**
 * False on the server and while the calling component is hydrating, true from
 * then on. A component that mounts after hydration (a client navigation) gets
 * true on its first render.
 *
 * For anything that reads state an effect elsewhere may already have written.
 * Page parts stream in and hydrate one Suspense boundary at a time, so an
 * effect in one boundary can change a context before another has hydrated.
 */

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
