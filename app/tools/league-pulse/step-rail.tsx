/**
 * Onboarding step rail for the Sleeper League Pulse lookup flow:
 *   1 Find your account -> 2 Choose a league -> 3 Open the deep view.
 * Rendered as an ordered list with aria-current="step" on the active step and a
 * visually-hidden state word per step (so state is never color-only). Static; no
 * motion. Mirrors the On The Clock step rail so the two tools read as siblings.
 */

import { Check } from "lucide-react";

const STEPS = [
  { n: 1, label: "Find your account", hint: "Enter your Sleeper username" },
  { n: 2, label: "Choose a league", hint: "Pick from your active leagues" },
  { n: 3, label: "Open the deep view", hint: "Rosters, trades, rankings" },
] as const;

export function StepRail({ current }: { current: 1 | 2 | 3 }) {
  return (
    <nav aria-label="Lookup progress">
      <ol
        role="list"
        className="ss-rule-section grid gap-x-8 sm:grid-cols-3"
      >
        {STEPS.map((s) => {
          const done = s.n < current;
          const active = s.n === current;
          const state = done ? "Completed" : active ? "Current step" : "Upcoming";
          return (
            <li
              key={s.n}
              aria-current={active ? "step" : undefined}
              className="flex items-center gap-3 border-b border-line-soft py-4 last:border-b-0 sm:border-b-0"
            >
              <span
                aria-hidden="true"
                className={`ss-tag flex h-8 w-8 shrink-0 items-center justify-center ${
                  active ? "ss-tag-lamp" : done ? "ss-tag-ink" : ""
                }`}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : s.n}
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-bold text-ink">{s.label}</span>
                <span className="block text-[13px] text-ink-muted">{s.hint}</span>
              </span>
              <span className="sr-only">({state})</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
