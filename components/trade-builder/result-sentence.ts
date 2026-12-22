import type { BuilderView } from "@/lib/signal-check/builder-view";
import { NO_VERDICT_REASON } from "@/lib/trade-grading/partial";

/** The short summary announced when a check finishes, since focus moves to the full one. */
export function resultSentence(view: BuilderView): string {
  return view.graded === false
    ? `Result ready. ${view.verdictLabel}. ${NO_VERDICT_REASON}`
    : `Result ready. ${view.verdictLabel} Value ${view.isNeutral ? "spread" : "margin"} ${view.marginPct} percent.`;
}
