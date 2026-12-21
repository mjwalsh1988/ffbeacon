import { CircleCheck } from "lucide-react";

/** The three moves between arriving here and a first answer. */
const SETUP_STEPS = [
  "Sign in with Google, Discord or email.",
  "Save your Sleeper username once.",
  "Type a player's name and every league answers.",
];

export function SetupSteps({ doneThrough }: { doneThrough: number }) {
  return (
    <ol className="mt-6 grid max-w-3xl gap-0 text-left sm:grid-cols-3 sm:gap-6">
      {SETUP_STEPS.map((step, i) => {
        const done = i < doneThrough;
        const current = i === doneThrough;
        return (
          <li
            key={step}
            aria-current={current ? "step" : undefined}
            className={`flex items-start gap-3 border-b border-line-soft py-3 text-[15px] leading-relaxed last:border-b-0 sm:border-b-0 sm:pt-3 ${
              current ? "font-semibold text-ink" : "text-ink-muted"
            }`}
          >
            <span
              aria-hidden="true"
              className={`flex h-6 w-6 shrink-0 items-center justify-center font-mono text-[11px] font-bold ${
                done
                  ? "bg-ink text-ground"
                  : current
                    ? "bg-violet text-on-violet"
                    : "border border-line text-ink-subtle"
              }`}
            >
              {done ? <CircleCheck className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span>
              {done && <span className="sr-only">Done: </span>}
              {current && <span className="sr-only">Current step: </span>}
              {step}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
