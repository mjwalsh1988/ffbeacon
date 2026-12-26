/**
 * The most-claimed players in the latest waiver runs, and what they cost.
 *
 * WHY IT IS ON THE PAGE. The board lists who is still available; this lists
 * what the room actually spent money on, which is the evidence under every
 * price on the board. It is also the one waiver list nobody else can publish:
 * not a columnist's opinion of who to add, but a count of who WAS added, in
 * how many real leagues, at what share of budget.
 *
 * DRAWN AS A RULED LEADERBOARD. The top three are set as columns separated by
 * rules with the median price as a large display figure; the rest are a
 * compact ranked list. Every figure is from `waiver_claim_market()` (migration
 * 0331): anonymous counts and quantiles, no league or manager attached.
 *
 * THE BARS ARE DECORATION, THE TEXT IS THE DATA. Each entry states the
 * leagues, the median, the middle half and the bidder count in words. The bar
 * draws the same middle half on a 0 to 100 percent scale with the median as a
 * tick, and is aria-hidden because it adds nothing a screen reader has not
 * already heard.
 *
 * ONE LINK PER PLAYER, STRETCHED over the entry so the tap target is the
 * whole column or row.
 *
 * Presentational server component.
 */

import Link from "next/link";
import { PlayerHeadshot } from "@/components/player-headshot";
import { injuryWords } from "@/lib/injury-reserve";
import { positionNoun } from "@/lib/site";
import { leftOutNote } from "@/lib/waiver-wire/hot-claim-words";
import { claimWeeksText } from "@/lib/waiver-wire/weeks";
import type { BoardPosition, HotClaim } from "@/lib/waiver-wire/types";
import { POSITION_TAG } from "./player-card";

function whole(n: number): string {
  return String(Math.round(n));
}

function RangeBar({ p25, p50, p75 }: { p25: number; p50: number; p75: number }) {
  const left = Math.max(0, Math.min(100, p25));
  const width = Math.max(1.5, Math.min(100, p75) - left);
  return (
    <span aria-hidden="true" className="relative mt-2 block h-2.5 w-full border border-line">
      <span
        className="absolute inset-y-0 bg-ink"
        style={{ left: `${left}%`, width: `${width}%` }}
      />
      <span
        className="absolute -top-1 h-4 w-0.5 bg-flare"
        style={{ left: `calc(${Math.max(0, Math.min(100, p50))}% - 1px)` }}
      />
    </span>
  );
}

function tagFor(position: string): string {
  return POSITION_TAG[position as BoardPosition] ?? "";
}

function Detail({ claim, week, saved }: { claim: HotClaim; week: number; saved: boolean }) {
  const m = claim.market;
  // A reserve player is only listed when he has a projection.
  const injury = injuryWords(claim.injuryStatus, week, true);
  return (
    <>
      {injury && (
        <span className="font-semibold text-ink">
          {saved ? `When saved: ${injury}` : injury}.{" "}
        </span>
      )}
      Claimed in {m.leagues} {m.leagues === 1 ? "league" : "leagues"}, middle half {whole(m.p25)} to{" "}
      {whole(m.p75)}%, {m.avgBidders.toFixed(1)} teams bidding on average.{" "}
      {claim.onBoard
        ? saved
          ? "Listed on the saved board."
          : "Still on this week's board."
        : claim.rosterPct != null
          ? saved
            ? `Rostered in ${whole(claim.rosterPct)}% of leagues when saved.`
            : `Now rostered in ${whole(claim.rosterPct)}% of leagues.`
          : ""}
    </>
  );
}

function NameLink({ claim, rank }: { claim: HotClaim; rank: number | null }) {
  return (
    <>
      {rank != null && <span className="sr-only">Number {rank}: </span>}
      <Link
        href={`/players/${claim.slug}`}
        className="underline-offset-2 after:absolute after:inset-0 after:z-[1] after:content-[''] hover:underline"
      >
        {claim.name}
      </Link>
    </>
  );
}

export function HotClaims({
  claims,
  week,
  window,
  marketName,
  currentWeek,
  savedAt,
  headingId = "hot-claims-heading",
}: {
  claims: HotClaim[];
  /** The board's week, for the injury words. */
  week: number;
  window: { from: number; to: number } | null;
  /**
   * The pool the claims were counted in, e.g. "redraft one-quarterback". The
   * counts come from that league kind only, so the words have to say so.
   */
  marketName: string;
  /** The live NFL week. A board before it leaves nobody out. */
  currentWeek: number;
  /** Set when these are the figures of a saved past board. */
  savedAt?: string;
  headingId?: string;
}) {
  // "redraft" or "dynasty": the lineup half of the name is not what a count
  // of leagues is filtered by.
  const pool = marketName.split(" ")[0];
  if (claims.length === 0 || !window) return null;
  const weeks = claimWeeksText(window);
  const leftOut = leftOutNote({ week, currentWeek, savedAt });
  const saved = savedAt != null;
  const podium = claims.slice(0, 3);
  const rest = claims.slice(3);

  return (
    <section aria-labelledby={headingId} className="ss-section">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="ss-kicker">Real claims, {weeks}</p>
          <h2
            id={headingId}
            className="ss-display mt-2 text-[clamp(30px,4vw,44px)] text-ink"
          >
            The most-claimed players on waivers
          </h2>
        </div>
        <p className="max-w-sm text-sm leading-relaxed text-ink-muted sm:text-right">
          Counted across the {pool} Sleeper leagues synced to FF Beacon. Bars show the middle half of
          winning bids from 0 to 100% of budget; the tick is the median.{leftOut && ` ${leftOut}`}
        </p>
      </div>

      <ol role="list" className="mt-6 grid gap-0 [counter-reset:podium] sm:grid-cols-3">
        {podium.map((claim, i) => (
          <li
            key={claim.playerId}
            className="relative flex min-w-0 flex-col border-b border-line-soft py-4 [counter-increment:podium] sm:border-b-0 sm:border-r sm:px-4 sm:first:pl-0 sm:last:border-r-0 sm:last:pr-0"
          >
            <div className="flex items-center gap-3">
              {/* The rank numeral is drawn by CSS from the list's own counter,
                  so the only rank text in the document is the "Number n:"
                  the name link already carries. */}
              <span
                aria-hidden="true"
                className="ss-display w-9 shrink-0 text-[34px] text-accent before:content-[counter(podium)]"
              />
              <span aria-hidden="true" className="block shrink-0 overflow-hidden border border-line bg-ground">
                <PlayerHeadshot sleeperId={claim.sleeperId} name="" size={48} />
              </span>
              <div className="min-w-0">
                <p className="break-words text-[17px] font-bold leading-snug text-ink">
                  <NameLink claim={claim} rank={i + 1} />
                </p>
                <p className="mt-1 flex items-center gap-2">
                  <span className={`ss-tag ${tagFor(claim.position)}`}>
                    {claim.position}
                    <span className="sr-only">, {positionNoun(claim.position)}</span>
                  </span>
                  {claim.team ? <span className="ss-label text-ink-subtle">{claim.team}</span> : null}
                </p>
              </div>
            </div>
            <p className="mt-4 flex items-baseline gap-2">
              <span className="ss-display text-[44px] text-ink">{whole(claim.market.p50)}%</span>
              <span className="text-sm font-medium text-ink-subtle">median winning bid</span>
            </p>
            <RangeBar p25={claim.market.p25} p50={claim.market.p50} p75={claim.market.p75} />
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              <Detail claim={claim} week={week} saved={saved} />
            </p>
          </li>
        ))}
      </ol>

      {rest.length > 0 && (
        <ol role="list" start={4} className="mt-3 grid gap-x-8 sm:grid-cols-2">
          {rest.map((claim, i) => (
            <li
              key={claim.playerId}
              className="relative grid grid-cols-[auto_minmax(0,1fr)] gap-3 border-b border-line-soft py-3"
            >
              <span className="flex items-center gap-2">
                <span className="ss-display w-7 text-right text-[26px] text-ink-subtle">
                  {i + 4}
                  <span className="sr-only">.</span>
                </span>
                <span aria-hidden="true" className="block overflow-hidden border border-line bg-ground">
                  <PlayerHeadshot sleeperId={claim.sleeperId} name="" size={32} />
                </span>
              </span>
              <div className="min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="min-w-0 break-words text-base font-bold text-ink">
                    <NameLink claim={claim} rank={null} />
                    <span className={`ss-tag ml-2 ${tagFor(claim.position)}`}>
                      {claim.position}
                      <span className="sr-only">, {positionNoun(claim.position)}</span>
                    </span>
                  </p>
                  <p className="ss-fig shrink-0 text-base font-bold text-ink">
                    {whole(claim.market.p50)}%
                    <span className="sr-only"> median winning bid</span>
                  </p>
                </div>
                <RangeBar p25={claim.market.p25} p50={claim.market.p50} p75={claim.market.p75} />
                <p className="mt-1.5 text-sm leading-relaxed text-ink-subtle">
                  <Detail claim={claim} week={week} saved={saved} />
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
