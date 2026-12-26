/**
 * The overview's strip for Beacon Ranker, the custom rankings builder. The whole
 * band is one link, so it is one tab stop whose name carries the tool's name,
 * the sentence and the action. It stacks on a narrow screen. Server component.
 */

import Link from "next/link";

export function RankerStrip({
  playerSurname,
  teamDefense,
}: {
  playerSurname: string;
  /** A team defense's name is plural ("the Cardinals belong"). */
  teamDefense: boolean;
}) {
  return (
    <Link
      href="/tools/custom-rankings"
      className="mb-6 flex min-h-11 flex-col items-start gap-2 border-y border-line py-3 text-ink hover:bg-wash focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus sm:flex-row sm:items-center sm:gap-4"
    >
      <span className="ss-display shrink-0 text-xl">Beacon Ranker</span>{" "}
      <span className="min-w-0 flex-1 text-sm leading-relaxed">
        {teamDefense
          ? `Think the ${playerSurname} belong higher or lower?`
          : `Think ${playerSurname} belongs higher or lower?`}{" "}
        Build your own rankings and see how they compare.
      </span>{" "}
      <span className="ss-btn ss-btn-outline ss-btn-sm shrink-0">Start your rankings</span>
    </Link>
  );
}
