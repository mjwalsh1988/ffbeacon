import { StepRail, type StepRailStep } from "@/components/step-rail";

/** The three moves between arriving here and a first answer. */
const SETUP_STEPS: readonly StepRailStep[] = [
  { label: "Sign in with Google, Discord or email." },
  { label: "Save your Sleeper username once." },
  { label: "Type a player's name and every league answers." },
];

/**
 * `doneThrough` counts the finished steps, so the current step is the one
 * after them. The list is the shared components/step-rail.tsx in its
 * "sentence" design.
 */
export function SetupSteps({ doneThrough }: { doneThrough: number }) {
  return (
    <StepRail steps={SETUP_STEPS} current={doneThrough + 1} variant="sentence" />
  );
}
