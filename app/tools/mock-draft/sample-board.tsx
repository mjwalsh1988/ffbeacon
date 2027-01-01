"use client";

import { useEffect, useId, useRef, useState } from "react";

/**
 * A small made-up draft beside the page title (design spec 3, P18): six teams fill three
 * rounds, one pick every 400 ms, then a stamp lands. It runs once. The whole board is in
 * the page from the start and only the drop of each cell is delayed, so with reduced motion
 * the finished board is simply there.
 *
 * The names are "WR1" and the like, so it cannot pass for a real draft. The drawing is
 * decoration, and the words under it say what it shows and name the figure.
 */

const TEAMS = 6;
const STEP_MS = 400;
/** The column filled in for the reader. */
const MINE = 4;
/** In pick order. */
const PICKS = [
  "QB1", "RB1", "WR1", "QB2", "WR2", "RB2",
  "WR3", "QB3", "TE1", "WR4", "RB3", "WR5",
  "RB4", "TE2", "QB4", "WR6", "RB5", "WR7",
] as const;
const STAMP_ID = "sample-stamp";

const FILLS: Record<string, string> = {
  QB: "bg-ink text-ground",
  RB: "bg-violet text-on-violet",
  WR: "bg-wash text-ink",
  TE: "bg-lamp text-on-lamp",
};

/** Cells in the order they are drawn. Round 2 runs right to left, as a snake draft does. */
const CELLS = PICKS.map((_, index) => {
  const round = Math.floor(index / TEAMS);
  const place = round % 2 === 0 ? index % TEAMS : TEAMS - 1 - (index % TEAMS);
  const pick = round * TEAMS + place;
  return { pick, name: PICKS[pick]!, mine: (index % TEAMS) + 1 === MINE };
});

export function SampleBoard({ graded }: { graded: boolean }) {
  const [paused, setPaused] = useState(false);
  const [done, setDone] = useState(false);
  /** A new number draws the board again from its first pick. */
  const [run, setRun] = useState(0);
  const words = useId();
  const stamp = useRef<HTMLSpanElement>(null);
  // The drawing starts before the page's script, so it can end with nobody listening.
  useEffect(() => {
    const drawn = stamp.current?.getAnimations?.();
    if (!drawn || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (drawn.every((animation) => animation.playState === "finished")) setDone(true);
  }, [run]);
  const timing = (afterMs: number) => ({
    animationDelay: `${afterMs}ms`,
    animationPlayState: paused ? "paused" : "running",
  });

  function press() {
    if (!done) return setPaused((was) => !was);
    setDone(false);
    setRun((count) => count + 1);
  }

  return (
    <figure aria-labelledby={words} className="min-w-0 border border-line bg-ground p-4 sm:p-5">
      <div
        key={run}
        aria-hidden="true"
        className="relative"
        onAnimationEnd={(event) => {
          if ((event.target as HTMLElement).id === STAMP_ID) setDone(true);
        }}
      >
        <div className="grid grid-cols-6 gap-1">
          {Array.from({ length: TEAMS }, (_, index) => (
            <span
              key={index}
              className={`ss-fig py-1 text-center text-[11px] font-semibold ${index + 1 === MINE ? "bg-lamp text-on-lamp" : "text-ink-muted"}`}
            >
              {index + 1 === MINE ? "YOU" : index + 1}
            </span>
          ))}
          {CELLS.map(({ pick, name, mine }) => (
            <span
              key={pick}
              className={`relative block h-14 border border-dashed sm:h-16 ${mine ? "border-lamp" : "border-line"}`}
            >
              <span className="ss-fig absolute left-1 top-1 text-[10px] leading-none text-ink-subtle">{pick + 1}</span>
              <span
                className={`md-cell-in absolute -inset-px flex flex-col justify-between border border-line p-1 ${FILLS[name.slice(0, 2)]}`}
                style={timing(pick * STEP_MS)}
              >
                <span className="ss-fig text-[10px] leading-none">{pick + 1}</span>
                <span className="ss-display text-xl sm:text-2xl">{name}</span>
              </span>
            </span>
          ))}
        </div>
        <span
          id={STAMP_ID}
          ref={stamp}
          className="md-stamp-in ss-stamp ss-stamp-r absolute -bottom-3 right-3 border-violet bg-lamp text-on-lamp"
          style={timing(PICKS.length * STEP_MS + 200)}
        >
          {graded ? "Grade B+" : "Draft done"}
        </span>
      </div>
      {/* Not a figcaption, so the button is no part of the name of the figure. */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p id={words} className="min-w-0 flex-1 basis-48 text-sm text-ink-muted">
          <span className="font-bold text-ink">Sample draft.</span>{" "}
          {graded
            ? "Six teams make three rounds of picks, then your team gets a grade."
            : "Six teams make three rounds of picks."}
        </p>
        {/* It stays once the draft is done, so focus is not lost. With reduced motion nothing moves. */}
        <button type="button" onClick={press} className="ss-btn ss-btn-outline ss-btn-sm w-28 shrink-0 motion-reduce:hidden">
          {done ? "Play again" : paused ? "Play" : "Pause"}
          <span className="sr-only"> the sample draft</span>
        </button>
      </div>
    </figure>
  );
}
