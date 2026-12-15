/**
 * The trade deadline, on the league overview.
 *
 * Two states. Three weeks out or less, it counts down with the date on a lamp
 * block and a way into Trade Ideas. Once the deadline has passed it stays for
 * the rest of the season, quieter: an outlined block, no button, good luck.
 * The caller renders nothing outside those two states.
 *
 * The date is written once, in the block. The heading holds the countdown and
 * the sentence says which game closes trading, so nothing is read out twice.
 *
 * Server component: presentation over state the caller resolved.
 */

import Link from "next/link";
import type { Route } from "next";
import { ArrowRight } from "lucide-react";
import { formatEasternShortDate, formatEasternWeekday } from "@/lib/datetime";
import { deadlineCountdown, type TradeDeadlineState } from "@/lib/league-season/trade-deadline";

function passedMessage(state: Extract<TradeDeadlineState, { kind: "passed" }>): string {
  if (state.playoffStartWeek === null) return "No more trades this season. Good luck the rest of the way.";
  if (state.playoffsStarted) return "The playoffs are here. Good luck in the postseason.";
  return `The playoffs start in week ${state.playoffStartWeek}. Good luck in the postseason.`;
}

export function TradeDeadlineNotice({
  state,
  tradeIdeasHref,
}: {
  state: TradeDeadlineState;
  tradeIdeasHref: string;
}) {
  const upcoming = state.kind === "upcoming";

  return (
    <section aria-labelledby="trade-deadline-heading" className="band p-4 sm:p-5">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:gap-6">
        <div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-5">
          <p
            className={`flex min-w-24 shrink-0 flex-col items-center justify-center self-stretch border px-3 py-3 text-center sm:min-w-28 ${
              upcoming ? "border-lamp bg-lamp text-on-lamp" : "border-line text-ink"
            }`}
          >
            <span className="text-[13px] font-semibold leading-tight">
              {formatEasternWeekday(state.lastKickoffIso)}
            </span>{" "}
            <span className="ss-display mt-1 whitespace-nowrap text-[28px] sm:text-[32px]">
              {formatEasternShortDate(state.lastKickoffIso)}
            </span>
          </p>
          <div className="min-w-0 flex-1">
            <h2
              id="trade-deadline-heading"
              className="ss-display text-balance text-[26px] text-ink sm:text-[32px]"
            >
              {upcoming
                ? `Trade deadline ${deadlineCountdown(state.daysAway)}`
                : "The trade deadline has passed"}
            </h2>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
              {upcoming
                ? `Trades close when the last game of week ${state.week} ends.`
                : passedMessage(state)}
            </p>
          </div>
        </div>
        {upcoming && (
          <Link href={tradeIdeasHref as Route} className="ss-btn w-full shrink-0 md:w-auto">
            Find a trade
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        )}
      </div>
    </section>
  );
}
