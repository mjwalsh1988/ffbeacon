/**
 * The four-step tracker: Ordered, Paid, In progress, Delivered.
 *
 * An ordered list with `aria-current="step"` on the current step, and a word on
 * every step, so nothing depends on the color or the line style. A flat bar of
 * four ruled segments from `sm`, a column with a heavy rule down the left below
 * it. A finished step has a solid ink rule, the current one a violet rule, one
 * not reached yet a dashed rule and one that failed a flare rule.
 */

import { Check, X } from "lucide-react";
import type { ProgressStep, StepState } from "@/lib/commerce/transitions";

const STATE_WORD: Record<StepState, string> = {
  complete: "complete",
  current: "current step",
  upcoming: "not reached yet",
  failed: "did not complete",
};

const BAR: Record<StepState, string> = {
  complete: "border-l-3 sm:border-t-3 border-line",
  current: "border-l-3 sm:border-t-3 border-violet-ink",
  upcoming: "border-l sm:border-t border-dashed border-ink-subtle",
  failed: "border-l-3 sm:border-t-3 border-flare-ink",
};

function Mark({ state }: { state: StepState }) {
  if (state === "complete") {
    return <Check aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={3} />;
  }
  if (state === "failed") {
    return <X aria-hidden="true" className="h-4 w-4 shrink-0 text-flare-ink" strokeWidth={3} />;
  }
  return null;
}

export function OrderProgress({
  steps,
  times = {},
}: {
  steps: ProgressStep[];
  /** A short date under a step word, keyed by step. */
  times?: Partial<Record<ProgressStep["key"], string | null>>;
}) {
  return (
    <ol className="flex flex-col sm:flex-row">
      {steps.map((step) => (
        <li
          key={step.key}
          aria-current={step.state === "current" ? "step" : undefined}
          className={`min-w-0 pb-4 pl-3 last:pb-0 sm:flex-1 sm:border-l-0 sm:pb-0 sm:pl-0 sm:pr-4 sm:pt-2 sm:last:pr-0 ${BAR[step.state]}`}
        >
          <p
            className={`flex items-center gap-1.5 text-sm font-semibold ${
              step.state === "upcoming" ? "text-ink-subtle" : "text-ink"
            }`}
          >
            <Mark state={step.state} />
            <span>
              {step.label}
              <span className="sr-only">, {STATE_WORD[step.state]}</span>
            </span>
          </p>
          {times[step.key] && (
            <p className="ss-fig mt-1 text-xs text-ink-muted">{times[step.key]}</p>
          )}
        </li>
      ))}
    </ol>
  );
}

const DOT: Record<StepState, string> = {
  complete: "bg-ink",
  current: "bg-violet",
  upcoming: "border border-line bg-transparent",
  failed: "bg-flare",
};

/** One line of four marks for a list row, named as a single image. */
export function CompactProgress({ steps, label }: { steps: ProgressStep[]; label: string }) {
  return (
    <span role="img" aria-label={label} className="inline-flex items-center gap-1">
      {steps.map((step) => (
        <span key={step.key} className={`h-2.5 w-2.5 ${DOT[step.state]}`} />
      ))}
    </span>
  );
}
