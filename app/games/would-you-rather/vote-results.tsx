"use client";

/**
 * Where everybody else landed.
 *
 * THE ANIMATION IS A TRANSITION ON A NUMBER, NOT A SHOW. Both bars grow from
 * nothing to their real share once, over three quarters of a second, and the
 * percentages count up alongside them. That is enough to make the reveal feel
 * like an answer arriving rather than a page repainting, and short enough that
 * nobody waits for it.
 *
 * IT IS ALSO ENTIRELY OPTIONAL. Under `prefers-reduced-motion` the bars and the
 * numbers are painted at their final values on the first frame, with no
 * transition and no timer running at all. The reveal is identical in content
 * either way, because the animation carries nothing the text does not say.
 *
 * NOTHING HERE IS COLOR ONLY. Each side is a ruled column with its team, its
 * percentage and its raw count as real text, the reader's own pick carries the
 * word "your pick" in a tag, and the flat two-part bar under the columns is
 * aria-hidden because the text already says everything it draws.
 */

import { useEffect, useRef, useState } from "react";
import { Check, Users } from "lucide-react";
import type { WyrSide, WyrTally } from "@/lib/would-you-rather/types";
import { SIDE_LABEL } from "./trade-board";

/** How long the bars take to reach their share. */
const GROW_MS = 750;

/**
 * True when the reader has asked the operating system for less movement.
 *
 * READ SYNCHRONOUSLY, IN A LAZY INITIALISER. Reading it in an effect instead
 * cost one commit, and that commit painted the bars full and the numbers final
 * before the effect flipped the flag and sent both back to zero to animate up.
 * A backwards jump is a worse vestibular event than the forward animation it
 * was meant to be guarding. This component only ever mounts after a vote, so
 * there is no server render to hydrate against and no reason to defer the read.
 *
 * Falls back to `true` where matchMedia does not exist, which is the safe way
 * round: no animation.
 */
function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === "undefined" || !window.matchMedia) return true;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/**
 * Counts from zero to `target` over `GROW_MS`, or lands on it immediately.
 *
 * Starts at the target rather than at zero, so the very first server-rendered
 * or motion-reduced frame already shows the real number and nothing ever
 * flashes a wrong percentage.
 */
function useCountUp(target: number, animate: boolean): number {
  const [value, setValue] = useState(target);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    if (!animate) {
      setValue(target);
      return;
    }
    const started = performance.now();
    setValue(0);
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / GROW_MS);
      // Same ease-out curve as the bar's CSS transition, so the number and the
      // bar it sits beside arrive together.
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [target, animate]);

  return value;
}

export function VoteResults({
  tally,
  yourSide,
  crowdVsModel,
}: {
  tally: WyrTally;
  yourSide: WyrSide;
  /** One sentence on the crowd against the model. Null before there is a crowd. */
  crowdVsModel: string | null;
}) {
  const reduced = usePrefersReducedMotion();
  const animate = !reduced;
  const [grown, setGrown] = useState(false);

  useEffect(() => {
    if (!animate) {
      setGrown(true);
      return;
    }
    setGrown(false);
    // Two frames: one to paint the bars at zero width, one to change it, so the
    // transition has a start state to run from. A single frame occasionally
    // batches into the same paint and the bars simply appear.
    const outer = requestAnimationFrame(() => {
      const inner = requestAnimationFrame(() => setGrown(true));
      frames.push(inner);
    });
    const frames: number[] = [outer];
    return () => frames.forEach((f) => cancelAnimationFrame(f));
  }, [animate, tally.a, tally.b]);

  const pctA = useCountUp(tally.pctA, animate);
  const pctB = useCountUp(tally.pctB, animate);

  const totalLabel = `${tally.total.toLocaleString()} vote${tally.total === 1 ? "" : "s"}`;
  const discordTotal = tally.discordA + tally.discordB;

  const transition = animate
    ? `width ${GROW_MS}ms cubic-bezier(0.16, 1, 0.3, 1)`
    : undefined;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="flex items-center gap-1.5 text-base font-bold text-ink">
          <Users aria-hidden="true" className="h-4 w-4" />
          How the room voted
        </p>
        <p className="text-sm text-ink-muted">
          {totalLabel}
          {discordTotal > 0
            ? `, including ${discordTotal.toLocaleString()} from the Discord poll`
            : ""}
        </p>
      </div>

      {/* The two shares as real text, in two ruled columns. The bar below is a
          flat picture of the same split and is hidden from assistive tech, so
          no figure is read twice. */}
      <div className="mt-4 grid grid-cols-2 gap-6">
        {(["a", "b"] as WyrSide[]).map((side) => {
          const shown = side === "a" ? pctA : pctB;
          const count = side === "a" ? tally.a : tally.b;
          const mine = side === yourSide;
          return (
            <div key={side} className="border-t border-line-soft pt-4">
              <p className="flex flex-wrap items-center gap-2 text-base font-bold text-ink">
                {SIDE_LABEL[side]}
                {mine && (
                  <span className="ss-tag ss-tag-lamp inline-flex items-center gap-1">
                    <Check aria-hidden="true" className="h-3 w-3" />
                    your pick
                  </span>
                )}
              </p>
              <p className="ss-display mt-2 text-[clamp(44px,8vw,72px)] text-ink">
                <span className="ss-fig">{shown}%</span>
              </p>
              <p className="ss-fig mt-1 text-sm text-ink-muted">
                {count.toLocaleString()} {count === 1 ? "vote" : "votes"}
              </p>
            </div>
          );
        })}
      </div>

      <div aria-hidden="true" className="ss-bar mt-4 flex overflow-hidden">
        <div
          className="ss-bar-fill shrink-0"
          style={{ width: `${grown ? tally.pctA : 0}%`, transition }}
        />
        <div
          className="h-full shrink-0 border-l-2 border-line bg-wash"
          style={{ width: `${grown ? tally.pctB : 0}%`, transition }}
        />
      </div>

      {crowdVsModel && (
        <p className="mt-6 border-t border-line-soft pt-3 text-base leading-relaxed text-ink-muted">
          {crowdVsModel}
        </p>
      )}
    </div>
  );
}
