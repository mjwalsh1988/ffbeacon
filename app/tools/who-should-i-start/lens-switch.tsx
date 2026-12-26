/**
 * The lens switch: Dynasty, Win now, This week.
 *
 * A lens does not change a single measured number. It changes how much each one
 * counts toward the verdict, which is the honest way to answer "who is better"
 * when the answer genuinely depends on what the reader is trying to do.
 *
 * Generalized for the Head to head tab (two to eight players): the lens now
 * lives entirely in this component's own client state instead of the URL, so a
 * click never changes the page's address and never round-trips to the server.
 * That only works because every lens's numbers are already computed server-side
 * (lib/beacon-breakdown.ts loadBreakdown returns all three at once), so this
 * component receives one fully pre-rendered panel per lens and toggles which
 * one is visible, the exact pattern breakdown-tabs.tsx already uses for the
 * tab list itself: every panel stays mounted, only `hidden` moves. Passing a
 * function as `children` would not survive the server/client boundary (a
 * closure is not serializable), so the caller renders all three panels ahead
 * of time and hands them over as plain nodes.
 *
 * With one lens to show (the offseason, where no week or rest of season is left
 * to decide) there is no chooser: the line saying what it weighs, then its panel.
 *
 * Default lens is "This week": the board's headline verdict above these tabs
 * is always this week's call, so the background tab should open already
 * agreeing with it.
 */

"use client";

import { useId, useState, type ReactNode } from "react";
import { LENSES, type LensId } from "@/lib/breakdown/types";

const DEFAULT_HEAD_TO_HEAD_LENS: LensId = "this-week";

export function LensSwitch({
  panels,
  defaultLens = DEFAULT_HEAD_TO_HEAD_LENS,
  only,
}: {
  /** One pre-rendered panel per lens, built from that lens's GroupEdge. */
  panels: Record<LensId, ReactNode>;
  defaultLens?: LensId;
  /** The one lens that is true to show. Its panel is the only one rendered. */
  only?: LensId;
}) {
  const headingId = useId();
  const blurbId = useId();
  const [active, setActive] = useState<LensId>(defaultLens);
  const activeLens = LENSES.find((l) => l.id === active) ?? LENSES[0];

  if (only) {
    const lens = LENSES.find((l) => l.id === only) ?? LENSES[0];
    return (
      <div className="border-t border-line pt-6">
        <p className="text-sm leading-relaxed text-ink-muted">{lens.blurb}</p>
        <div className="mt-6">{panels[lens.id]}</div>
      </div>
    );
  }

  return (
    <div>
      <div className="border-t border-line pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="text-base font-bold text-ink" id={headingId}>
            What are you trying to decide?
          </h3>
          <p className="text-[11px] text-ink-subtle">
            Same numbers, weighted for the question you are asking.
          </p>
        </div>

        <div role="group" aria-labelledby={headingId} className="mt-3">
          <ul role="list" className="flex flex-wrap">
            {LENSES.map((lens, lensIndex) => {
              const isActive = lens.id === active;
              return (
                <li key={lens.id} className={lensIndex > 0 ? "-ml-0.5" : undefined}>
                  <button
                    type="button"
                    aria-pressed={isActive}
                    aria-describedby={isActive ? blurbId : undefined}
                    onClick={() => setActive(lens.id)}
                    className="ss-seg"
                  >
                    {lens.label}
                    {isActive && <span className="sr-only">, selected</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <p id={blurbId} className="mt-3 text-sm leading-relaxed text-ink-muted">
          {activeLens.blurb}
        </p>
      </div>

      {LENSES.map((lens) => (
        <div key={lens.id} hidden={lens.id !== active} className="mt-6">
          {panels[lens.id]}
        </div>
      ))}
    </div>
  );
}
