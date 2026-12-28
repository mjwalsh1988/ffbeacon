/**
 * One grade as a ring filled to its share of 10, in the heat color of its
 * section, with the grade inside as real text. The same ring the share picture
 * draws (lib/league-blueprint/ring-geometry.ts).
 */

import { heatLevel } from "@/lib/league-blueprint/heat";
import { ringGeometry } from "@/lib/league-blueprint/ring-geometry";

export function GradeRing({ grade }: { grade: number | null }) {
  const ring = ringGeometry(grade, 96, 10);
  return (
    <span className="relative block h-24 w-24 shrink-0">
      <svg viewBox="0 0 96 96" className="block h-full w-full" aria-hidden="true" focusable="false">
        <circle cx={ring.cx} cy={ring.cy} r={ring.r} fill="none" stroke="rgb(var(--c-rule-soft))" strokeWidth={ring.stroke} />
        {grade !== null && (
          <circle
            cx={ring.cx}
            cy={ring.cy}
            r={ring.r}
            fill="none"
            stroke={`rgb(var(--c-heat-${heatLevel(grade)}))`}
            strokeWidth={ring.stroke}
            strokeDasharray={ring.dashArray}
            transform={ring.transform}
          />
        )}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-center">
        {grade === null ? (
          <span className="w-14 text-xs font-semibold leading-tight text-ink-subtle">Not scored</span>
        ) : (
          <span className="ss-display text-[44px] !leading-none text-ink">
            {grade}
            <span className="sr-only"> of 10</span>
          </span>
        )}
      </span>
    </span>
  );
}
