"use client";

/**
 * Time left on a pick (design spec 5.2).
 *
 * Owns the one countdown the clock band draws, which the room shell can also
 * read for spoken warnings. It only reads the clock. It never speaks.
 */

import { useEffect, useState } from "react";

export interface CountdownInput {
  /** ISO time the pick runs out. Null when nothing is counting down. */
  deadlineAt: string | null;
  /** The frozen time left of a paused room. Null unless paused. */
  pausedRemainingMs: number | null;
  /** Server time minus this browser's time, in ms. */
  serverOffsetMs?: number;
}

/** "0:42" or "5:00". Part seconds round up, so 0:00 means the time is gone. */
export function clockDigits(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Ms left, or null when the pick has no time limit. */
export function useCountdown({
  deadlineAt,
  pausedRemainingMs,
  serverOffsetMs = 0,
}: CountdownInput): number | null {
  const [tick, setTick] = useState(0);
  // A date that cannot be read counts as no deadline.
  const end = deadlineAt === null ? Number.NaN : Date.parse(deadlineAt);
  const msLeft =
    pausedRemainingMs ?? (Number.isFinite(end) ? Math.max(0, end - Date.now() - serverOffsetMs) : null);
  const counting = pausedRemainingMs === null && msLeft !== null && msLeft > 0;

  useEffect(() => {
    if (!counting || deadlineAt === null) return;
    const left = Date.parse(deadlineAt) - Date.now() - serverOffsetMs;
    // Wake just as the shown second changes.
    const timer = setTimeout(() => setTick((last) => last + 1), left % 1000 || 1000);
    return () => clearTimeout(timer);
  }, [counting, deadlineAt, serverOffsetMs, tick]);

  return msLeft;
}
