"use client";

import { TipButton } from "./tip-button";

/**
 * A missing figure in a tight cell: "N/A", one text node. The whole reason is hidden text
 * after it, so it is part of the button's name in every screen reader mode and is said once,
 * and a bubble shows it to the eyes. The 44 by 44 press area is a pseudo element, so the row
 * is no taller. Only a row with a missing figure gets this tab stop.
 */
export function NaFigure({
  note,
  rowId,
  control = "beat",
  fromTop = false,
}: {
  note: string;
  /** Set in a list row, for the row focus keeper. */
  rowId?: string;
  /** Different for each copy of the figure a row holds. */
  control?: string;
  /** Starts the press area at the top of the figure, where a control sits right above it. */
  fromTop?: boolean;
}) {
  const anchor = fromTop ? "before:top-0 before:translate-y-0" : "before:top-1/2 before:-translate-y-1/2";
  return (
    <TipButton
      sentence={note}
      data-row-id={rowId}
      data-row-control={rowId ? control : undefined}
      className={`relative inline-block font-mono font-bold text-ink underline decoration-dotted underline-offset-2 before:absolute before:left-1/2 before:h-11 before:w-11 before:-translate-x-1/2 before:content-[''] focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ${anchor}`}
    >
      N/A
      <span className="sr-only">{`. ${note}`}</span>
    </TipButton>
  );
}
