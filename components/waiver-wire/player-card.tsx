/**
/**
 * One player on the waiver board, as a ruled row.
 *
 * A rank numeral, the name beside a square headshot, a position tag, the bid as
 * the largest figure, tier and highlight tags, then the four measured figures
 * as mono text (the rostered share also drawn as a bar) and the reason sentence
 * behind "Why him". Every figure is real text; the bars and the headshot are
 * decoration. The bid is a percentage of the season budget, never dollars
 * (see BoardBid); BidInDollars adds the reader's own dollars beneath it.
 *
 * ONE LINK, THE WHOLE ROW. The name is the only link and it is stretched over
 * the row so the tap target is the row. The "Why him" disclosure sits above
 * that layer and stays its own control.
 */

import { OFFENSE_POSITIONS, positionNounMap } from "@/lib/site";
import Link from "next/link";
import { Activity, ChevronDown, Coins, Flame, Gift, Sparkles, TrendingUp, Unlock, Users, Zap, type LucideIcon } from "lucide-react";
import { PlayerHeadshot } from "@/components/player-headshot";
import { NflTeamLogo } from "@/components/nfl-team-logo";
import type {
  BidderKey,
  BoardBid,
  BoardPosition,
  BoardRow,
  ClaimMarket,
} from "@/lib/waiver-wire/types";
import { injuryWords } from "@/lib/injury-reserve";
import { cardHighlights, type HighlightKind } from "@/lib/waiver-wire/highlights";
import { opponentText } from "@/lib/waiver-wire/opponent";
import { claimWeeksText } from "@/lib/waiver-wire/weeks";
import { BidInDollars } from "./budget-context";

/**
 * The four positions that touch the ball. A kicker has no targets and a team
 * defense has no carries, so their usage tile shows what they SCORED last week.
 */
const TOUCH_POSITIONS: readonly BoardPosition[] = ["QB", "RB", "WR", "TE"];

const POSITION_WORD: Record<BoardPosition, string> = positionNounMap(OFFENSE_POSITIONS, {
  short: ["DEF"],
});

/**
 * The position as a token color string, kept for callers that still pass a hue
 * (app/tools/faab/this-week.tsx). Nothing on the waiver pages draws with it.
 */
export const POSITION_HEX: Record<BoardPosition, string> = {
  QB: "rgb(var(--c-ink))",
  RB: "rgb(var(--c-violet-ink))",
  WR: "rgb(var(--c-ink-subtle))",
  TE: "rgb(var(--c-warning))",
  K: "rgb(var(--c-ink-muted))",
  DEF: "rgb(var(--c-ink-muted))",
};

/** The square position tag, filled or bordered differently per position. */
export const POSITION_TAG: Record<BoardPosition, string> = {
  QB: "ss-tag-ink",
  RB: "ss-tag-violet",
  WR: "",
  TE: "ss-tag-lamp",
  K: "ss-tag-dashed",
  DEF: "ss-tag-dashed",
};

function one(n: number): string {
  return (Math.round(n * 10) / 10).toFixed(1);
}

function whole(n: number): string {
  return String(Math.round(n));
}

/** How many teams the price assumes, in words. */
export const BIDDERS_TEXT: Record<BidderKey, string> = {
  "1": "Likely just you",
  "2": "About 2 teams bidding",
  "3": "About 3 teams bidding",
  "4p": "4 or more teams bidding",
};

/** The tier as a square tag. The words carry it; priority is filled ink. */
export const TIER_STYLE: Record<BoardBid["tier"], { icon: LucideIcon; className: string }> = {
  priority: { icon: Flame, className: "ss-tag-ink" },
  real: { icon: Zap, className: "" },
  cheap: { icon: Coins, className: "ss-tag-dashed" },
  free: { icon: Gift, className: "ss-tag-dotted" },
};

export function TierPill({ bid, className = "" }: { bid: BoardBid; className?: string }) {
  const style = TIER_STYLE[bid.tier];
  return <span className={`ss-tag shrink-0 uppercase ${style.className} ${className}`}>{bid.tierLabel}</span>;
}

/**
 * "12-25%" for the eye, "12 to 25%" for the ear, in one element. The hyphen is
 * hidden and a spoken "to" sits beside it, because a screen reader can read a
 * bare hyphen between two numbers as "minus".
 */
export function BidFigure({ bid }: { bid: BoardBid }) {
  if (bid.lowPct === bid.highPct) return <>{bid.highPct}%</>;
  return (
    <>
      {bid.lowPct}
      <span aria-hidden="true">-</span>
      <span className="sr-only"> to </span>
      {bid.highPct}%
    </>
  );
}

/**
 * What the figure means, for the sr-only half of it. Only the words a sighted
 * reader gets from the layout: the tier and the bidder count are visible text
 * on the same card, so they are not repeated here.
 */
export function bidSpoken(bid: BoardBid, market: ClaimMarket | null): string {
  const source =
    bid.basis === "market" || !market
      ? "priced from the measured market for players like him"
      : "priced mostly from what he has cost in real claims";
  // A borrowed season is printed as visible text under the bid on every
  // surface, so it is not repeated here.
  return `of your season budget. The lower figure wins about 6 times in 10, the higher about 9 in 10, ${source}.`;
}

/** The headline bid is a plain mono figure in ink. */
export const BID_TEXT_CLASS = "ss-fig font-bold";
export const BID_TEXT_STYLE = {} as const;

/**
 * The bid as a filled track on a 0 to 100 percent scale: the band between the
 * value bid and the make-sure bid, plus a tick where his own median claim
 * landed when we hold one. Decorative, because every number it draws is
 * printed beside it.
 */
export function BidMeter({
  bid,
  market,
  className = "",
}: {
  bid: BoardBid;
  market: ClaimMarket | null;
  className?: string;
}) {
  const left = Math.min(100, Math.max(0, bid.lowPct));
  const width = Math.max(2, Math.min(100, bid.highPct) - left);
  const median = market && market.auctions >= 2 ? Math.min(100, Math.max(0, market.p50)) : null;
  return (
    <span aria-hidden="true" className={`ss-bar ss-bar-sm relative block w-full ${className}`}>
      <span className="absolute inset-y-0 bg-ink" style={{ left: `${left}%`, width: `${width}%` }} />
      {median != null && (
        <span className="absolute -top-1 h-3.5 w-0.5 bg-ink" style={{ left: `calc(${median}% - 1px)` }} />
      )}
    </span>
  );
}

const HIGHLIGHT_STYLE: Record<HighlightKind, { icon: LucideIcon; className: string }> = {
  role: { icon: TrendingUp, className: "ss-tag-ink" },
  claimed: { icon: Flame, className: "ss-tag-violet" },
  available: { icon: Unlock, className: "" },
  upgrade: { icon: Sparkles, className: "ss-tag-lamp" },
  snaps: { icon: Activity, className: "ss-tag-wash" },
  crowded: { icon: Users, className: "ss-tag-dashed" },
};

/** One measured figure: a mono label over the value, the label is the dt. */
function StatTile({
  label,
  children,
  sub,
}: {
  label: string;
  children: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="ss-label text-ink-muted">{label}</dt>
      <dd className="ss-fig mt-1 text-[16px] font-semibold text-ink">
        {children}
        {sub && (
          <span className="mt-1 block break-words font-sans text-[13px] font-normal leading-snug text-ink-muted">
            {sub}
          </span>
        )}
      </dd>
    </div>
  );
}

export function WaiverPlayerCard({
  row,
  index,
  week,
  isPast,
  saved,
  claimWeeks,
}: {
  row: BoardRow;
  /** The board's week, for the injury words. */
  week: number;
  /** 1-based position within its group, for the rank numeral. */
  index: number;
  /** True when the board's week has been played, which changes every tense. */
  isPast: boolean;
  /** A saved past board: its injury status is the one of the day saved. */
  saved?: boolean;
  /** The waiver weeks the claim figures cover, or null when we hold none. */
  claimWeeks: { from: number; to: number } | null;
}) {
  const { opportunity: o, projection, rosterRate, bid, market } = row;
  const touches = TOUCH_POSITIONS.includes(row.position);
  const weeksText = claimWeeks ? claimWeeksText(claimWeeks) : null;
  const highlights = cardHighlights(row);
  // A reserve player is only on the board when he has a projection.
  const injury = injuryWords(row.injuryStatus, week, true);

  return (
    <li className="min-w-0 border-b border-line-soft">
      <article aria-labelledby={`wire-${row.playerId}`} className="relative flex min-w-0 gap-3 py-4">
        <span aria-hidden="true" className="ss-display w-9 shrink-0 text-[30px] text-ink">
          {index}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className="shrink-0 overflow-hidden bg-wash">
              <PlayerHeadshot sleeperId={row.sleeperId} name="" size={40} />
            </span>
            <div className="min-w-0 flex-1">
              <h4 id={`wire-${row.playerId}`} className="break-words text-[18px] font-bold leading-snug text-ink">
                <span className="sr-only">
                  Number {index} at {POSITION_WORD[row.position]}:{" "}
                </span>
                <Link
                  href={`/players/${row.slug}`}
                  className="underline-offset-2 after:absolute after:inset-0 after:z-[1] after:content-[''] hover:underline"
                >
                  {row.name}
                </Link>
              </h4>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-muted">
                <span className={`ss-tag ${POSITION_TAG[row.position]}`}>
                  {row.position}
                  {row.positionRank}
                  <span className="sr-only">
                    , ranked {row.positionRank} at {POSITION_WORD[row.position]} in this format
                  </span>
                </span>
                {row.team && (
                  <span className="inline-flex items-center gap-1">
                    <NflTeamLogo team={row.team} size={13} />
                    <span>{row.team}</span>
                  </span>
                )}
                {injury && (
                  <span className="font-semibold text-ink">
                    {saved ? `When saved: ${injury}` : injury}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="mt-3">
            {bid ? (
              <>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <p className={`${BID_TEXT_CLASS} text-[28px] leading-none`}>
                    <BidFigure bid={bid} />
                    <span className="sr-only"> {bidSpoken(bid, market)}</span>
                  </p>
                  <TierPill bid={bid} />
                </div>
                <BidMeter bid={bid} market={market} className="mt-2" />
                <p className="mt-2 text-[13px] leading-snug text-ink-muted">
                  of budget, {BIDDERS_TEXT[bid.bidders].toLowerCase()}
                  {bid.priorSeason ? `, priced from ${bid.priorSeason} claims` : ""}
                </p>
                <BidInDollars
                  lowPct={bid.lowPct}
                  highPct={bid.highPct}
                  className="ss-fig mt-0.5 block text-[13px] font-semibold text-ink"
                />
              </>
            ) : (
              <p className="border border-dashed border-line px-3 py-2 text-[14px] leading-snug text-ink-muted">
                No market read yet, so no bid.
              </p>
            )}
          </div>

          {highlights.length > 0 && (
            <ul role="list" aria-label="Highlights" className="relative mt-3 flex flex-wrap gap-2">
              {highlights.map((h) => {
                const style = HIGHLIGHT_STYLE[h.kind];
                return (
                  <li key={h.kind} className={`ss-tag ${style.className}`}>
                    {h.text}
                  </li>
                );
              })}
            </ul>
          )}

          <dl className="relative mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
            <StatTile
              label="Rostered"
              sub={
                rosterRate?.pct != null ? (
                  <span aria-hidden="true" className="ss-bar ss-bar-sm mt-1 block w-full">
                    <span
                      className="ss-bar-fill block"
                      style={{ width: `${Math.max(3, Math.min(100, rosterRate.pct))}%` }}
                    />
                  </span>
                ) : undefined
              }
            >
              {rosterRate?.pct == null ? "No data" : `${whole(rosterRate.pct)}%`}
              <span className="sr-only">
                {rosterRate?.pct == null
                  ? " for how widely he is rostered"
                  : ` of the ${rosterRate.total} leagues we track`}
              </span>
            </StatTile>

            <StatTile
              label={isPast ? "Projected" : "This week"}
              sub={opponentText(row.opponent)}
            >
              {projection ? one(projection.points) : "None"}
              <span className="sr-only">{projection ? " points" : " published for this week"}</span>
            </StatTile>

            {touches ? (
              <StatTile label="Touches" sub={o.lastWeek == null ? "No games" : `Week ${o.lastWeek}`}>
                {o.lastTouches == null ? (
                  <>
                    None
                    <span className="sr-only"> recorded this season</span>
                  </>
                ) : (
                  <span className="inline-flex flex-wrap items-center gap-x-1.5">
                    <span>
                      {whole(o.lastTouches)}
                      <span className="sr-only">
                        {" "}
                        touches in week {o.lastWeek}
                        {o.touchDelta != null
                          ? `, ${o.touchDelta > 0.5 ? "up" : o.touchDelta < -0.5 ? "down" : "about level"} on his ${one(o.priorTouches ?? 0)} average`
                          : ""}
                      </span>
                    </span>
                    {o.touchDelta != null && Math.abs(o.touchDelta) > 0.5 && (
                      <span
                        aria-hidden="true"
                        className={`text-[13px] font-semibold ${o.touchDelta > 0 ? "ss-up" : "ss-down"}`}
                      >
                        {o.touchDelta > 0 ? "+" : ""}
                        {one(o.touchDelta)}
                      </span>
                    )}
                  </span>
                )}
              </StatTile>
            ) : (
              <StatTile label="Last week" sub={o.lastWeek == null ? "No games" : `Week ${o.lastWeek}`}>
                {o.lastPoints == null ? "Did not play" : one(o.lastPoints)}
                <span className="sr-only">
                  {o.lastPoints == null
                    ? " in a week we hold a line for"
                    : ` points scored in week ${o.lastWeek}`}
                </span>
              </StatTile>
            )}

            <StatTile
              label="Claimed"
              sub={
                market
                  ? market.auctions >= 2
                    ? `leagues, median ${whole(market.p50)}%`
                    : "league, too few to price"
                  : weeksText
                    ? `in ${weeksText}`
                    : "No claim data yet"
              }
            >
              {market ? market.leagues : "None"}
            </StatTile>
          </dl>

          <details className="group/why relative z-10 mt-3">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 border border-line px-3 text-[15px] font-bold text-ink hover:bg-wash [&::-webkit-details-marker]:hidden">
              Why him
              <ChevronDown
                aria-hidden="true"
                className="h-4 w-4 transition-transform group-open/why:rotate-180 motion-reduce:transition-none"
              />
            </summary>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">{row.reason}</p>
          </details>
        </div>
      </article>
    </li>
  );
}
