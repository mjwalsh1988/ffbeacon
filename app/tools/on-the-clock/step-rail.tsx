"use client";

/**
 * Onboarding step rail for the On The Clock setup flow:
 *   1 Connect Sleeper -> 2 Choose draft -> 3 Sync room -> 4 Draft with signals.
 * Rendered as an ordered list with aria-current="step" on the active step and a
 * visually-hidden state word per step (so state is never color-only). Static; no
 * motion.
 */

import { Check } from "lucide-react";

const STEPS = [
  { n: 1, label: "Connect Sleeper", hint: "Enter your username" },
  { n: 2, label: "Choose draft", hint: "Pick an active league" },
  { n: 3, label: "Sync room", hint: "Pull the latest picks" },
  { n: 4, label: "Draft with signals", hint: "Best value, live" },
] as const;

/**
 * `stepOneLabel` and `stepOneHint` exist for the reader whose Sleeper handle is
 * already saved. Step one is done before they arrive, and a rail that still
 * tells them to enter a username is describing somebody else's visit. The
 * caller passes "Connected as @handle" instead.
 */
export function StepRail({
  current,
  stepOneLabel,
  stepOneHint,
}: {
  current: 1 | 2 | 3 | 4;
  stepOneLabel?: string;
  stepOneHint?: string;
}) {
  return (
    <nav aria-label="Setup progress">
      <ol role="list" className="flex flex-wrap items-stretch gap-2 sm:gap-3">
        {STEPS.map((step) => {
          const s =
            step.n === 1
              ? {
                  n: 1 as const,
                  label: stepOneLabel ?? step.label,
                  hint: stepOneHint ?? step.hint,
                }
              : step;
          const done = s.n < current;
          const active = s.n === current;
          const state = done ? "Completed" : active ? "Current step" : "Upcoming";
          return (
            <li
              key={s.n}
              aria-current={active ? "step" : undefined}
              className={`flex min-w-[8.5rem] flex-1 items-center gap-3 pb-2 pt-3 ${
                active ? "border-t-[3px] border-line-strong" : "border-t border-line"
              }`}
            >
              <span
                aria-hidden="true"
                className={`ss-fig flex h-7 w-7 shrink-0 items-center justify-center text-xs font-bold ${
                  active
                    ? "bg-ink text-ground"
                    : done
                      ? "border border-line text-ink"
                      : "border border-dashed border-ink-subtle text-ink-subtle"
                }`}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : s.n}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold text-ink">{s.label}</span>
                <span className="block truncate text-xs text-ink-subtle">{s.hint}</span>
              </span>
              <span className="sr-only">({state})</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
