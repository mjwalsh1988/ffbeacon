/**
/**
 * Grades by position (plan 9.4): the marks table of the report card. Six
 * plain bars first (aria-hidden, the grade is real text at the end of each row,
 * the weakest in red and the strongest highlighted), then the marks themselves
 * as a visible table: group, grade, value rank, projected rank and the reason
 * in words. A report card does not hide its marks behind a disclosure.
 */

import { positionNoun } from "@/lib/site";
import type { BlueprintGrade } from "@/lib/league-blueprint/types";
import { rankOf, SECONDARY_LABEL } from "./bits";
import { SheetSection } from "./sheet";

function spoken(g: BlueprintGrade): string {
  if (g.key === "bench") return "Bench";
  if (g.key === "picks") return "Draft capital";
  return positionNoun(g.key).replace(/^\w/, (c) => c.toUpperCase());
}

function Bar({ grade, tone }: { grade: BlueprintGrade; tone: "weak" | "strong" | "plain" }) {
  const scored = grade.grade !== null;
  return (
    <li className="flex items-center gap-3 py-1.5">
      <strong className="w-24 shrink-0 text-base">{spoken(grade)}</strong>
      <div className={`ss-bar min-w-0 flex-1 ${tone === "weak" ? "ss-bar-flare" : ""}`} aria-hidden="true">
        <div className="ss-bar-fill" style={{ width: `${scored ? (grade.grade as number) * 10 : 0}%` }} />
      </div>
      <span
        className={`ss-display w-16 shrink-0 text-right text-4xl ${tone === "weak" ? "text-flare-ink" : ""}`}
      >
        {scored ? <span className={tone === "strong" ? "ss-mark" : undefined}>{grade.grade}</span> : <span className="ss-label text-ink-subtle">Not scored</span>}
      </span>
    </li>
  );
}

const TH = "py-2 pr-3 text-left ss-label font-semibold text-ink-subtle";
const TD = "py-2.5 pr-3 align-top text-sm";

export function GradeRings({ grades, teamCount, number }: { grades: BlueprintGrade[]; teamCount: number; number: string }) {
  const scores = grades.flatMap((g) => (g.grade === null ? [] : [g.grade]));
  const lo = scores.length ? Math.min(...scores) : 0;
  const hi = scores.length ? Math.max(...scores) : 0;
  return (
    <SheetSection
      id="bp-grades"
      number={number}
      title="Grades by position"
      helper={`10 is the best of ${teamCount} teams; each grade blends value rank and projected points rank.`}
    >
      <ul role="list" className="mt-1">
        {grades.map((g) => (
          <Bar key={g.key} grade={g} tone={g.grade === null || lo === hi ? "plain" : g.grade === lo ? "weak" : g.grade === hi ? "strong" : "plain"} />
        ))}
      </ul>
      <p className={`mt-2 ${SECONDARY_LABEL}`}>Weakest grade in red, strongest highlighted.</p>
      <div
        role="region"
        aria-label="Grade marks by group, scrolls sideways on a narrow screen"
        tabIndex={0}
        className="mt-6 overflow-x-auto focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <table className="w-full border-collapse">
          <caption className="sr-only">The marks: grade, value rank, projected rank and the reason for each group</caption>
          <thead className="border-b-[3px] border-line">
            <tr>
              <th scope="col" className={TH}>Group</th>
              <th scope="col" className={`${TH} text-right`}>Grade</th>
              <th scope="col" className={`${TH} hidden md:table-cell`}>Value rank</th>
              <th scope="col" className={`${TH} hidden md:table-cell`}>Projected rank</th>
              <th scope="col" className={`${TH} w-full`}>Because</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {grades.map((g) => (
              <tr key={g.key}>
                <th scope="row" className={`${TD} whitespace-nowrap text-left font-semibold text-ink`}>
                  {spoken(g)}
                </th>
                <td className={`${TD} whitespace-nowrap text-right font-mono font-black tabular-nums text-ink`}>
                  {g.grade === null ? <span className="text-xs font-medium text-ink-subtle">Not scored</span> : g.grade}
                </td>
                <td className={`${TD} hidden whitespace-nowrap font-mono text-xs tabular-nums text-ink-muted md:table-cell`}>
                  {g.valueRank === null ? "None" : rankOf(g.valueRank, teamCount)}
                </td>
                <td className={`${TD} hidden whitespace-nowrap font-mono text-xs tabular-nums text-ink-muted md:table-cell`}>
                  {g.pointsRank === null ? "None" : rankOf(g.pointsRank, teamCount)}
                </td>
                <td className={`${TD} leading-relaxed text-ink-muted`}>
                  {/* Below md the two rank columns fold into this sentence, so
                      no figure leaves the phone. */}
                  <span className="md:hidden">
                    {g.valueRank === null ? "" : `Value ${rankOf(g.valueRank, teamCount)}. `}
                    {g.pointsRank === null ? "" : `Projected ${rankOf(g.pointsRank, teamCount)}. `}
                  </span>
                  {g.reason}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SheetSection>
  );
}
