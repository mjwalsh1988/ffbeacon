"use client";

import { useEffect } from "react";

/**
 * Focus after a button that moves to another mock draft page. The button goes
 * with its page, which would leave focus on the body, so the button asks and the
 * page that arrives puts focus on its heading. A page opened any other way is
 * left as the browser has it.
 */

/** A slow first compile or a slow connection, and no longer. */
const FRESH_MS = 60_000;

let wantedAt = 0;

export function wantArrivalFocus(): void {
  wantedAt = Date.now();
}

/** Call from the arriving page. ready is false until its heading is drawn. */
export function useArrivalFocus(ready = true): void {
  useEffect(() => {
    if (!ready || wantedAt === 0) return;
    const fresh = Date.now() - wantedAt < FRESH_MS;
    wantedAt = 0;
    const at = document.activeElement;
    if (!fresh || (at && at !== document.body)) return;
    const heading = document.querySelector<HTMLElement>("h1");
    if (!heading) return;
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    heading.focus();
  }, [ready]);
}
