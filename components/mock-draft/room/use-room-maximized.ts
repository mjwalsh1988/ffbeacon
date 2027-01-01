"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { isPageCovered } from "@/lib/dialog-layer";
import { useRoomAnnouncer } from "../room-announcer";
import { takesTyping } from "../takes-typing";
import { useLatestCallback } from "../use-latest-callback";
import { useMedia } from "../visuals/use-media";
import { MAXIMIZED_ATTRIBUTE, ROOM_MOVED_EVENT } from "./maximized-attribute";
import { playUndock, type Box, type UndockParts } from "./undock-motion";

/**
 * Whether the room has the whole screen (design spec 4, section 11). The choice stays in this
 * browser. The layout is all CSS, from one attribute on the root element, so a change draws
 * nothing in the room again: app/globals.css hides the site and the room-max: classes do the rest.
 */

export const MAXIMIZED_KEY = "md-room-maximized";
/** Under this the room has the screen's width already. */
const DESKTOP = "(min-width: 1024px)";
const REDUCED = "(prefers-reduced-motion: reduce)";

function readChoice(): boolean {
  try {
    return window.localStorage?.getItem(MAXIMIZED_KEY) === "on";
  } catch {
    return false;
  }
}

function saveChoice(on: boolean) {
  try {
    window.localStorage?.setItem(MAXIMIZED_KEY, on ? "on" : "off");
  } catch {
    // With storage blocked the choice lasts while the room is open.
  }
}

const boxOf = (element: HTMLElement | null): Box | null => element?.getBoundingClientRect?.() ?? null;

const tellMoved = () => void window.dispatchEvent?.(new Event(ROOM_MOVED_EVENT));

/**
 * True for a control that is held at the top of the screen already. The page's scroll padding is
 * that same strip, so scrolling such a control into view would only move the page under it.
 */
function isHeldAtTop(element: Element): boolean {
  if (!element.closest?.("[data-room-bar]")) return false;
  const { style } = document.documentElement;
  const held = ["--md-band-h", "--md-links-h"].reduce(
    (sum, name) => sum + (parseFloat(style.getPropertyValue?.(name) ?? "") || 0),
    0,
  );
  const { top } = element.getBoundingClientRect();
  return top >= 0 && top <= held;
}

export interface RoomMaximized {
  /** False under 1024 px, where there is nothing to choose. */
  available: boolean;
  maximized: boolean;
  toggle: () => void;
}

export function useRoomMaximized(parts: {
  pageRef: RefObject<HTMLElement | null>;
  sheetRef: RefObject<HTMLElement | null>;
  lineRef: RefObject<HTMLElement | null>;
}): RoomMaximized {
  const { pageRef, sheetRef, lineRef } = parts;
  const announcer = useRoomAnnouncer();
  const available = useMedia(DESKTOP);
  const [wanted, setWanted] = useState(false);
  // Before the first paint, and never as a difference from what a server drew.
  useLayoutEffect(() => setWanted(readChoice()), []);
  const maximized = available && wanted;

  /** Where the room was when the reader pressed. Null for a change nobody pressed for. */
  const before = useRef<Box | null>(null);
  const endMotion = useRef<() => void>(() => {});

  const toggle = useLatestCallback(() => {
    endMotion.current();
    before.current = boxOf(pageRef.current);
    const next = !maximized;
    setWanted(next);
    saveChoice(next);
    announcer.now(next ? "Draft room maximized." : "Draft room restored.");
  });

  useLayoutEffect(() => {
    const root = document.documentElement;
    endMotion.current();
    if (maximized) root.setAttribute(MAXIMIZED_ATTRIBUTE, "");
    else root.removeAttribute(MAXIMIZED_ATTRIBUTE);
    tellMoved();

    const from = before.current;
    before.current = null;
    const page = pageRef.current;
    const now = boxOf(page);
    if (!from || !page || !now) return;
    // At its top the room goes to the top of the page. Further down it keeps its place.
    const top = from.top < 0 ? now.top + window.scrollY - from.top : 0;
    window.scrollTo?.({ top, behavior: "instant" });
    const at = document.activeElement;
    if (at && at !== document.body && page.contains(at) && !isHeldAtTop(at)) {
      at.scrollIntoView?.({ block: "nearest", behavior: "instant" });
    }

    const to = boxOf(page);
    const { current: sheet } = sheetRef;
    const { current: line } = lineRef;
    if (!to || !sheet || !line || window.matchMedia?.(REDUCED).matches) return;
    const moving: UndockParts = { page, sheet, line };
    endMotion.current = playUndock(moving, from, to, maximized, {
      width: root.clientWidth,
      height: window.innerHeight,
    }, tellMoved);
  }, [maximized, pageRef, sheetRef, lineRef]);

  // The site comes back with any way out of the room.
  useLayoutEffect(
    () => () => {
      endMotion.current();
      document.documentElement.removeAttribute(MAXIMIZED_ATTRIBUTE);
    },
    [],
  );

  const onKeyDown = useCallback(
    (event: KeyboardEvent) => {
      // A held key repeats, and its first press may have closed a dialog.
      if (event.key !== "Escape" || event.defaultPrevented || event.repeat) return;
      if (isPageCovered() || document.body.querySelector('[aria-modal="true"]')) return;
      if (takesTyping(document.activeElement)) return;
      event.preventDefault();
      toggle();
    },
    [toggle],
  );
  // On the window, so every layer that listens on the document has had the key already.
  useEffect(() => {
    if (!maximized) return;
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [maximized, onKeyDown]);

  return { available, maximized, toggle };
}
