/**
 * Top priorities (plan 9.12): the written part of the report card. An
 * ordered list of three; the first is the section's hero (larger, full
 * ink), the other two follow at body size. The numerals are RankMarks, the
 * top three set larger, and each priority is a ruled row.
 */

import { RankMark } from "@/components/league-leaderboards/leader-row";
import type { Priority } from "@/lib/league-blueprint/types";
import { RULED, SheetSection } from "./sheet";

export function PrioritiesPanel({
  priorities,
  number,
  chosenPlan = null,
}: {
  priorities: Priority[];
  number: string;
  /** One sentence naming the direction the member chose, when they chose one. */
  chosenPlan?: string | null;
}) {
  return (
    <SheetSection
      id="bp-priorities"
      number={number}
      title="The plan"
      helper={`Three priorities, in order. Each one cites a figure from this report.${chosenPlan ? ` ${chosenPlan}` : ""}`}
    >
      <ol className={RULED}>
        {priorities.map((p, i) => (
          <li key={p.id} className="flex items-start gap-4 py-5 first:pt-0">
            <RankMark rank={i + 1} className="pb-1 pt-1.5" />
            <p
              className={
                i === 0
                  ? "pt-0.5 text-xl font-bold leading-snug text-ink sm:text-2xl"
                  : "pt-0.5 text-lg leading-relaxed text-ink-muted"
              }
            >
              {p.text}
            </p>
          </li>
        ))}
      </ol>
    </SheetSection>
  );
}
