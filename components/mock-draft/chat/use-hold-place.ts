import { useLayoutEffect, useRef, type RefObject } from "react";

/**
 * New picks go in at the top of the log. Most browsers hold the reader's place
 * by scroll anchoring. Where a browser has none, this adds the height of what
 * came in above to the log's scroller, or to the page where the log has none.
 * A reader with the newest pick in view is left alone, so they see the new one.
 * It moves no focus and says nothing.
 */
export function useHoldPlace(rootRef: RefObject<HTMLElement | null>, picks: readonly unknown[]): void {
  const drawn = useRef(picks);
  const held = useRef<Place | null>(null);
  // Measured during the draw, while the page still shows the old rows.
  if (drawn.current !== picks) {
    drawn.current = picks;
    held.current = placeIn(rootRef.current);
  }
  useLayoutEffect(() => {
    const place = held.current;
    held.current = null;
    if (!place || !rootRef.current?.contains(place.row)) return;
    const moved = place.row.getBoundingClientRect().top - place.top;
    if (moved === 0) return;
    if (place.scroller) place.scroller.scrollTop += moved;
    else window.scrollBy(0, moved);
  }, [picks, rootRef]);
}

interface Place {
  row: HTMLElement;
  top: number;
  scroller: HTMLElement | null;
}

/** The top pick row in view, for a reader who has moved past the newest one. */
function placeIn(root: HTMLElement | null): Place | null {
  if (!root || typeof CSS === "undefined" || CSS.supports("overflow-anchor", "auto")) return null;
  let scroller = root.parentNode as HTMLElement | null;
  while (scroller?.getAttribute && !scroller.getAttribute("data-scroller")) {
    scroller = scroller.parentNode as HTMLElement | null;
  }
  if (!scroller?.getAttribute) scroller = null;
  const edge = scroller ? scroller.getBoundingClientRect().top : 0;
  const rows = Array.from(root.querySelectorAll<HTMLElement>("li[data-pick]"));
  if (!rows[0] || rows[0].getBoundingClientRect().top >= edge) return null;
  const row = rows.find((one) => one.getBoundingClientRect().bottom > edge);
  return row ? { row, top: row.getBoundingClientRect().top, scroller } : null;
}
