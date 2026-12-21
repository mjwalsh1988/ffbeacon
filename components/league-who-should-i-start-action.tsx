import Link from "next/link";
import { whoShouldIStartHref } from "@/lib/who-should-i-start-href";

/**
 * The "Compare two players" action near the top of the This week pages
 * (CK-T240). It opens Who Should I Start in league mode for this league and
 * roster, with no players chosen. The caller renders it only while the league
 * jobs switch is on and the roster is known.
 */
export function WhoShouldIStartAction({
  sleeperLeagueId,
  sleeperRosterId,
}: {
  sleeperLeagueId: string;
  sleeperRosterId: number;
}) {
  return (
    <div>
      <p className="ss-kicker">Beacon Breakdown</p>
      <Link
        href={whoShouldIStartHref({ sleeperLeagueId, sleeperRosterId })}
        className="ss-btn ss-btn-sm mt-2 inline-flex min-h-11 items-center"
      >
        Compare two players in Who Should I Start
      </Link>
    </div>
  );
}
