/**
 * This week's wire, on the FAAB calculator page.
 *
 * Five players from the live week's waiver board, each as a ruled entry: the
 * square headshot, a position tag, his team's logo, the bid range the board
 * prices him at as the largest figure in the entry, three measured figures,
 * and the one sentence saying why he is on it. The first entry is the board's
 * top claim and is drawn larger, with the bid panel beside the profile; the
 * rest sit in a grid under it. The point is a page that changes every
 * Tuesday in its server-rendered HTML, without touching the title or the
 * description that already rank (see the comment above META_TITLE in
 * page.tsx). Plan of record: docs/completed/seo-audit/gsc-growth-plan-2026-10-15.md,
 * section 4.1.
 *
 * NO MODEL OF ITS OWN. The format, source and settings come from
 * `resolveWaiverContext`, the same resolution the waiver week pages use, and
 * the rows are `loadWaiverBoardCached`'s, in the board's own order. The bid,
 * the tier tag, the meter and the type the figure is drawn in are the waiver
 * page's own (`components/waiver-wire/player-card.tsx`), so the two pages
 * cannot print the same claim differently.
 *
 * NEVER AN EMPTY PANEL. Outside the season, outside weeks 1 to 18, on a board
 * that reports why it is empty, or with fewer than three rows, this renders
 * nothing. A failed read renders nothing too: the calculator above it must
 * never depend on this block.
 *
 * NOTHING VISIBLE IS aria-hidden except decoration: the headshot and the logo
 * (the name and the team are printed beside them), the icons and the bid
 * meter (its numbers are printed above it). Every figure is one text node
 * with only the missing words appended as sr-only inside the same element.
 *
 * ONE LINK, THE WHOLE ENTRY. The name is the only link and it is stretched over
 * the entry, so the tap target is the entry rather than one line of text.
 */

import Link from "next/link";
import { ArrowRight, Flame, Target, TrendingUp, Users, type LucideIcon } from "lucide-react";
import { createCachedReadClient } from "@/lib/supabase/server";
import { resolveSeasonClock } from "@/lib/start-sit/clock";
import { injuryWords } from "@/lib/injury-reserve";
import { loadWaiverBoardCached } from "@/lib/waiver-wire/load";
import { resolveWaiverContext, type WaiverContext } from "@/lib/waiver-wire/context";
import { opponentText } from "@/lib/waiver-wire/opponent";
import { weekPath } from "@/lib/waiver-wire/weeks";
import type { BoardPosition, BoardRow } from "@/lib/waiver-wire/types";
import type { FaabSettings } from "@/lib/faab/types";
import { OFFENSE_POSITIONS, positionNounMap } from "@/lib/site";
import { nflTeamName } from "@/lib/nfl-teams";
import { PlayerHeadshot } from "@/components/player-headshot";
import { NflTeamLogo } from "@/components/nfl-team-logo";
import {
  BIDDERS_TEXT,
  BidFigure,
  BidMeter,
  POSITION_TAG,
  TierPill,
  bidSpoken,
} from "@/components/waiver-wire/player-card";

const SHOWN = 5;
const MIN_ROWS = 3;
const COUNT_WORDS: Record<number, string> = { 3: "three", 4: "four", 5: "five" };

/**
 * Grid columns, sized to how many cards follow the featured one so the grid
 * never ends on a half-empty row. The featured card spans every column. One
 * flat list on purpose: "item 2 of 5" and the badge's "2" then agree, where a
 * nested list for the rest would have put the second card at "item 1 of 4".
 * Literal class strings, because Tailwind only generates the classes it can
 * read.
 */
const GRID_COLS: Record<number, string> = {
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  4: "sm:grid-cols-2 lg:grid-cols-4",
};

const POSITION_WORD: Record<BoardPosition, string> = positionNounMap(OFFENSE_POSITIONS, {
  short: ["DEF"],
});

function one(n: number): string {
  return (Math.round(n * 10) / 10).toFixed(1);
}

function whole(n: number): string {
  return String(Math.round(n));
}

/**
 * The block for the reader in front of the page: resolves their format and
 * source exactly as a waiver week page does, then draws the board. Resolving
 * here, inside the Suspense boundary, keeps even those reads off the
 * calculator's critical path.
 */
export async function ThisWeekWireForReader({
  params,
}: {
  params: { format?: string; source?: string };
}) {
  let context: WaiverContext;
  try {
    context = await resolveWaiverContext(params);
  } catch (error) {
    console.error("[faab] this week's wire context failed", error);
    return null;
  }
  return (
    <ThisWeekWire
      format={context.format}
      sourceSlug={context.sourceSlug}
      sourceName={context.sourceName}
      settings={context.settings}
    />
  );
}

export async function ThisWeekWire({
  format,
  sourceSlug,
  sourceName,
  settings,
}: {
  format: WaiverContext["format"];
  sourceSlug: string | null;
  sourceName: string;
  settings: FaabSettings;
}) {
  if (!format || !sourceSlug) return null;

  let board;
  let week: number;
  try {
    const clock = await resolveSeasonClock(createCachedReadClient());
    if (clock.season == null || clock.currentWeek < 1 || clock.currentWeek > 18) return null;
    week = clock.currentWeek;
    board = await loadWaiverBoardCached({ week, format, sourceSlug, sourceName, settings });
  } catch (error) {
    console.error("[faab] this week's wire failed", error);
    return null;
  }
  if (board.emptyReason !== null || board.rows.length < MIN_ROWS) return null;

  const rows = board.rows.slice(0, SHOWN);
  const [lead, ...rest] = rows;
  const headingId = "faab-this-week-heading";

  return (
    <section aria-labelledby={headingId} className="mt-12">
      <div className="ss-section flex flex-wrap items-center gap-2">
        <span className="ss-tag ss-tag-ink inline-flex items-center gap-1.5 uppercase">
          <Flame aria-hidden="true" className="h-3 w-3" />
          Waiver wire
        </span>
        <span className="ss-kicker">Refreshed every waiver week</span>
      </div>
      <h2
        id={headingId}
        className="ss-display mt-3 text-[clamp(32px,4.5vw,44px)] text-ink"
      >
        Week {week} waiver wire: the {COUNT_WORDS[rows.length]} claims most worth pricing
      </h2>
      <p className="mt-3 max-w-3xl text-base leading-normal text-ink-muted">
        Priced for {board.assumptions.formatName} leagues with {board.assumptions.sourceName}{" "}
        values, as a share of the season budget. The order is the board&apos;s own.
      </p>

      <ol role="list" className={`mt-6 grid gap-x-6 gap-y-8 ${GRID_COLS[rest.length] ?? ""}`}>
        <WireCard row={lead} week={week} index={1} featured />
        {rest.map((row, i) => (
          <WireCard key={row.playerId} row={row} week={week} index={i + 2} featured={false} />
        ))}
      </ol>

      <p className="mt-6">
        <Link
          href={weekPath(week)}
          className="ss-btn ss-btn-outline"
        >
          Every name on the full week {week} waiver wire
          <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
        </Link>
      </p>
    </section>
  );
}

/**
 * One measured figure: the label is the dt, the figure the dd. A ruled cell
 * on the featured entry, where there is room for three abreast; a
 * label-and-value row on a compact entry, whose column is about 230 pixels at
 * four across and cannot fit three cells without wrapping every word of the
 * detail.
 */
function Stat({
  icon: Icon,
  label,
  value,
  srSuffix,
  detail,
  accent = false,
  row = false,
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  srSuffix?: string;
  detail?: string;
  accent?: boolean;
  row?: boolean;
}) {
  return (
    <div
      className={`min-w-0 border-t border-line-soft ${
        row ? "flex items-start justify-between gap-2 py-2" : "pt-2"
      }`}
    >
      <dt
        className={`ss-label flex shrink-0 items-center gap-1 text-ink-subtle ${
          row ? "pt-0.5" : ""
        }`}
      >
        <Icon aria-hidden="true" className="h-3 w-3 shrink-0" />
        <span className="min-w-0">{label}</span>
      </dt>
      <dd
        className={`ss-fig min-w-0 font-bold ${
          accent ? "text-accent" : "text-ink"
        } ${row ? "text-right text-[15px]" : "mt-0.5 text-lg"}`}
      >
        {value}
        {srSuffix && <span className="sr-only"> {srSuffix}</span>}
        {detail && (
          <span className="mt-0.5 block font-sans text-[13px] font-normal text-ink-subtle">
            {detail}
          </span>
        )}
      </dd>
    </div>
  );
}

/**
 * The budget panel: what to spend, as the largest figure on the card. The
 * percentage is the headline because a public page cannot see the reader's
 * budget; the calculator above converts it for their league.
 */
function BudgetPanel({ row, featured }: { row: BoardRow; featured: boolean }) {
  const { bid, market } = row;
  if (!bid) {
    return (
      <div className="border-t border-dashed border-line pt-3 text-base leading-snug text-ink-muted">
        No market read yet, so no bid estimate.
      </div>
    );
  }
  const claimed = market && market.auctions >= 2;
  return (
    <div className="relative border-t border-line-soft pt-3">
      {/* flex-wrap, so a narrow card drops the pill under the label rather
          than breaking "Suggested bid" across two lines. */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <p className="ss-kicker whitespace-nowrap">Suggested bid</p>
        <TierPill bid={bid} />
      </div>
      <p
        className={`ss-display mt-2 text-ink ${
          featured ? "text-[clamp(56px,8vw,88px)]" : "text-[48px]"
        }`}
      >
        <BidFigure bid={bid} />
        <span className="sr-only"> {bidSpoken(bid, market)}</span>
      </p>
      <BidMeter bid={bid} market={market} className="mt-3" />
      <p className="mt-2 text-sm leading-snug text-ink-subtle">
        of your season budget. {BIDDERS_TEXT[bid.bidders]}.
      </p>
      {claimed && (
        <p className="mt-1 text-sm leading-snug text-ink-subtle">
          Claimed in {market.leagues} {market.leagues === 1 ? "league" : "leagues"}, median{" "}
          {whole(market.p50)}% of budget.
        </p>
      )}
    </div>
  );
}

function WireCard({
  row,
  week,
  index,
  featured,
}: {
  row: BoardRow;
  /** The board's week, for the injury words. */
  week: number;
  /** 1-based position on the board, for the badge and the spoken order. */
  index: number;
  featured: boolean;
}) {
  const headingId = `faab-wire-${row.playerId}`;
  const teamName = row.team ? (nflTeamName(row.team) ?? row.team) : null;
  const { projection, rosterRate } = row;
  const par = row.pointsAboveReplacement;
  // A reserve player is only on the board when he has a projection.
  const injury = injuryWords(row.injuryStatus, week, true);
  const photo = featured ? 88 : 56;

  return (
    <li className={featured ? "col-span-full min-w-0" : "min-w-0"}>
      <article
        aria-labelledby={headingId}
        className="group relative h-full"
      >
        <div className="relative h-full border-t border-line pt-4">
          {/* DOM order is name, bid, figures, reason on every card. The
              featured card moves the bid panel into a right-hand column from
              lg up with grid placement, so the spoken order never changes. */}
          <div
            className={
              featured
                ? "relative grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-x-6"
                : "relative flex h-full flex-col gap-3.5"
            }
          >
            <div className="flex min-w-0 items-start gap-3 sm:gap-4">
              <span className="relative shrink-0">
                {/* The photo is decorative: the name is the heading beside it. */}
                <span aria-hidden="true" className="block overflow-hidden bg-wash">
                  <PlayerHeadshot sleeperId={row.sleeperId} name="" size={photo} />
                </span>
                {/* The rank badge is real text, once, with its missing words
                    inside the same element: a pointer landing on it hears
                    "Number 2 on the board" rather than silence. */}
                <span className="ss-tag ss-tag-ink absolute -left-1.5 -top-1.5 flex h-6 min-w-6 items-center justify-center">
                  <span className="sr-only">Number </span>
                  {index}
                  <span className="sr-only"> on the board</span>
                </span>
              </span>

              <div className="min-w-0 flex-1">
                <h3
                  id={headingId}
                  className={`ss-display break-words text-ink ${
                    featured ? "text-[clamp(32px,4vw,44px)]" : "text-[28px]"
                  }`}
                >
                  <Link
                    href={`/players/${row.slug}`}
                    className="underline-offset-4 after:absolute after:inset-0 after:z-[1] after:content-[''] hover:underline"
                  >
                    {row.name}
                  </Link>
                </h3>
                <p
                  className={`mt-2 flex text-ink-muted ${
                    featured
                      ? "flex-wrap items-center gap-x-2 gap-y-1 text-base"
                      : "flex-col items-start gap-1 text-sm"
                  }`}
                >
                  <span className={`ss-tag ${POSITION_TAG[row.position]}`}>
                    {row.position}
                    {row.positionRank}
                    <span className="sr-only">
                      , ranked {row.positionRank} at {POSITION_WORD[row.position]} in this format
                    </span>
                  </span>
                  {teamName ? (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <NflTeamLogo team={row.team} size={featured ? 22 : 18} />
                      <span className="min-w-0 break-words">{teamName}</span>
                    </span>
                  ) : (
                    <span>Free agent</span>
                  )}
                  {injury && <span className="font-semibold text-ink">{injury}</span>}
                </p>
              </div>
            </div>

            <div className={featured ? "lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:self-start" : ""}>
              <BudgetPanel row={row} featured={featured} />
            </div>

            {/* The featured tiles go three abreast from 420 pixels; a 360
                pixel phone gives each about 95, where the detail line wraps
                to three lines, so they stack there instead. */}
            <dl
              className={
                featured
                  ? "grid grid-cols-1 gap-1.5 min-[420px]:grid-cols-3 sm:gap-2"
                  : "grid grid-cols-1 gap-1.5"
              }
            >
              <Stat
                row={!featured}
                icon={Target}
                label="This week"
                value={projection ? one(projection.points) : "None"}
                srSuffix={projection ? "projected points" : "published"}
                detail={opponentText(row.opponent)}
              />
              <Stat
                row={!featured}
                icon={Users}
                label="Rostered"
                value={rosterRate?.pct == null ? "No data" : `${whole(rosterRate.pct)}%`}
                srSuffix={rosterRate?.pct == null ? "for how widely he is rostered" : undefined}
                detail={rosterRate ? `of ${rosterRate.total} leagues` : undefined}
                accent={rosterRate?.pct != null && rosterRate.pct < 25}
              />
              <Stat
                row={!featured}
                icon={TrendingUp}
                label="Over starter"
                value={
                  par == null ? (
                    "Unknown"
                  ) : par > 0 ? (
                    <>
                      {/* The sign is hidden and spoken, the BidFigure pattern:
                          a bare "+" is dropped by a screen reader at its
                          default symbol level. */}
                      <span aria-hidden="true">+</span>
                      <span className="sr-only">plus </span>
                      {one(par)}
                    </>
                  ) : (
                    one(par)
                  )
                }
                srSuffix={par == null ? "without a projection to compare" : "points"}
                detail={`vs the last startable ${POSITION_WORD[row.position]}`}
                accent={par != null && par > 0}
              />
            </dl>

            <p
              className={`leading-normal text-ink-muted ${
                featured ? "max-w-3xl text-base" : "mt-auto text-sm"
              }`}
            >
              {row.reason}
            </p>
          </div>
        </div>
      </article>
    </li>
  );
}
