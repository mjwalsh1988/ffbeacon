"use client";

import { useId } from "react";
import { ShieldAlert } from "lucide-react";
import { asPercent } from "./bid-view";
import type { ChoppedRead } from "@/lib/faab/types";
import { teamWords } from "@/lib/faab/team-words";

/**
 * Survival, in a league with no playoffs and no opponent.
 *
 * The whole league is the opponent: the lowest score each week is eliminated
 * and that roster goes back on waivers. So nothing here mentions playoffs, a
 * schedule or wins. The question is whether somebody scores less than you.
 *
 * A description list rather than a table: these are one team's figures, not a
 * comparison across teams, and each one is a label and a value.
 */
export function ChoppedCard({ chopped, ownTeam }: { chopped: ChoppedRead; ownTeam?: boolean }) {
  const w = teamWords(ownTeam);
  const own = ownTeam !== false;
  const headingId = `${useId()}-chopped`;

  const rows: Array<{ term: string; detail: string }> = [
    {
      term: "Chopped this week",
      detail: `${asPercent(chopped.before.pChoppedThisWeek)}% before this claim, ${asPercent(chopped.after.pChoppedThisWeek)}% after it. ${own ? "You are" : "This team is"} ranked ${chopped.dangerRank} for danger this week, where 1 is the team most likely to go.`,
    },
    {
      term: own ? "Chance you win the league" : "Chance this team wins the league",
      detail: `${asPercent(chopped.before.pWin)}% before, ${asPercent(chopped.after.pWin)}% after.`,
    },
    {
      term: own ? "Weeks you last" : "Weeks this team lasts",
      detail: `${chopped.before.expectedWeeksAlive.toFixed(1)} before, ${chopped.after.expectedWeeksAlive.toFixed(1)} after, out of the ${Math.max(0, chopped.finalWeek - chopped.currentWeek + 1)} left to play.`,
    },
    {
      term: "Teams left",
      detail: `${chopped.aliveCount} of the ${chopped.startCount} that started, through week ${chopped.finalWeek}.${chopped.finalWeekVerified ? "" : " The final week is our best read rather than a published one."}`,
    },
    {
      term: "Money left in the league",
      detail: `${chopped.moneyLeftInLeague} FAAB across the teams still alive. ${w.You} ${w.hold} ${asPercent(chopped.yourShareOfMoney)}% of it, the ${ordinal(chopped.yourMoneyRank)} biggest pile.`,
    },
    {
      term: `${w.Your} pace`,
      detail: `${Math.round(chopped.pace.holdPct)}% of ${w.your} budget still held against a ${Math.round(chopped.pace.targetHoldPct)}% target for this week: ${paceWord(chopped.pace.status, own)}.`,
    },
    {
      term: "Others who would do the same job",
      detail:
        chopped.substitutes === null
          ? "We could not count them, so the bid takes no discount for them."
          : chopped.substitutes === 0
          ? "Nobody else on waivers projects close to him at his position."
          : `${chopped.substitutes} free agent${chopped.substitutes === 1 ? "" : "s"} at his position project nearly as well, so a rival who loses this one has somewhere else to spend.`,
    },
  ];

  if (chopped.releaseCutoffWeek !== null && chopped.currentWeek > chopped.releaseCutoffWeek) {
    rows.push({
      term: "Pool refills",
      detail:
        "Chopped rosters are no longer released in this league, so this is priced against the free agents already there.",
    });
  }

  return (
    <section
      aria-labelledby={headingId}
      className="border-t border-line pt-6"
    >
      <h4
        id={headingId}
        className="ss-display flex items-center gap-2 text-[28px] text-ink"
      >
        <ShieldAlert aria-hidden="true" className="h-5 w-5 shrink-0" />
        Survival
      </h4>
      <dl className="mt-3">
        {rows.map((row) => (
          <div key={row.term} className="border-b border-line py-3">
            <dt className="ss-label text-ink-subtle">{row.term}</dt>
            <dd className="mt-1 text-base leading-normal text-ink-muted">
              {row.detail}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function paceWord(status: ChoppedRead["pace"]["status"], own: boolean): string {
  if (status === "ahead") return `${own ? "you are" : "this team is"} holding more than most do by now`;
  if (status === "behind") return `${own ? "you have" : "this team has"} spent faster than most do by now`;
  return "about where most managers are by now";
}

function ordinal(n: number): string {
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  const last = n % 10;
  if (last === 1) return `${n}st`;
  if (last === 2) return `${n}nd`;
  if (last === 3) return `${n}rd`;
  return `${n}th`;
}
