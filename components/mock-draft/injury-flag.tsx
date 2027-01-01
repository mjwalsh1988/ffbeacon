"use client";

import { injurySentence } from "@/lib/mock-draft/injury-words";
import type { InjuryInfo, InjuryLevel } from "@/lib/mock-draft/types";
import { TipButton } from "./tip-button";

export { placeBubble } from "./tip-button";

/** Three outlines and three fills, so the level reads with no color. */
export function InjuryShape({ level }: { level: InjuryLevel }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
      data-level={level}
      className="[forced-color-adjust:auto]"
    >
      {level === 1 && (
        <path
          d="M2 2h12v12H2z M8 5v6 M5 8h6"
          fill="none"
          strokeWidth="1.25"
          className="stroke-ink-subtle [.ss-row-mine_&]:stroke-current forced-colors:stroke-[CanvasText]"
        />
      )}
      {level === 2 && (
        <>
          <path
            d="M8 0.75 15.25 8 8 15.25 0.75 8z"
            strokeWidth="1"
            className="fill-lamp stroke-on-lamp forced-colors:fill-[CanvasText] forced-colors:stroke-[CanvasText]"
          />
          <path
            d="M8 5v6 M5 8h6"
            strokeWidth="1.5"
            className="stroke-on-lamp forced-colors:stroke-[Canvas]"
          />
        </>
      )}
      {level === 3 && (
        <>
          <path
            d="M5 1h6l4 4v6l-4 4H5l-4-4V5z"
            strokeWidth="2"
            className="fill-flare stroke-ink forced-colors:fill-[CanvasText] forced-colors:stroke-[CanvasText]"
          />
          <path
            d="M8 4.5v7 M4.5 8h7"
            strokeWidth="2.5"
            className="stroke-on-flare forced-colors:stroke-[Canvas]"
          />
        </>
      )}
    </svg>
  );
}

/**
 * The injury flag beside a player's name. The whole sentence is the button's
 * name; the bubble repeats it for the eyes and is hidden from screen readers.
 */
export function InjuryFlag({
  name,
  injury,
  size = "inline",
  rowId,
}: {
  name: string;
  injury: InjuryInfo | null | undefined;
  size?: "inline" | "card";
  /** Set in a list row, for the row focus keeper. */
  rowId?: string;
}) {
  // An injury that clears takes the button and its bubble with it.
  if (!injury?.level) return null;
  const sentence = injurySentence(injury);
  if (!sentence) return null;

  return (
    <TipButton
      sentence={sentence}
      aria-label={`Injury, ${name}. ${sentence}`}
      data-row-id={rowId}
      data-row-control={rowId ? "injury" : undefined}
      className={`relative inline-flex shrink-0 items-center justify-center align-middle focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus ${
        // 44 by 44 to press. In a row the negative margins keep the row's height and
        // put the picture, not its empty box, one gap from what is beside it.
        size === "card" ? "h-11 w-11" : "h-11 w-11 -my-3 -mx-3.5"
      }`}
    >
      <InjuryShape level={injury.level} />
    </TipButton>
  );
}
