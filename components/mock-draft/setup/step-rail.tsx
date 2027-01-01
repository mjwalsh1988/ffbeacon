"use client";

/** The five setup steps as buttons (design spec 3.2). */

export const SETUP_STEPS = ["Format", "Size", "Clock", "Extras", "Invite"] as const;

export interface StepRailProps {
  /** 1 to 5. */
  current: number;
  /** Step numbers that hold an error. */
  errorSteps: readonly number[];
  onGo: (step: number) => void;
}

export function StepRail({ current, errorSteps, onGo }: StepRailProps) {
  return (
    <nav aria-label="Setup steps">
      <ol role="list" className="grid grid-cols-5 border-b border-line">
        {SETUP_STEPS.map((word, index) => {
          const step = index + 1;
          const here = step === current;
          return (
            <li key={word} className="min-w-0 border-r border-line-soft last:border-r-0">
              <button
                type="button"
                aria-current={here ? "step" : undefined}
                className={`flex min-h-[52px] w-full flex-col items-center justify-center gap-0.5 px-1 pt-1 text-ink hover:bg-wash sm:flex-row sm:gap-2 ${
                  // No transparent border: forced colors would draw it on every step.
                  here ? "border-b-4 border-accent pb-1" : "pb-2"
                }`}
                onClick={() => onGo(step)}
              >
                <span className="ss-display text-[22px] text-accent">{step}</span>{" "}
                <span className="text-[13px] font-bold sm:text-base">{word}</span>
                {errorSteps.includes(step) && (
                  <>
                    <span className="sr-only">, has an error</span>{" "}
                    <span className="ss-tag ss-tag-flare">Fix</span>
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
