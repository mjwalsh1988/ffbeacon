"use client";

/**
 * Onboarding step rail for the On The Clock setup flow:
 *   1 Connect Sleeper -> 2 Choose draft -> 3 Sync room -> 4 Draft with signals.
 * This file holds the step text. The list itself, with aria-current="step" on
 * the active step and a visually-hidden state word per step, is the shared
 * components/step-rail.tsx in its "bar" design.
 */

import {
  StepRail as SharedStepRail,
  type StepRailStep,
} from "@/components/step-rail";

const STEPS: readonly StepRailStep[] = [
  { label: "Connect Sleeper", hint: "Enter your username" },
  { label: "Choose draft", hint: "Pick an active league" },
  { label: "Sync room", hint: "Pull the latest picks" },
  { label: "Draft with signals", hint: "Best value, live" },
];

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
  const steps = STEPS.map((step, i) =>
    i === 0
      ? {
          label: stepOneLabel ?? step.label,
          hint: stepOneHint ?? step.hint,
        }
      : step,
  );
  return (
    <SharedStepRail
      steps={steps}
      current={current}
      variant="bar"
      label="Setup progress"
    />
  );
}
