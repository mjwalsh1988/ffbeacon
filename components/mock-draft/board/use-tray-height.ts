"use client";

import { useEffect, useLayoutEffect, type RefObject } from "react";
import type { TrayState } from "@/lib/mock-draft/tray-layout";
import { ROOM_MOVED_EVENT } from "../room/maximized-attribute";

/**
 * What the page and the tray know of each other's size. On the page it sets how much of the
 * screen the tray covers (--md-tray-h) and how far up a toast sits (--md-toast-lift). On the
 * tray it sets how far it is from each edge of the screen (--md-bleed-l, --md-bleed-r) and
 * how tall the part that stays at the top of its scroller is (--md-tray-stick).
 */

const SHORT_SCREEN = "(max-height: 479px)";
const PAD_TRAY = "calc(var(--tab-bar-h, 0px) + var(--md-tray-h, 0px) + 8px)";
/** With focus inside the tray, padding for it would scroll the board instead. */
const PAD_BAR = "calc(var(--tab-bar-h, 0px) + 8px)";

const heightIfSticky = (node: HTMLElement | null) =>
  node && window.getComputedStyle?.(node).position === "sticky" ? node.offsetHeight : 0;

/**
 * The left and right edge of an element on the page, from layout alone. getBoundingClientRect
 * would add the transform of a room that is being maximized or restored.
 */
function edgesOf(element: HTMLElement): { left: number; right: number } {
  let left = element.offsetLeft;
  for (let node = element.offsetParent as HTMLElement | null; node; node = node.offsetParent as HTMLElement | null) {
    left += node.offsetLeft + (node.clientLeft || 0);
  }
  return { left, right: left + element.offsetWidth };
}

export function useTrayHeight({
  sectionRef,
  toolbarRef,
  chipsRef,
  place,
  open,
  parts,
}: {
  sectionRef: RefObject<HTMLElement | null>;
  toolbarRef: RefObject<HTMLElement | null>;
  chipsRef: RefObject<HTMLElement | null>;
  place: TrayState["place"];
  open: boolean;
  /** Changes when the toolbar or the chips come or go, as those are then other elements. */
  parts: string;
}) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const section = sectionRef.current;
    if (!section) return;
    const measure = () => {
      // Beside the board, or under 480 px of height where it is not sticky, it covers nothing.
      const clear = place === "side" || window.matchMedia?.(SHORT_SCREEN).matches;
      const height = clear ? 0 : (section.offsetHeight ?? 0);
      root.style.setProperty("--md-tray-h", `${height}px`);
      // Over an open phone tray a toast would be on the clock, so there it lies on the last rows.
      root.style.setProperty("--md-toast-lift", `${place === "phone" && open ? 0 : height}px`);
      const stick = heightIfSticky(toolbarRef.current) + heightIfSticky(chipsRef.current);
      section.style.setProperty("--md-tray-stick", `${stick}px`);
      const parent = place === "side" ? null : section.parentElement && edgesOf(section.parentElement);
      section.style.setProperty("--md-bleed-l", `${Math.max(0, parent ? parent.left : 0)}px`);
      section.style.setProperty(
        "--md-bleed-r",
        `${Math.max(0, parent ? root.clientWidth - parent.right : 0)}px`,
      );
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener(ROOM_MOVED_EVENT, measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    for (const node of [section, section.parentElement, toolbarRef.current, chipsRef.current]) {
      if (node) observer?.observe(node);
    }
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener(ROOM_MOVED_EVENT, measure);
    };
  }, [sectionRef, toolbarRef, chipsRef, place, open, parts]);

  useEffect(() => {
    const root = document.documentElement;
    const onFocusIn = (event: Event) => {
      const inside = sectionRef.current?.contains(event.target as Node);
      root.style.scrollPaddingBottom = inside ? PAD_BAR : PAD_TRAY;
    };
    root.style.scrollPaddingBottom = PAD_TRAY;
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      root.style.scrollPaddingBottom = "";
      root.style.setProperty("--md-tray-h", "0px");
      root.style.removeProperty?.("--md-toast-lift");
    };
  }, [sectionRef]);
}
