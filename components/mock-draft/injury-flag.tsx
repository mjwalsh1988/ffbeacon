"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTooltipDismiss } from "@/components/info-tooltip";
import { injurySentence } from "@/lib/mock-draft/injury-words";
import type { InjuryInfo, InjuryLevel } from "@/lib/mock-draft/types";

/** Gap to the screen edge, and between the flag and the bubble, in CSS px. */
const EDGE = 8;
const GAP = 8;
/** Time the pointer has to cross from the flag to the bubble. */
const CLOSE_DELAY_MS = 150;

interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** Below the flag, above it when there is no room, always inside the screen. */
export function placeBubble(
  flag: Box,
  bubble: { width: number; height: number },
  screen: { width: number; height: number },
): { left: number; top: number } {
  const centered = (flag.left + flag.right) / 2 - bubble.width / 2;
  const left = Math.max(EDGE, Math.min(centered, screen.width - EDGE - bubble.width));
  const below = flag.bottom + GAP;
  const fitsBelow = below + bubble.height <= screen.height - EDGE;
  const above = flag.top - GAP - bubble.height;
  return { left, top: fitsBelow || above < EDGE ? below : above };
}

function outside(inner: Box, outer: Box): boolean {
  return (
    inner.bottom <= outer.top ||
    inner.top >= outer.bottom ||
    inner.right <= outer.left ||
    inner.left >= outer.right
  );
}

/** True once the flag has scrolled off the screen or out of its scroll box. */
function hasLeftView(el: HTMLElement, screen: { width: number; height: number }): boolean {
  const flag = el.getBoundingClientRect();
  if (outside(flag, { top: 0, left: 0, bottom: screen.height, right: screen.width })) return true;
  if (typeof window.getComputedStyle !== "function") return false;
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    const style = window.getComputedStyle(node);
    if (`${style.overflowX} ${style.overflowY}`.replace(/visible/g, "").trim() === "") continue;
    if (outside(flag, node.getBoundingClientRect())) return true;
  }
  return false;
}

const screenSize = () => ({
  width: document.documentElement.clientWidth,
  height: document.documentElement.clientHeight,
});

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
 * The bubble is drawn on the body so a scrolling board cannot clip it.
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
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sentence = injury?.level ? injurySentence(injury) : null;
  // An injury can clear while the bubble is open. Nothing drawn means nothing
  // may keep listening for Escape.
  const shown = open && sentence !== null;
  useTooltipDismiss(shown, setOpen, buttonRef, bubbleRef);
  useEffect(() => {
    if (sentence === null) setOpen(false);
  }, [sentence]);

  const stay = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => stay, [stay]);

  const leave = () => {
    stay();
    timer.current = setTimeout(() => {
      if (document.activeElement !== buttonRef.current) setOpen(false);
    }, CLOSE_DELAY_MS);
  };

  const place = useCallback(() => {
    const flag = buttonRef.current;
    const bubble = bubbleRef.current;
    if (!flag || !bubble) return;
    const { width, height } = bubble.getBoundingClientRect();
    setAt(placeBubble(flag.getBoundingClientRect(), { width, height }, screenSize()));
  }, []);

  useLayoutEffect(() => {
    if (!shown) {
      setAt(null);
      return;
    }
    place();
    const onScroll = () => {
      const flag = buttonRef.current;
      if (flag && hasLeftView(flag, screenSize())) setOpen(false);
      else place();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
    };
    // A new sentence can change the bubble's height, so it is placed again.
  }, [shown, place, sentence]);

  if (!injury?.level || !sentence) return null;

  const show = () => {
    stay();
    setOpen(true);
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Injury, ${name}. ${sentence}`}
        data-row-id={rowId}
        data-row-control={rowId ? "injury" : undefined}
        onClick={show}
        onFocus={show}
        onBlur={() => setOpen(false)}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") show();
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") leave();
        }}
        className={`relative inline-flex shrink-0 items-center justify-center align-middle focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus ${
          // 44 by 44 to press. In a row the negative margins keep the row's height and
          // put the picture, not its empty box, one gap from what is beside it.
          size === "card" ? "h-11 w-11" : "h-11 w-11 -my-3 -mx-3.5"
        }`}
      >
        <InjuryShape level={injury.level} />
      </button>
      {shown &&
        createPortal(
          <span
            ref={bubbleRef}
            aria-hidden="true"
            role="presentation"
            style={at ?? { left: 0, top: 0, visibility: "hidden" }}
            onPointerEnter={stay}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") leave();
            }}
            // A press on the text must not take focus from the flag.
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => e.stopPropagation()}
            // The border shows only in forced colors, where the fill is lost. The
            // clear strip covers the gap to the flag, so a slow pointer can cross.
            className="fixed z-[60] block w-60 max-w-[calc(100vw-1rem)] border border-ink before:absolute before:inset-x-0 before:-inset-y-[9px] before:content-[''] bg-ink px-3 py-2 text-left text-sm font-normal normal-case leading-snug tracking-normal text-ground"
          >
            {sentence}
          </span>,
          document.body,
        )}
    </>
  );
}
