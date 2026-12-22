import { useEffect, useRef } from "react";

/**
 * Removing a row unmounts the Remove button that had focus. After the change
 * commits, focus goes to the Remove button now in its place, else the one
 * before it, else the side's heading. Returns the call that asks for this.
 */
export function useFocusAfterRemove(firstSide: unknown, secondSide: unknown) {
  const pending = useRef<{ headingId: string; index: number } | null>(null);

  useEffect(() => {
    const target = pending.current;
    if (!target) return;
    pending.current = null;
    if (typeof document === "undefined") return;
    const buttons = document.querySelectorAll<HTMLElement>(
      `[data-remove-group="${target.headingId}"]`,
    );
    const next =
      buttons[Math.min(target.index, buttons.length - 1)] ??
      document.getElementById(target.headingId);
    next?.focus();
  }, [firstSide, secondSide]);

  /** `index` is the removed row's place on its side. */
  return (headingId: string, index: number) => {
    pending.current = { headingId, index };
  };
}
