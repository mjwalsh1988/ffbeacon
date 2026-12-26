/**
 * The one player the board leads with.
 *
 * THE HEADING SAYS "BEST AVAILABLE", NOT "THE ADD". Replacement level for a
 * skill position in a twelve-team league is better than nearly everything that
 * reaches waivers, so the best name on a given Tuesday is frequently one whose
 * edge over a startable player is still negative. "The best available add" is
 * the same card and true every week.
 *
 * WHY THE PAGE NEEDS A FOCAL POINT. A reader arriving on "waiver wire week 4"
 * has one question before any other: who is the add. This answers it in one
 * card, at a size that says so, and the board below is then browsing rather
 * than searching. It is a ruled section: the portrait and name on the left, the bid as
 * the largest figure on the right, and the measured figures as mono text. The
 * "Top pickup" tag is the page's one lamp highlight.
 *
 * WHICH PLAYER. `topPickup` in `lib/waiver-wire/reasons.ts`.
 *
 * NOTHING HERE IS A SECOND SOURCE OF TRUTH. Every figure is the same field the
 * compact card renders, from the same row. The hero is bigger, not different.
 *
 * NOTHING VISIBLE IS aria-hidden except decoration, same contract as the card.
 *
 * Presentational server component.
 */

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { PlayerHeadshot } from "@/components/player-headshot";
import { NflTeamLogo } from "@/components/nfl-team-logo";
import { injuryWords } from "@/lib/injury-reserve";
import { opponentText } from "@/lib/waiver-wire/opponent";
import type { BoardPosition, BoardRow } from "@/lib/waiver-wire/types";
import { OFFENSE_POSITIONS, positionNounMap } from "@/lib/site";
import {
  BIDDERS_TEXT,
  BID_TEXT_CLASS,
  BID_TEXT_STYLE,
  BidFigure,
  BidMeter,
  POSITION_TAG,
  TierPill,
  bidSpoken,
} from "./player-card";
import { BidInDollars } from "./budget-context";

const POSITION_WORD: Record<BoardPosition, string> = positionNounMap(OFFENSE_POSITIONS, {
  short: ["DEF"],
});

function one(n: number): string {
  return (Math.round(n * 10) / 10).toFixed(1);
}

function whole(n: number): string {
  return String(Math.round(n));
}

/** A readout inside the hero: the label, the figure, context under it. */
function HeroStat({
  label,
  value,
  srSuffix,
  detail,
}: {
  icon?: LucideIcon;
  label: string;
  value: string;
  srSuffix?: string;
  detail?: string;
  accent?: "ink" | "cyan" | "purple";
}) {
  return (
    <div className="min-w-0 border-t border-line-soft pt-3">
      <dt className="ss-label text-ink-muted">{label}</dt>
      <dd className="ss-fig mt-1 text-[22px] font-bold text-ink">
        {value}
        {srSuffix && <span className="sr-only"> {srSuffix}</span>}
        {detail && (
          <span className="mt-1 block font-sans text-[13px] font-normal leading-snug text-ink-muted">
            {detail}
          </span>
        )}
      </dd>
    </div>
  );
}

export function TopPickup({
  row,
  week,
  isPast,
  saved,
}: {
  row: BoardRow;
  week: number;
  isPast: boolean;
  /** A saved past board: its injury status is the one of the day saved. */
  saved?: boolean;
}) {
  const { opportunity: o, projection, rosterRate, bid, market } = row;
  // A reserve player is only on the board when he has a projection.
  const injury = injuryWords(row.injuryStatus, week, true);

  return (
    <section aria-labelledby="top-pickup-heading" className="ss-section">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="ss-tag border-lamp bg-lamp uppercase text-on-lamp">Top pickup</span>
          <h2 id="top-pickup-heading" className="ss-label text-ink-muted">
            The best available add in week {week}
          </h2>
        </div>

        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-start">
          <div className="flex min-w-0 items-start gap-4">
            <span aria-hidden="true" className="shrink-0 overflow-hidden bg-wash">
              <PlayerHeadshot sleeperId={row.sleeperId} name="" size={84} />
            </span>

            <div className="min-w-0 flex-1">
              <h3 className="ss-display text-[34px] text-ink sm:text-[44px]">
                <Link
                  href={`/players/${row.slug}`}
                  className="underline-offset-4 hover:underline"
                >
                  {row.name}
                </Link>
              </h3>
              <p className="mt-2 flex flex-wrap items-center gap-2 text-[15px] text-ink-muted">
                <span className={`ss-tag ${POSITION_TAG[row.position]}`}>
                  {row.position}
                  {row.positionRank}
                  <span className="sr-only">
                    , ranked {row.positionRank} at {POSITION_WORD[row.position]} in this format
                  </span>
                </span>
                {row.team && (
                  <span className="inline-flex items-center gap-1.5">
                    <NflTeamLogo team={row.team} size={16} />
                    {row.team}
                  </span>
                )}
                {injury && (
                  <span className="font-semibold text-ink">
                    {saved ? `When saved: ${injury}` : injury}
                  </span>
                )}
              </p>
              <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-ink-muted">
                {row.reason}
              </p>
            </div>
          </div>

          {bid && (
            <div className="band p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="ss-label text-accent">
                  Suggested bid
                </p>
                <TierPill bid={bid} />
              </div>
              <p className={`${BID_TEXT_CLASS} ss-display mt-2 text-[clamp(48px,6vw,72px)] leading-none`} style={BID_TEXT_STYLE}>
                <BidFigure bid={bid} />
                <span className="sr-only"> {bidSpoken(bid, market)}</span>
              </p>
              <BidMeter bid={bid} market={market} className="mt-3" />
              <p className="mt-2 text-[14px] leading-snug text-ink-muted">
                of your season budget. {BIDDERS_TEXT[bid.bidders]}.
                {bid.priorSeason
                  ? ` Priced from ${bid.priorSeason} claims until this season has enough.`
                  : ""}
              </p>
              <BidInDollars
                lowPct={bid.lowPct}
                highPct={bid.highPct}
                className="ss-fig mt-1 block text-[15px] font-semibold text-ink"
              />
            </div>
          )}
        </div>

        <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3 max-sm:[&>div:last-child]:col-span-2 sm:grid-cols-3 lg:grid-cols-5">
          <HeroStat
            label="Rostered"
            value={rosterRate?.pct == null ? "No data" : `${whole(rosterRate.pct)}%`}
            srSuffix={rosterRate?.pct == null ? "for how widely he is rostered" : undefined}
            detail={rosterRate ? `${rosterRate.rostered} of ${rosterRate.total} leagues` : undefined}
          />
          <HeroStat
            label={isPast ? "Projected" : "This week"}
            value={projection ? one(projection.points) : "None"}
            srSuffix={projection ? "points" : "published"}
            detail={opponentText(row.opponent)}
          />
          <HeroStat
            label="Over starter"
            value={
              row.pointsAboveReplacement == null
                ? "Unknown"
                : `${row.pointsAboveReplacement > 0 ? "+" : ""}${one(row.pointsAboveReplacement)}`
            }
            srSuffix={
              row.pointsAboveReplacement == null
                ? "without a projection to compare"
                : `points against the last startable ${POSITION_WORD[row.position]}`
            }
            detail={`vs the last startable ${row.position}`}
          />
          <HeroStat
            label="Usage"
            value={
              o.lastTouches == null
                ? o.lastPoints == null
                  ? "None"
                  : one(o.lastPoints)
                : whole(o.lastTouches)
            }
            srSuffix={
              o.lastTouches == null
                ? o.lastPoints == null
                  ? "recorded this season"
                  : `points scored in week ${o.lastWeek}`
                : `touches in week ${o.lastWeek}`
            }
            detail={
              o.touchDelta != null
                ? `${o.touchDelta > 0 ? "+" : ""}${one(o.touchDelta)} on his average`
                : o.lastWeek == null
                  ? "No games played"
                  : `Week ${o.lastWeek}`
            }
          />
          <HeroStat
            label="Claimed"
            value={market ? `${market.leagues}` : "None"}
            srSuffix={market ? undefined : "of the synced leagues"}
            detail={
              market
                ? market.auctions >= 2
                  ? `leagues, median ${whole(market.p50)}% of budget`
                  : "league, too few claims to price"
                : "in the latest waiver runs"
            }
          />
        </dl>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <Link
            href="/tools/faab"
            className="ss-btn ss-btn-violet w-full sm:w-auto"
          >
            Price this claim for your league
          </Link>
          <Link
            href={`/players/${row.slug}`}
            className="ss-btn ss-btn-outline w-full sm:w-auto"
          >
            Full profile
            <span className="sr-only"> for {row.name}</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
