"use client";

import { useRef, type PointerEvent, type ReactNode, type RefObject } from "react";
import {
  ChevronDown,
  ChevronUp,
  ChevronsDown,
  ChevronsLeft,
  ChevronsRight,
  ChevronsUp,
  PanelBottom,
  PanelRight,
  type LucideIcon,
} from "lucide-react";
import type { TrayState } from "@/lib/mock-draft/tray-layout";

/**
 * The tray's title and its buttons, which never scroll away (design spec 4, 1.3 and 2.1).
 * The position button is always last and every button keeps its key, so when the tray moves
 * the pressed one is the same element and keeps focus.
 */

/** A press of the grip that moves less than this, in pixels, is a tap. */
const DRAG_MIN = 12;
const BUTTON = "ss-btn ss-btn-outline ss-btn-sm !gap-1.5 !px-2.5 whitespace-nowrap";

export interface TrayHeaderProps {
  titleId: string;
  bodyId: string;
  headerRef: RefObject<HTMLDivElement | null>;
  headingRef: RefObject<HTMLHeadingElement | null>;
  state: TrayState;
  open: boolean;
  tall: boolean;
  finished: boolean;
  /** "Tray half open.", for the buttons that change it. */
  stateWords: string;
  myTurn: boolean;
  /** The turn lines, where they are drawn in the header. */
  turnLines?: ReactNode;
  onWidth: (pressed: HTMLElement) => void;
  onSize: () => void;
  onOpen: () => void;
  onPlace: (pressed: HTMLElement) => void;
  /** How far up a drag of the grip went, in pixels. */
  onDrag: (up: number) => void;
}

export function TrayHeader({
  titleId,
  bodyId,
  headerRef,
  headingRef,
  state,
  open,
  tall,
  finished,
  stateWords,
  myTurn,
  turnLines,
  onWidth,
  onSize,
  onOpen,
  onPlace,
  onDrag,
}: TrayHeaderProps) {
  const dragFrom = useRef<number | null>(null);
  const phone = state.place === "phone";
  /** The turn lines are under the title. Across the bottom there is room for them beside it. */
  const stacked = state.place !== "bottom";
  /** Opening and closing are for a tray that lies over the board. */
  const moves = state.place !== "side" && !finished;
  const dragEnd = (event: PointerEvent) => {
    const from = dragFrom.current;
    dragFrom.current = null;
    if (from === null) return;
    const up = from - event.clientY;
    if (Math.abs(up) >= DRAG_MIN) onDrag(up);
    // On a phone the grip lies over the button's press area, so a tap on it is a press.
    else if (phone) onOpen();
  };
  const button = (
    key: string,
    Icon: LucideIcon,
    word: string,
    more: string,
    onPress: (pressed: HTMLElement) => void,
    opens = false,
  ) => (
    <button
      key={key}
      type="button"
      // On a phone a press anywhere on the bar is a press of this one button.
      className={`${BUTTON} ${opens && phone ? "after:absolute after:inset-0 after:content-['']" : ""}`}
      aria-expanded={opens ? open : undefined}
      aria-controls={opens ? bodyId : undefined}
      aria-describedby={opens || key === "size" ? `${bodyId}-state` : undefined}
      onClick={(event) => onPress(event.currentTarget)}
    >
      <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
      <span>
        {word}
        <span className="sr-only">{more}</span>
      </span>
    </button>
  );
  return (
    <div
      ref={headerRef}
      data-tray-header=""
      className={`relative flex min-h-[52px] shrink-0 items-center justify-between gap-x-3 py-0.5 ${PAD[state.place]} ${myTurn ? "ss-row-mine" : "bg-wash"}`}
    >
      {moves && (
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-1/2 z-[1] flex w-12 -translate-x-1/2 cursor-grab touch-none justify-center pt-1"
          onPointerDown={(event) => {
            dragFrom.current = event.clientY;
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }}
          onPointerUp={dragEnd}
          onPointerCancel={() => {
            dragFrom.current = null;
          }}
        >
          <span className="h-1 w-10 bg-line" />
        </div>
      )}
      <div className={stacked ? `min-w-0 flex-1 ${turnLines ? "pt-1" : ""}` : "shrink-0"}>
        <div className="flex items-center gap-x-2 gap-y-0.5 max-[359px]:flex-wrap">
          <h3
            id={titleId}
            ref={headingRef}
            tabIndex={-1}
            className={`ss-display whitespace-nowrap !leading-none text-ink ${stacked ? "text-xl" : "text-2xl"}`}
          >
            Draft from here
          </h3>
          {myTurn && <span className="ss-tag ss-tag-lamp !py-[3px]">Your turn</span>}
        </div>
        {stacked && turnLines && <div className="mt-0.5">{turnLines}</div>}
      </div>
      {!stacked && turnLines && <div className="min-w-0 flex-1 px-3">{turnLines}</div>}
      {!finished && (
        <div className="flex shrink-0 gap-2">
          {moves && (
            <span id={`${bodyId}-state`} className="sr-only">
              {stateWords}
            </span>
          )}
          {state.canWiden &&
            (state.wide
              ? button("width", ChevronsRight, "Narrower", " draft tray", onWidth)
              : button("width", ChevronsLeft, "Wider", " draft tray", onWidth))}
          {state.place === "bottom" &&
            open &&
            (tall
              ? button("size", ChevronsDown, "Shorter", " draft tray", onSize)
              : button("size", ChevronsUp, "Taller", " draft tray", onSize))}
          {moves &&
            (open
              ? button("open", ChevronDown, "Close", " draft tray", onOpen, true)
              : button("open", ChevronUp, "Open", " draft tray", onOpen, true))}
          {state.canMove &&
            (state.place === "side"
              ? button("place", PanelBottom, "To bottom", ", move draft tray", onPlace)
              : button("place", PanelRight, "To side", ", move draft tray", onPlace))}
        </div>
      )}
    </div>
  );
}

/**
 * The room at each side of the tray. At the bottom its text lines up with the page. On a screen
 * wider than 2000 px, where a maximized room has no sides, everything in it is at most 2000 px
 * wide and centered. vw and not a percentage, as the list has a scrollbar and the header has none.
 */
export const PAD: Record<TrayState["place"], string> = {
  side: "px-3",
  phone: "px-3",
  bottom: "pl-[max(16px,var(--md-bleed-l,0px),calc((100vw_-_2000px)/2))] pr-[max(16px,var(--md-bleed-r,0px),calc((100vw_-_2000px)/2))]",
};
