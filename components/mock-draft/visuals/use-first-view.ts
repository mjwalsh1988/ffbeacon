"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * Plays a short entrance the first time a part is seen in this browser tab.
 *
 * The part is on the page from the server and stays readable: nothing waits for the
 * motion, and nothing moves focus. With reduced motion, or in a browser without these
 * features, it does nothing.
 */

const REDUCED = "(prefers-reduced-motion: reduce)";

function seenBefore(key: string): boolean {
  try {
    if (sessionStorage.getItem(key)) return true;
    sessionStorage.setItem(key, "1");
    return false;
  } catch {
    // Storage can be blocked. Then it plays once for each load.
    return false;
  }
}

/** True when this element, in this browser, for this reader, may move. */
function mayMove(element: HTMLElement): boolean {
  return (
    typeof IntersectionObserver !== "undefined" &&
    typeof element.animate === "function" &&
    !window.matchMedia?.(REDUCED).matches
  );
}

/** `key` names the part for this tab. `play` starts the motion on the element. */
export function useFirstView<T extends HTMLElement>(key: string, play: (element: T) => void): RefObject<T | null> {
  const ref = useRef<T>(null);
  const latest = useRef(play);
  latest.current = play;
  useEffect(() => {
    const element = ref.current;
    if (!element || !mayMove(element)) return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      if (!seenBefore(key)) latest.current(element);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [key]);
  return ref;
}

/**
 * The same for each child of a list by itself, so on a phone one below the screen waits
 * until it is scrolled to. `order` counts the children that came into view together.
 */
export function useEachFirstView<T extends HTMLElement>(
  key: string,
  play: (child: HTMLElement, order: number) => void,
): RefObject<T | null> {
  const ref = useRef<T>(null);
  const latest = useRef(play);
  latest.current = play;
  useEffect(() => {
    const children = Array.from(ref.current?.children ?? []) as HTMLElement[];
    if (!children[0] || !mayMove(children[0])) return;
    const observer = new IntersectionObserver((entries) => {
      entries
        .flatMap(({ isIntersecting, target }) => (isIntersecting ? [target as HTMLElement] : []))
        .filter((child) => {
          observer.unobserve(child);
          return !seenBefore(`${key}:${children.indexOf(child)}`);
        })
        .forEach((child, order) => latest.current(child, order));
    });
    children.forEach((child) => observer.observe(child));
    return () => observer.disconnect();
  }, [key]);
  return ref;
}

const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";

/** A stamp landing: a little too large and tilted, then flat in place. */
export function stampIn(element: HTMLElement): void {
  element.animate(
    [
      { transform: "scale(1.25) rotate(3deg)", opacity: 0.2 },
      { transform: "scale(1) rotate(0deg)", opacity: 1 },
    ],
    { duration: 220, easing: EASE },
  );
}

/** A wipe in from the left. Those seen together follow one another. */
export function wipeIn(element: HTMLElement, order: number): void {
  element.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }], {
    duration: 260,
    delay: order * 60,
    easing: EASE,
    fill: "backwards",
  });
}
