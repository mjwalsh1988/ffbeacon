"use client";

/**
 * The Hurry-Up clock (plan 18A.7). The seconds are a visible text node, set
 * as the largest thing on the screen, never aria-hidden and never inside a
 * live region, so the every-second change is silent and the figure is still
 * readable on demand; the timer live region (plan 8.3) is a sibling owned by
 * countdown.tsx. Under the figure a decorative bar depletes once a second.
 * The number is accent until 10 seconds, then warning, then danger from 5.
 * Under reduced motion the bar stays full and only the colors change.
 */

import { useReducedMotion } from "@/lib/long-shot/use-reduced-motion";

export function clockColor(seconds: number): string {
  if (seconds <= 5) return "text-signal-danger";
  if (seconds <= 10) return "text-signal-warning";
  return "text-accent";
}

export function ClockBadge({ seconds, limit }: { seconds: number; limit: number }) {
  const reduced = useReducedMotion();
  const share = limit > 0 ? Math.max(0, Math.min(1, seconds / limit)) : 0;
  const width = reduced ? 100 : share * 100;
  return (
    <div className="w-full">
      <p
        className={`ss-display text-[clamp(96px,30vw,168px)] tabular-nums ${clockColor(seconds)}`}
        style={{ lineHeight: 0.85 }}
      >
        {seconds}
        <span className="sr-only"> seconds left</span>
      </p>
      <div className="ss-bar ss-bar-sm mt-3" aria-hidden="true">
        <div
          className="ss-bar-fill bg-accent"
          style={{ width: `${width}%`, transition: reduced ? "none" : "width 1s linear" }}
        />
      </div>
    </div>
  );
}
