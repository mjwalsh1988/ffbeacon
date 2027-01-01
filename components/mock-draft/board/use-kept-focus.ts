"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useCardClosedCount } from "../card-host";

/**
 * Keeps focus in a board, pick list or roster when the control that has it is
 * redrawn by someone else's change (MD-T055, MD-T056). Each cell or row has
 * data-keep with its overall pick number and tabIndex -1. Focus goes to the
 * same pick, else the nearest earlier one, else the fallback.
 *
 * A data-keep-group around the rows (one team's roster) keeps the search inside
 * it, and its data-keep-home (the team's heading or summary) is tried before the
 * fallback. A press anywhere else gives the held place up.
 */
export function useKeptFocus(
  containerRef: RefObject<HTMLElement | null>,
  fallbackRef: RefObject<HTMLElement | null>,
) {
  const held = useRef<{ element: HTMLElement; keep: number | null; group: string | null } | null>(
    null,
  );
  // A closing card redraws this, so focus is put right after the card gives it up.
  useCardClosedCount();

  useEffect(() => {
    const onFocusIn = (event: Event) => {
      const element = event.target as HTMLElement;
      let keep: string | null = null;
      let group: string | null = null;
      for (let node: Node | null = element; node; node = node.parentNode) {
        const el = node as Element;
        // Focus inside a dialog keeps the held place, to come back to.
        if (el.getAttribute?.("aria-modal") === "true" && !el.contains(containerRef.current)) return;
        keep = keep ?? el.getAttribute?.("data-keep") ?? null;
        group = group ?? el.getAttribute?.("data-keep-group") ?? null;
      }
      held.current = containerRef.current?.contains(element)
        ? { element, keep: keep === null ? null : Number(keep), group }
        : null;
    };
    // Clicking plain text moves focus to the body with no focusin, so a press
    // is what says the reader has left.
    const onPointerDown = (event: Event) => {
      const container = containerRef.current;
      if (!container) return;
      const target = event.target as Node;
      const inside = container.contains(target);
      for (let node: Node | null = target; node; node = node.parentNode) {
        const el = node as Element;
        if (inside && el.getAttribute?.("data-keep") != null) return;
        if (!inside && el.getAttribute?.("aria-modal") === "true") return;
      }
      held.current = null;
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [containerRef]);

  // No dependencies: any redraw can take the control away.
  useEffect(() => {
    const was = held.current;
    const container = containerRef.current;
    if (!was || !container || container.contains(was.element)) return;
    const focused = document.activeElement;
    if (focused && focused !== document.body) return;
    held.current = null;
    let target: HTMLElement | null = null;
    let best = 0;
    const scope =
      was.group === null
        ? container
        : container.querySelector<HTMLElement>(`[data-keep-group="${was.group}"]`);
    if (was.keep !== null && scope) {
      for (const el of Array.from(scope.querySelectorAll<HTMLElement>("[data-keep]"))) {
        const keep = Number(el.getAttribute("data-keep"));
        if (keep <= was.keep && keep > best) {
          best = keep;
          target = el;
        }
      }
    }
    if (!target && was.group !== null) {
      target = scope?.querySelector<HTMLElement>("[data-keep-home]") ?? null;
    }
    target?.focus();
    // Something hidden takes no focus.
    if (!target || document.activeElement !== target) fallbackRef.current?.focus();
  });
}
