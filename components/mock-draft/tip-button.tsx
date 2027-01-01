"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { useTooltipDismiss } from "@/components/info-tooltip";

/** Gap to the screen edge, and between the trigger and the bubble, in CSS px. */
const EDGE = 8;
const GAP = 8;
/** Time the pointer has to cross from the trigger to the bubble. */
const CLOSE_DELAY_MS = 150;

interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** Below the trigger, above it when there is no room, always inside the screen. */
export function placeBubble(
  trigger: Box,
  bubble: { width: number; height: number },
  screen: { width: number; height: number },
): { left: number; top: number } {
  const centered = (trigger.left + trigger.right) / 2 - bubble.width / 2;
  const left = Math.max(EDGE, Math.min(centered, screen.width - EDGE - bubble.width));
  const below = trigger.bottom + GAP;
  const fitsBelow = below + bubble.height <= screen.height - EDGE;
  const above = trigger.top - GAP - bubble.height;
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

/** True once the trigger has scrolled off the screen or out of its scroll box. */
function hasLeftView(el: HTMLElement, screen: { width: number; height: number }): boolean {
  const trigger = el.getBoundingClientRect();
  if (outside(trigger, { top: 0, left: 0, bottom: screen.height, right: screen.width })) return true;
  if (typeof window.getComputedStyle !== "function") return false;
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    const style = window.getComputedStyle(node);
    if (`${style.overflowX} ${style.overflowY}`.replace(/visible/g, "").trim() === "") continue;
    if (outside(trigger, node.getBoundingClientRect())) return true;
  }
  return false;
}

const screenSize = () => ({
  width: document.documentElement.clientWidth,
  height: document.documentElement.clientHeight,
});

/**
 * A small button with a bubble for the eyes. It opens on hover, focus and tap, closes on
 * Escape, blur and an outside press, and stays while the pointer is on the bubble (WCAG
 * 1.4.13). The bubble is hidden from screen readers, so the caller gives the button the
 * sentence as its name or its description. It is drawn on the body so a scrolling board or
 * tray cannot clip it, above the confirm step.
 */
export function TipButton({
  sentence,
  children,
  ...button
}: { sentence: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const [shown, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useTooltipDismiss(shown, setOpen, buttonRef, bubbleRef);

  const stay = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => stay, [stay]);

  const show = () => {
    stay();
    setOpen(true);
  };
  const leave = () => {
    stay();
    timer.current = setTimeout(() => {
      if (document.activeElement !== buttonRef.current) setOpen(false);
    }, CLOSE_DELAY_MS);
  };

  const place = useCallback(() => {
    const trigger = buttonRef.current;
    const bubble = bubbleRef.current;
    if (!trigger || !bubble) return;
    const { width, height } = bubble.getBoundingClientRect();
    setAt(placeBubble(trigger.getBoundingClientRect(), { width, height }, screenSize()));
  }, []);

  useLayoutEffect(() => {
    if (!shown) {
      setAt(null);
      return;
    }
    place();
    const onScroll = () => {
      const trigger = buttonRef.current;
      if (trigger && hasLeftView(trigger, screenSize())) setOpen(false);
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

  return (
    <>
      <button
        {...button}
        ref={buttonRef}
        type="button"
        onClick={show}
        onFocus={show}
        onBlur={() => setOpen(false)}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") show();
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") leave();
        }}
      >
        {children}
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
            // A press on the text must not take focus from the trigger.
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => e.stopPropagation()}
            // The border shows only in forced colors, where the fill is lost. The
            // clear strip covers the gap to the trigger, so a slow pointer can cross.
            className="fixed z-[80] block w-60 max-w-[calc(100vw-1rem)] border border-ink before:absolute before:inset-x-0 before:-inset-y-[9px] before:content-[''] bg-ink px-3 py-2 text-left font-sans text-sm font-normal normal-case leading-snug tracking-normal text-ground"
          >
            {sentence}
          </span>,
          document.body,
        )}
    </>
  );
}
