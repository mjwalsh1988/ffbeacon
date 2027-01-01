"use client";

import { useRef } from "react";
import { keepSame } from "@/lib/mock-draft/room-store";

/**
 * The value as the object it was for as long as it says the same. For something worked out
 * on each render and given to a memoized part, which a new object would draw again.
 */
export function useSame<T>(value: T): T {
  const held = useRef(value);
  held.current = keepSame(held.current, value);
  return held.current;
}
