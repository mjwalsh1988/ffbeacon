/**
 * Onboarding step rail for the Sleeper League Pulse lookup flow:
 *   1 Find your account -> 2 Choose a league -> 3 Open the deep view.
 * This file holds the step text. The list itself, with aria-current="step" on
 * the active step and a visually-hidden state word per step, is the shared
 * components/step-rail.tsx in its "tag" design.
 */

import {
  StepRail as SharedStepRail,
  type StepRailStep,
} from "@/components/step-rail";

const STEPS: readonly StepRailStep[] = [
  { label: "Find your account", hint: "Enter your Sleeper username" },
  { label: "Choose a league", hint: "Pick from your active leagues" },
  { label: "Open the deep view", hint: "Rosters, trades, rankings" },
];

export function StepRail({ current }: { current: 1 | 2 | 3 }) {
  return (
    <SharedStepRail
      steps={STEPS}
      current={current}
      variant="tag"
      label="Lookup progress"
    />
  );
}
