import { shownScore } from "@/lib/draft-grading/scale";

/** Where an average team scores, as AVERAGE_TEAM_SENTENCE says. */
const AVERAGE = { from: 50, to: 60 };

/**
 * A grade's score on the 0 to 100 scale, with the stretch an average team lands in marked
 * under it. The score is always written beside it, so the gauge is decoration. Every gauge
 * on a page has the same scale.
 */
export function ScoreGauge({ score, lamp = false, className = "" }: { score: number; lamp?: boolean; className?: string }) {
  return (
    <span aria-hidden="true" className={`block ${className}`}>
      <span className="block h-2.5 border border-line">
        <span
          className={`block h-full ${lamp ? "bg-lamp" : "bg-ink"}`}
          style={{ width: `${Math.max(1, Math.min(100, shownScore(score)))}%` }}
        />
      </span>
      <span className="relative block h-1.5">
        <span
          className="absolute inset-y-0 border-x border-b border-line"
          style={{ left: `${AVERAGE.from}%`, width: `${AVERAGE.to - AVERAGE.from}%` }}
        />
      </span>
    </span>
  );
}
