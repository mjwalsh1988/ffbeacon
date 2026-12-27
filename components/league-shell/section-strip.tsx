"use client";

/**
 * One ruled row of section links that scrolls sideways below lg when they do
 * not fit, and wraps from lg. An arrow lies over each end that has more to
 * show, and the current section is brought into view when the page opens. The
 * arrows are decorative: every link is in the list, and focusing one scrolls it
 * into view by itself (the scroll padding keeps it clear of an arrow).
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** Which ends of a sideways row have more past them. */
export function stripEdges(scrollLeft: number, clientWidth: number, scrollWidth: number) {
  return {
    left: scrollLeft > 1,
    right: scrollLeft + clientWidth < scrollWidth - 1,
  };
}

export function SectionStrip({
  currentKey,
  children,
}: {
  /** Changes when the current section does. */
  currentKey: string;
  /** The list items, one link each. */
  children: ReactNode;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const next = stripEdges(list.scrollLeft, list.clientWidth, list.scrollWidth);
    setEdges((was) => (was.left === next.left && was.right === next.right ? was : next));
  }, []);

  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  // Only the row's own scroll position is set, so the page never moves.
  useEffect(() => {
    const list = listRef.current;
    const current = list?.querySelector<HTMLElement>("[aria-current]");
    if (list && current) {
      const row = list.getBoundingClientRect();
      const link = current.getBoundingClientRect();
      list.scrollLeft += link.left - row.left - (list.clientWidth - link.width) / 2;
    }
    measure();
  }, [currentKey, measure]);

  // Laid over the row, so the first link starts on the column's edge.
  const arrow =
    "pointer-events-none absolute inset-y-0 z-10 flex items-center bg-ground text-ink";

  return (
    <div className="relative border-b border-line">
      {edges.left && (
        <span aria-hidden="true" className={`${arrow} left-0`}>
          <ChevronLeft className="h-4 w-4" />
        </span>
      )}
      <ul
        ref={listRef}
        onScroll={measure}
        className="ss-scroll flex scroll-px-6 gap-x-6 overflow-x-auto lg:flex-wrap lg:overflow-visible"
      >
        {children}
      </ul>
      {edges.right && (
        <span aria-hidden="true" className={`${arrow} right-0`}>
          <ChevronRight className="h-4 w-4" />
        </span>
      )}
    </div>
  );
}
