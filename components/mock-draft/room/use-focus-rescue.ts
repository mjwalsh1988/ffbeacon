"use client";

import { useCallback, useEffect, useRef, type FocusEvent } from "react";

/**
 * Finds focus again when the control that had it goes away: a button someone
 * else's change took off the screen, or a view that is now hidden. It acts only
 * when focus was already lost to the page body, so it never takes focus from
 * anything. Lists and dialogs with a better place of their own run first.
 *
 * Put the returned handler on the box around the room as onFocusCapture.
 */
export function useFocusRescue(
  /** Where to put focus. */
  home: () => void,
  /** True while something else is about to move focus. */
  isWaiting: () => boolean,
): (event: FocusEvent) => void {
  const held = useRef<Element | null>(null);

  // A press on plain text also moves focus to the body, by the reader's choice.
  useEffect(() => {
    const onPointerDown = (event: Event) => {
      if (!isInControl(event.target as Node | null)) held.current = null;
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  // No dependencies: any redraw can take the control away.
  useEffect(() => {
    const was = held.current;
    if (!was || isWaiting()) return;
    const at = document.activeElement;
    if (at !== null && at !== document.body) return;
    if (document.contains(was) && !isHidden(was)) return;
    // An open dialog looks after its own focus.
    if (document.body.querySelector('[aria-modal="true"]')) return;
    held.current = null;
    home();
  });

  return useCallback((event: FocusEvent) => {
    held.current = event.target;
  }, []);
}

const CONTROLS = new Set(["A", "BUTTON", "INPUT", "SELECT", "TEXTAREA", "SUMMARY", "LABEL"]);

function isInControl(from: Node | null): boolean {
  for (let node = from; node; node = node.parentNode) {
    if (CONTROLS.has(node.nodeName) || (node as Element).getAttribute?.("tabindex") != null) return true;
  }
  return false;
}

function isHidden(element: Element): boolean {
  for (let node: Node | null = element; node; node = node.parentNode) {
    if ((node as Element).getAttribute?.("hidden") != null) return true;
  }
  return false;
}
