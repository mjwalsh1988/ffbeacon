import { formatEasternLongDate } from "@/lib/datetime";
import type { LoadedGrade } from "@/lib/membership/locked-grade";

/** The one figure of a locked Game Plan, with the day it was worked out, or why there is none. */
export function LockedGradeText({
  grade,
  teamName,
  leagueName,
  teamCount,
  own,
}: {
  grade: LoadedGrade;
  teamName: string;
  leagueName: string;
  teamCount: number;
  /** The team is the reader's own. */
  own: boolean;
}) {
  if (grade.kind === "none") {
    return (
      <p className="mt-3 max-w-[65ch] text-[17px] text-ink">
        We do not have a grade for this team yet. Reload the page to try again.
      </p>
    );
  }
  if (grade.kind === "empty") {
    return <p className="mt-3 text-[17px] text-ink">This team has no players yet, so it has no grade.</p>;
  }
  const date = formatEasternLongDate(grade.generatedAt);
  return (
    <>
      <p className="mt-3">
        <span className="ss-label">Overall grade: </span>
        <span className="ss-display mx-1 text-[clamp(56px,6vw,76px)] text-ink">{grade.overall.toFixed(1)}</span>
        <span className="ss-label"> out of 10</span>
      </p>
      <p className="mt-2 max-w-[65ch] text-[17px] leading-relaxed text-ink">
        {own ? `This is your real grade as of ${date}.` : `This is the real grade for ${teamName} as of ${date}.`} It
        measured {own ? "your" : "the"} roster against the other {teamCount - 1} teams in {leagueName}. Changes made
        since then are not counted.
      </p>
      <p className="mt-2 text-[15px] text-ink-muted">The rest of the Game Plan says why, and what to do about it.</p>
    </>
  );
}
