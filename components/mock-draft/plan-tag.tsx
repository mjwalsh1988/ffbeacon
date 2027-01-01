import { cpuPlanLabel, cpuPlanLook, type CpuModeLook } from "@/lib/mock-draft/cpu-modes";
import type { CpuPlan } from "@/lib/mock-draft/types";

/** A computer team's mode as a tag: lobby, clock, board, teams and results. */

const LOOKS: Record<CpuModeLook, string> = {
  ink: " ss-tag-ink",
  plain: "",
  violet: " ss-tag-violet",
  lamp: " ss-tag-lamp",
  dashed: " ss-tag-dashed",
};

export function PlanTag({ plan }: { plan: CpuPlan }) {
  return (
    <span className={`ss-tag${LOOKS[cpuPlanLook(plan)]}`}>
      <span className="sr-only">Computer mode: </span>
      {cpuPlanLabel(plan)}
    </span>
  );
}
