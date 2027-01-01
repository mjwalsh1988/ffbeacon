"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";

/** Which teams of a wide board are in view, and a way to move to the ones that are not. */

export interface VisibleTeams {
  first: number;
  last: number;
}

/** A column counts as seen when all but this much of it is. */
const SLACK = 8;

const REDUCED = "(prefers-reduced-motion: reduce)";

const columnsOf = (box: HTMLElement) => Array.from(box.querySelectorAll<HTMLElement>('th[scope="col"]'));

/** Null until measured, and while every team fits. */
export function useVisibleTeams(boxRef: RefObject<HTMLElement | null>, on: boolean, teams: number) {
  const [seen, setSeen] = useState<VisibleTeams | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!on || !box || typeof ResizeObserver === "undefined") {
      setSeen(null);
      return;
    }
    const measure = () => {
      const [round, ...columns] = columnsOf(box);
      const left = box.scrollLeft + (round?.offsetWidth ?? 0) - SLACK;
      const right = box.scrollLeft + box.clientWidth + SLACK;
      const inView = columns.flatMap((column, index) =>
        column.offsetLeft >= left && column.offsetLeft + column.offsetWidth <= right ? [index + 1] : [],
      );
      const first = inView[0];
      const last = inView[inView.length - 1];
      const next = first === undefined || last === undefined || inView.length === columns.length ? null : { first, last };
      setSeen((old) => (old?.first === next?.first && old?.last === next?.last ? old : next));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    box.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      box.removeEventListener("scroll", measure);
    };
  }, [boxRef, on, teams]);

  /** On to the first team past the right edge, or back to the last one before the left. */
  const move = useCallback(
    (way: 1 | -1) => {
      const box = boxRef.current;
      if (!box || !seen) return;
      const [round, ...columns] = columnsOf(box);
      const target = columns[way === 1 ? seen.last : seen.first - 2];
      if (!round || !target) return;
      const left =
        way === 1
          ? target.offsetLeft - round.offsetWidth
          : Math.max(0, target.offsetLeft + target.offsetWidth - box.clientWidth);
      box.scrollTo({ left, behavior: window.matchMedia?.(REDUCED).matches ? "auto" : "smooth" });
    },
    [boxRef, seen],
  );

  return { seen, move };
}
