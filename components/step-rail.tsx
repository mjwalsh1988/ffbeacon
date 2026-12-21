/**
 * The one step rail behind the three setup flows that show one: League Pulse,
 * On The Clock and the Free Agent Finder.
 *
 * Each tool keeps its own step text in a thin file beside its page and names a
 * variant here. The three variants are three different designs, and each one
 * reproduces the markup its tool rendered before the rails were merged, byte
 * for byte (components/step-rail.test.tsx holds the strings).
 *
 * Always an ordered list with aria-current="step" on the current step and a
 * state word for a screen reader, so the state is never carried by color
 * alone. Static, no motion, no hooks, so it renders on the server or inside a
 * client component.
 */

import { Check, CircleCheck } from "lucide-react";

export type StepRailStep = {
  /** The step's name, or its whole sentence in the "sentence" variant. */
  label: string;
  /** A second, quieter line. Not drawn by the "sentence" variant. */
  hint?: string;
};

/**
 * - "tag": League Pulse. Lamp tag on the current step, rule under each step.
 * - "bar": On The Clock. Heavy rule over the current step, steps wrap.
 * - "sentence": Free Agent Finder. One sentence per step, violet current step,
 *   no nav landmark, and the state word comes before the sentence.
 */
export type StepRailVariant = "tag" | "bar" | "sentence";

type StepState = "done" | "current" | "upcoming";

const SUFFIX_WORD: Record<StepState, string> = {
  done: "Completed",
  current: "Current step",
  upcoming: "Upcoming",
};

export function StepRail({
  steps,
  current,
  variant,
  label,
}: {
  steps: readonly StepRailStep[];
  /** The current step, counted from 1. Every step before it is done. */
  current: number;
  variant: StepRailVariant;
  /** The nav landmark's name. Required by "tag" and "bar", unused by "sentence". */
  label?: string;
}) {
  const stateOf = (index: number): StepState => {
    const n = index + 1;
    return n < current ? "done" : n === current ? "current" : "upcoming";
  };

  if (variant === "sentence") {
    return (
      <ol className="mt-6 grid max-w-3xl gap-0 text-left sm:grid-cols-3 sm:gap-6">
        {steps.map((step, i) => {
          const state = stateOf(i);
          return (
            <li
              key={i}
              aria-current={state === "current" ? "step" : undefined}
              className={`flex items-start gap-3 border-b border-line-soft py-3 text-[15px] leading-relaxed last:border-b-0 sm:border-b-0 sm:pt-3 ${
                state === "current" ? "font-semibold text-ink" : "text-ink-muted"
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-6 w-6 shrink-0 items-center justify-center font-mono text-[11px] font-bold ${
                  state === "done"
                    ? "bg-ink text-ground"
                    : state === "current"
                      ? "bg-violet text-on-violet"
                      : "border border-line text-ink-subtle"
                }`}
              >
                {state === "done" ? (
                  <CircleCheck className="h-3.5 w-3.5" />
                ) : (
                  i + 1
                )}
              </span>
              <span>
                {state === "done" && <span className="sr-only">Done: </span>}
                {state === "current" && (
                  <span className="sr-only">Current step: </span>
                )}
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    );
  }

  const tag = variant === "tag";
  return (
    <nav aria-label={label}>
      <ol
        role="list"
        className={
          tag
            ? "ss-rule-section grid gap-x-8 sm:grid-cols-3"
            : "flex flex-wrap items-stretch gap-2 sm:gap-3"
        }
      >
        {steps.map((step, i) => {
          const state = stateOf(i);
          const liClass = tag
            ? "flex items-center gap-3 border-b border-line-soft py-4 last:border-b-0 sm:border-b-0"
            : `flex min-w-[8.5rem] flex-1 items-center gap-3 pb-2 pt-3 ${
                state === "current"
                  ? "border-t-[3px] border-line-strong"
                  : "border-t border-line"
              }`;
          const badgeClass = tag
            ? `ss-tag flex h-8 w-8 shrink-0 items-center justify-center ${
                state === "current"
                  ? "ss-tag-lamp"
                  : state === "done"
                    ? "ss-tag-ink"
                    : ""
              }`
            : `ss-fig flex h-7 w-7 shrink-0 items-center justify-center text-xs font-bold ${
                state === "current"
                  ? "bg-ink text-ground"
                  : state === "done"
                    ? "border border-line text-ink"
                    : "border border-dashed border-ink-subtle text-ink-subtle"
              }`;
          return (
            <li
              key={i}
              aria-current={state === "current" ? "step" : undefined}
              className={liClass}
            >
              <span aria-hidden="true" className={badgeClass}>
                {state === "done" ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className="min-w-0">
                <span
                  className={
                    tag
                      ? "block text-[15px] font-bold text-ink"
                      : "block text-sm font-bold text-ink"
                  }
                >
                  {step.label}
                </span>
                <span
                  className={
                    tag
                      ? "block text-[13px] text-ink-muted"
                      : "block truncate text-xs text-ink-subtle"
                  }
                >
                  {step.hint}
                </span>
              </span>
              <span className="sr-only">({SUFFIX_WORD[state]})</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
